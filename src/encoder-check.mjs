// A browser answers whether it can encode by making an encoder, so the answer changes with the state of the phone.
// Mediabunny keeps the first answer to a question for as long as the page is open, so one no would end the making of
// movies until the page is loaded again. So the question is put anew each time: a bit rate that differs by a
// few bits a second is another question to Mediabunny, and the same one to the phone.
const pauses = [0, 200, 500, 1000, 2000];
let asked = 0;

// The codec to make a movie with, or null. H.264 plays everywhere, so HEVC is only for a phone that keeps refusing it.
export async function findEncoder(canEncode, options, wait = time => new Promise(resolve => setTimeout(resolve, time))) {
  const can = codec => canEncode(codec, { ...options, bitrate: options.bitrate - asked++ % 1000 });
  for (const pause of pauses) {
    if (pause) await wait(pause);
    if (await can('avc')) return 'avc';
    // Without any encoder there is nothing to wait for.
    if (typeof VideoEncoder === 'undefined') return null;
  }
  return await can('hevc') ? 'hevc' : null;
}

// What the browser says about its encoders, in few words, once a movie could not be made. A phone shows no console.
export async function describeEncoders({ width, height, bitrate, rate }) {
  if (typeof VideoEncoder === 'undefined') return 'no VideoEncoder';
  const avc = { codec: 'avc1.42401f', width, height, bitrate, framerate: rate, latencyMode: 'quality', avc: { format: 'avc' } };
  const say = async (name, config) => {
    try {
      return `${name} ${(await VideoEncoder.isConfigSupported(config)).supported ? 'yes' : 'no'}`;
    } catch (error) {
      return `${name} ${error?.name ?? 'error'}`;
    }
  };
  const answers = [
    await say(`avc ${width}x${height}`, avc),
    await say('small', { ...avc, width: 320, height: 180, bitrate: 500000 }),
    await say('realtime', { ...avc, latencyMode: 'realtime' }),
    await say('hevc', { ...avc, codec: 'hvc1.1.6.L93.B0', avc: undefined, hevc: { format: 'hevc' } }),
  ];
  // The reason is only told by an encoder that is put to work.
  const reason = await new Promise(resolve => {
    const timer = setTimeout(() => resolve('silent'), 2000);
    const end = text => { clearTimeout(timer); resolve(text); };
    try {
      const encoder = new VideoEncoder({ output() {}, error: error => end(`${error?.name}: ${error?.message}`) });
      encoder.configure(avc);
      encoder.flush().then(() => { encoder.close(); end('starts'); }, error => end(`${error?.name}: ${error?.message}`));
    } catch (error) {
      end(`${error?.name}: ${error?.message}`);
    }
  });
  return [...answers, reason.slice(0, 120)].join(', ');
}
