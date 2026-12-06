import {
  BlobSource, BufferTarget, EncodedAudioPacketSource, EncodedPacketSink,
  EncodedVideoPacketSource, Input, MP4, Mp4OutputFormat, Output, QTFF,
} from 'mediabunny';

export async function addOriginalAudio(video, original, driveStart, sourceDuration) {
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
            if (packet.timestamp < 0) continue;
            if (packet.timestamp >= sourceDuration) break;
            await audioPackets.add(packet.clone({
              timestamp: packet.timestamp + driveStart,
              duration: Math.min(packet.duration, sourceDuration - packet.timestamp),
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
