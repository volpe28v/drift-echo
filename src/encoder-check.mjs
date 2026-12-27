// A phone that is short of encoders for a moment says that it cannot encode a video at all, and a moment later it can.
// Mediabunny keeps the first answer to a question for as long as the page is open, so one such moment would end the
// making of movies until the page is loaded again. So the question is put anew each time: a bit rate that differs by a
// few bits a second is another question to Mediabunny, and the same one to the phone.
const pauses = [0, 200, 500, 1000, 2000];
let asked = 0;

export async function canEncodeSoon(canEncode, options, wait = time => new Promise(resolve => setTimeout(resolve, time))) {
  for (const pause of pauses) {
    if (pause) await wait(pause);
    if (await canEncode('avc', { ...options, bitrate: options.bitrate - asked++ % 1000 })) return true;
    // Without any encoder there is nothing to wait for.
    if (typeof VideoEncoder === 'undefined') return false;
  }
  return false;
}
