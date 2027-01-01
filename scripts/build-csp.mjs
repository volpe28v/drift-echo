import { createHash } from 'node:crypto';

// The words that would end an inline script or style early, or open a comment that hides its end. A hash cannot save such
// a page, as the browser would hash the part it read, so nothing is built from it.
const enders = { script: /<\/script|<!--/i, style: /<\/style/i };

export function checkInline(tag, text, name) {
  const found = text.match(enders[tag]);
  if (found) throw new Error(`${name} holds ${found[0]}, which would break the inline ${tag} it is built into`);
  return text;
}

// The browser hashes the text after it has made every line end a single \n.
const hashOf = text => `'sha256-${createHash('sha256').update(text.replace(/\r\n?/g, '\n')).digest('base64')}'`;

function hashesOf(page, tag) {
  const hashes = Array.from(page.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g')), ([, text]) => hashOf(text));
  return hashes.length ? hashes.join(' ') : "'none'";
}

// Writes into a finished page what it may run and load; anything else is refused by the browser. GitHub Pages sends no
// headers of our own, so it goes into the page, ahead of all that it governs. `allowed` are the directives of this page
// beyond its own script and style. The pages in src carry none, and open as they are while working.
export function withPolicy(page, allowed = []) {
  const charset = /<meta charset="utf-8">/g;
  if (page.match(charset)?.length !== 1) throw new Error('A page should name its charset once, for its policy to follow');
  // Older Safari may compose the text before it hashes it, and would then refuse a script or style written otherwise.
  if (page !== page.normalize('NFC')) throw new Error('A page should be written in composed letters (NFC), for its hashes to hold in every browser');
  const policy = ["default-src 'none'", `script-src ${hashesOf(page, 'script')}`, `style-src ${hashesOf(page, 'style')}`,
    ...allowed, "base-uri 'none'", "form-action 'none'"].join('; ');
  return page.replace(charset, tag => `${tag}\n<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

// What the app loads besides its own script and style: the cover, the photos of cars and drives, the videos and sounds it
// makes, and the workers of the engine sound and Mediabunny, all made on the device. child-src is for Safari before 15.5,
// which knows no worker-src; frame-src keeps it from letting frames in as well.
export const appPolicy = ["img-src 'self' data: blob:", 'media-src blob:', 'worker-src blob:', 'child-src blob:', "frame-src 'none'",
  "connect-src 'none'", "object-src 'none'"];
