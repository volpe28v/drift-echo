import { readFileSync } from 'node:fs';

const sourceDir = new URL('../src/', import.meta.url);

// The app's scripts in the order the page loads them, which is the order the build joins them in.
export const pageScripts = Array.from(readFileSync(new URL('index.html', sourceDir), 'utf8')
  .matchAll(/<script src="([\w-]+\.js)"><\/script>/g), ([, name]) => name);

// The text of the named scripts, joined in the page's order however they are listed here.
export function readPageScripts(...names) {
  for (const name of names) if (!pageScripts.includes(name)) throw new Error(`${name} is not a script of the page`);
  return pageScripts.filter(name => names.includes(name))
    .map(name => readFileSync(new URL(name, sourceDir), 'utf8')).join('\n');
}
