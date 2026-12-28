import {
  AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, BufferTarget, CanvasSource, canEncodeAudio,
  canEncodeVideo, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat,
  Output, QTFF, VideoSampleSink,
} from 'mediabunny';
import { createCabinSound } from './cabin-sound.mjs';

import { findEncoder } from './encoder-check.mjs';

export { describeEncoders } from './encoder-check.mjs';
import { canReadPlanes, rgbaFromPlanes } from './frame-pixels.mjs';

const audioBitrate = 192000;

// Onboard cuts need the audio decoded and encoded again. Without them the original packets are copied as they are.
export async function addOriginalAudio(video, original, driveStart, sourceDuration, sourceStart = 0, cuts = []) {
  if (cuts.length) {
    try {
      return await muxAudio(video, original, driveStart, sourceDuration, sourceStart, cuts);
    } catch (error) {
      console.warn('Onboard sound could not be added, keeping the original audio:', error);
    }
  }
  return muxAudio(video, original, driveStart, sourceDuration, sourceStart, []);
}

// The sound of a drive by itself, as a file of its own: the original packets from where the drive starts, copied as
// they are. Null for a video without sound.
export async function copyOriginalAudio(original, sourceDuration, sourceStart = 0) {
  const source = new Input({ source: new BlobSource(original), formats: [MP4, QTFF] });
  try {
    const track = await source.getPrimaryAudioTrack();
    if (!track) return null;
    if (await track.getCodec() !== 'aac') throw new Error('Unsupported source audio codec');
    const decoderConfig = await track.getDecoderConfig();
    if (!decoderConfig) throw new Error('Missing track configuration');
    const target = new BufferTarget();
    const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
    const packets = new EncodedAudioPacketSource('aac');
    output.addAudioTrack(packets);
    await output.start();
    try {
      let wrote = false;
      for await (const packet of new EncodedPacketSink(track).packets()) {
        // Negative timestamps are AAC decoder priming before the original playback starts.
        const time = packet.timestamp - sourceStart;
        if (time < 0) continue;
        if (time >= sourceDuration) break;
        await packets.add(packet.clone({ timestamp: time, duration: Math.min(packet.duration, sourceDuration - time) }), { decoderConfig });
        wrote = true;
      }
      packets.close();
      if (!wrote) throw new Error('Source audio track is empty');
      await output.finalize();
      return new Blob([target.buffer], { type: 'audio/mp4' });
    } catch (error) {
      await output.cancel();
      throw error;
    }
  } finally {
    source.dispose();
  }
}

// A sound made in the page, given as a WAV file of 16 bits a sample, as a file of the kind `addOriginalAudio` reads.
export async function encodeSound(wav) {
  const bytes = await wav.arrayBuffer(), head = new DataView(bytes);
  const numberOfChannels = head.getUint16(22, true), sampleRate = head.getUint32(24, true);
  const samples = new Int16Array(bytes, 44), frames = samples.length / numberOfChannels;
  if (!await canEncodeAudio('aac', { sampleRate, numberOfChannels, bitrate: audioBitrate })) {
    throw new Error('This browser cannot encode AAC audio');
  }
  const target = new BufferTarget();
  const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
  const track = new AudioSampleSource({ codec: 'aac', bitrate: audioBitrate });
  output.addAudioTrack(track);
  await output.start();
  try {
    for (let from = 0; from < frames; from += sampleRate) {
      const sample = new AudioSample({
        data: samples.slice(from * numberOfChannels, Math.min(frames, from + sampleRate) * numberOfChannels),
        format: 's16', numberOfChannels, sampleRate, timestamp: from / sampleRate,
      });
      try {
        await track.add(sample);
      } finally {
        sample.close();
      }
    }
    track.close();
    await output.finalize();
    return new Blob([target.buffer], { type: 'audio/mp4' });
  } catch (error) {
    await output.cancel();
    throw error;
  }
}

async function addCabinAudio(track, target, driveStart, sourceDuration, sourceStart, cuts) {
  const sampleRate = await track.getSampleRate(), channelCount = await track.getNumberOfChannels();
  const cabin = createCabinSound(sampleRate, channelCount, cuts);
  let wroteAudio = false;
  for await (const sample of new AudioSampleSink(track).samples()) {
    const time = sample.timestamp - sourceStart;
    const frames = Math.min(sample.numberOfFrames, Math.round((sourceDuration - time) * sampleRate));
    if (time < 0 || frames <= 0) {
      sample.close();
      if (time < 0) continue;
      break;
    }
    const data = new Float32Array(frames * channelCount);
    const blocks = Array.from({ length: channelCount }, (_, channel) =>
      data.subarray(channel * frames, (channel + 1) * frames));
    for (const [planeIndex, block] of blocks.entries()) {
      sample.copyTo(block, { planeIndex, format: 'f32-planar', frameCount: frames });
    }
    sample.close();
    cabin.process(blocks, time);
    const output = new AudioSample({
      data, format: 'f32-planar', numberOfChannels: channelCount, sampleRate, timestamp: time + driveStart,
    });
    try {
      await target.add(output);
    } finally {
      output.close();
    }
    wroteAudio = true;
  }
  return wroteAudio;
}

async function muxAudio(video, original, driveStart, sourceDuration, sourceStart, cuts) {
  const source = new Input({ source: new BlobSource(original), formats: [MP4, QTFF] });
  let recording;
  try {
    const audioTrack = await source.getPrimaryAudioTrack();
    if (!audioTrack) return null;
    if (await audioTrack.getCodec() !== 'aac') throw new Error('Unsupported source audio codec');
    const audioConfig = await audioTrack.getDecoderConfig();
    if (cuts.length) {
      const encoding = { sampleRate: await audioTrack.getSampleRate(),
        numberOfChannels: await audioTrack.getNumberOfChannels(), bitrate: audioBitrate };
      if (!await audioTrack.canDecode() || !await canEncodeAudio('aac', encoding)) {
        throw new Error('This browser cannot process AAC audio');
      }
    }

    recording = new Input({ source: new BlobSource(video), formats: [MP4, QTFF] });
    const videoTrack = await recording.getPrimaryVideoTrack();
    const videoCodec = await videoTrack?.getCodec();
    const videoConfig = await videoTrack?.getDecoderConfig();
    if (!videoCodec || !videoConfig || !audioConfig) throw new Error('Missing track configuration');

    const target = new BufferTarget();
    const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
    const videoPackets = new EncodedVideoPacketSource(videoCodec);
    const audioPackets = cuts.length
      ? new AudioSampleSource({ codec: 'aac', bitrate: audioBitrate })
      : new EncodedAudioPacketSource('aac');
    output.addVideoTrack(videoPackets, { rotation: await videoTrack.getRotation() });
    output.addAudioTrack(audioPackets);
    await output.start();

    let wroteAudio = false;
    try {
      await Promise.all([
        (async () => {
          for await (const packet of new EncodedPacketSink(videoTrack).packets()) {
            await videoPackets.add(packet, { decoderConfig: videoConfig });
          }
          videoPackets.close();
        })(),
        (async () => {
          if (cuts.length) {
            wroteAudio = await addCabinAudio(audioTrack, audioPackets, driveStart, sourceDuration, sourceStart, cuts);
            audioPackets.close();
            return;
          }
          for await (const packet of new EncodedPacketSink(audioTrack).packets()) {
            // Negative timestamps are AAC decoder priming before the original playback starts.
            const time = packet.timestamp - sourceStart;
            if (time < 0) continue;
            if (time >= sourceDuration) break;
            await audioPackets.add(packet.clone({
              timestamp: time + driveStart,
              duration: Math.min(packet.duration, sourceDuration - time),
            }), { decoderConfig: audioConfig });
            wroteAudio = true;
          }
          audioPackets.close();
        })(),
      ]);
      if (!wroteAudio) throw new Error('Source audio track is empty');
      await output.finalize();
      return new Blob([target.buffer], { type: 'video/mp4' });
    } catch (error) {
      await output.cancel();
      throw error;
    }
  } finally {
    recording?.dispose();
    source.dispose();
  }
}

// The small picture is null when this browser stores frames in a way that is not read here.
async function readSmallPicture(sample, width, height, raw) {
  if (!canReadPlanes(sample.format)) return null;
  const size = sample.allocationSize();
  if (raw.data?.length !== size) raw.data = new Uint8Array(size);
  const layout = await sample.copyTo(raw.data);
  const { width: storedWidth, height: storedHeight } = sample.visibleRect;
  return { W: width, H: height, p: rgbaFromPlanes(raw.data, layout, sample.format, storedWidth, storedHeight,
    sample.rotation, width, height, sample.colorSpace ?? {}) };
}

// Writes pictures drawn on a canvas as a video without sound. Null when this browser cannot.
export async function openCanvasExport(canvas, rate) {
  const { width, height } = canvas;
  const bitrate = 8000000, latencyMode = 'quality';
  const codec = await findEncoder(canEncodeVideo, { width, height, bitrate, frameRate: rate, latencyMode });
  if (!codec) return null;
  const target = new BufferTarget();
  const output = new Output({ target, format: new Mp4OutputFormat() });
  const source = new CanvasSource(canvas, { codec, bitrate, latencyMode });
  output.addVideoTrack(source, { frameRate: rate });
  await output.start();
  return {
    addFrame: index => source.add(index / rate, 1 / rate),
    async finish() {
      source.close();
      await output.finalize();
      return new Blob([target.buffer], { type: 'video/mp4' });
    },
    async close() {
      if (output.state === 'started' || output.state === 'finalizing') await output.cancel();
    },
  };
}

export async function openFrameExport(original, canvas, rate, bitrate = 16000000) {
  // A null canvas is an analysis-only pass. No output, encoder or video is created.
  const { width, height } = canvas ?? {};
  const latencyMode = 'quality';
  const codec = canvas && await findEncoder(canEncodeVideo, { width, height, bitrate, frameRate: rate, latencyMode });
  if (canvas && !codec) return null;
  const input = new Input({ source: new BlobSource(original), formats: [MP4, QTFF] });
  let output;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) {
      input.dispose();
      return null;
    }
    const audio = await input.getPrimaryAudioTrack();
    const sourceStart = Math.max(0, await input.getFirstTimestamp(audio ? [track, audio] : [track]));
    const firstVideoTime = Math.max(sourceStart, await track.getFirstTimestamp());
    let target, source;
    if (canvas) {
      target = new BufferTarget();
      output = new Output({ target, format: new Mp4OutputFormat() });
      source = new CanvasSource(canvas, { codec, bitrate, latencyMode });
      output.addVideoTrack(source, { frameRate: rate });
      await output.start();
    }
    return {
      sourceStart,
      // Yields each frame as a canvas of the asked size, as the small picture the tracking reads, or as both.
      // A frame that repeats the one before comes back as it was, without being read again.
      async* frames(frameCount, { width: canvasWidth = width, height: canvasHeight = height, picture = null, canvas: wanted = true } = {}) {
        function* timestamps() {
          for (let i = 0; i < frameCount; i++) {
            // Include frames rounded just past a grid boundary by the file's timescale.
            yield Math.max(firstVideoTime, sourceStart + i / rate + .0005);
          }
        }
        let surface, context, raw, last = null, readable = true, failures = 0;
        const paint = (sample, drawWidth, drawHeight) => {
          if (!surface) {
            surface = document.createElement('canvas');
            surface.width = drawWidth;
            surface.height = drawHeight;
            context = surface.getContext('2d', { alpha: false, willReadFrequently: !wanted });
          }
          sample.draw(context, 0, 0, drawWidth, drawHeight);
        };
        try {
          for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(timestamps())) {
            if (!sample) {
              yield null;
              continue;
            }
            try {
              if (sample.timestamp !== last?.timestamp) {
                last = { timestamp: sample.timestamp, canvas: null, picture: null };
                if (picture && readable) {
                  try {
                    last.picture = await readSmallPicture(sample, picture.width, picture.height, raw ??= {});
                    // A way of storing frames that is not read here will not change from one frame to the next.
                    readable = last.picture !== null;
                    failures = 0;
                  } catch (error) {
                    // A busy graphics chip can refuse one copy, so only repeated refusals end the attempts.
                    if (++failures === 1) console.warn('A frame could not be copied out, reading it from a canvas instead:', error);
                    readable = failures < 5;
                  }
                }
                if (wanted) paint(sample, canvasWidth, canvasHeight);
                else if (picture && !last.picture) paint(sample, picture.width, picture.height);
                last.canvas = surface ?? null;
              }
            } finally {
              sample.close();
            }
            yield last;
          }
        } finally {
          // A canvas that was handed out stays with whoever asked for it.
          if (surface && !wanted) surface.width = surface.height = 0;
        }
      },
      addFrame: index => source.add(index / rate, 1 / rate),
      async finish() {
        source.close();
        await output.finalize();
        return new Blob([target.buffer], { type: 'video/mp4' });
      },
      async close() {
        input.dispose();
        if (output?.state === 'started' || output?.state === 'finalizing') await output.cancel();
      },
    };
  } catch (error) {
    input.dispose();
    if (output?.state === 'started') await output.cancel();
    throw error;
  }
}
