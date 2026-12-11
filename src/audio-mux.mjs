import {
  BlobSource, BufferTarget, CanvasSink, CanvasSource, canEncodeVideo, Conversion, EncodedAudioPacketSource, EncodedPacketSink,
  EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat, Output, QTFF,
} from 'mediabunny';

export async function addVideoCover(video, image, signal) {
  const input = new Input({ source: new BlobSource(video), formats: [MP4, QTFF] });
  const target = new BufferTarget();
  const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
  let conversion;
  const cancel = () => { void conversion.cancel().catch(console.warn); };
  try {
    const data = new Uint8Array(await image.arrayBuffer());
    signal.throwIfAborted();
    conversion = await Conversion.init({
      input,
      output,
      copy: { mode: 'forced' },
      tags: tags => ({ ...tags, images: [{ data, mimeType: image.type, kind: 'coverFront' }] }),
      showWarnings: false,
    });
    signal.throwIfAborted();
    if (!conversion.isValid || conversion.discardedTracks.length) {
      throw new Error('Could not preserve all tracks when adding the cover');
    }
    signal.addEventListener('abort', cancel, { once: true });
    await conversion.execute();
    signal.throwIfAborted();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    signal.removeEventListener('abort', cancel);
    if (conversion?.state === 'executing') await conversion.cancel();
    input.dispose();
  }
}

export async function addOriginalAudio(video, original, driveStart, sourceDuration, sourceStart = 0) {
  const source = new Input({ source: new BlobSource(original), formats: [MP4, QTFF] });
  let recording;
  try {
    const audioTrack = await source.getPrimaryAudioTrack();
    if (!audioTrack) return null;
    if (await audioTrack.getCodec() !== 'aac') throw new Error('Unsupported source audio codec');
    const audioConfig = await audioTrack.getDecoderConfig();

    recording = new Input({ source: new BlobSource(video), formats: [MP4, QTFF] });
    const videoTrack = await recording.getPrimaryVideoTrack();
    const videoCodec = await videoTrack?.getCodec();
    const videoConfig = await videoTrack?.getDecoderConfig();
    if (!videoCodec || !videoConfig || !audioConfig) throw new Error('Missing track configuration');

    const target = new BufferTarget();
    const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
    const videoPackets = new EncodedVideoPacketSource(videoCodec);
    const audioPackets = new EncodedAudioPacketSource('aac');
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

export async function openFrameExport(original, canvas, rate) {
  const { width, height } = canvas;
  const bitrate = 16000000;
  const latencyMode = 'quality';
  if (!await canEncodeVideo('avc', { width, height, bitrate, frameRate: rate, latencyMode })) return null;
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
    const sink = new CanvasSink(track, { width, height, fit: 'fill', poolSize: 1 });
    const target = new BufferTarget();
    output = new Output({ target, format: new Mp4OutputFormat() });
    const source = new CanvasSource(canvas, { codec: 'avc', bitrate, latencyMode });
    output.addVideoTrack(source, { frameRate: rate });
    await output.start();
    return {
      sourceStart,
      frames(frameCount) {
        function* timestamps() {
          for (let i = 0; i < frameCount; i++) {
            // Include frames rounded just past a grid boundary by the file's timescale.
            yield Math.max(firstVideoTime, sourceStart + i / rate + .0005);
          }
        }
        return sink.canvasesAtTimestamps(timestamps());
      },
      addFrame: index => source.add(index / rate, 1 / rate),
      async finish() {
        source.close();
        await output.finalize();
        return new Blob([target.buffer], { type: 'video/mp4' });
      },
      async close() {
        input.dispose();
        if (output.state === 'started' || output.state === 'finalizing') await output.cancel();
      },
    };
  } catch (error) {
    input.dispose();
    if (output?.state === 'started') await output.cancel();
    throw error;
  }
}
