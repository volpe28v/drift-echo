import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildTargets, helpFilename } from './build-targets.mjs';
import { appPolicy, checkInline, withPolicy } from './build-csp.mjs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const sourceDir = new URL('../src/', import.meta.url);
const root = new URL('../', import.meta.url);
const coverFilename = 'drift-echo-cover.jpg';

const [html, css, cover] = await Promise.all([
  readFile(new URL('index.html', sourceDir), 'utf8'),
  readFile(new URL('style.css', sourceDir), 'utf8'),
  readFile(new URL(coverFilename, sourceDir)),
]);
const scriptBlock = html.match(/(?:<script src="[\w-]+\.js"><\/script>\s*)+/)?.[0];
if (!scriptBlock) throw new Error('Missing application scripts in src/index.html');
const appScripts = await Promise.all(Array.from(scriptBlock.matchAll(/src="([^"]+)"/g), async ([, path]) =>
  checkInline('script', await readFile(new URL(path, sourceDir), 'utf8'), `src/${path}`)));

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('audio-mux.mjs', sourceDir))],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'DriftAudio',
  minify: true,
  legalComments: 'inline',
  target: 'es2021',
  banner: { js: '/*! Includes Mediabunny 1.66.5 (MPL-2.0); source and license: https://www.npmjs.com/package/mediabunny/v/1.66.5 */' },
});

const audioMux = checkInline('script', outputFiles[0].text.replace(/<\/script/gi, '<\\/script'), 'The bundle of src/audio-mux.mjs');

// Each part is put in where the page names it once. A page that names it otherwise would be built with the part left out.
function inline(page, named, part) {
  if (page.split(named).length !== 2) throw new Error(`src/index.html should hold ${named} once`);
  return page.replace(named, () => part);
}
const standalone = [
  ['<link rel="stylesheet" href="style.css">', `<style>\n${checkInline('style', css, 'src/style.css')}</style>`],
  [`src="${coverFilename}"`, `src="data:image/jpeg;base64,${cover.toString('base64')}"`],
  [scriptBlock, `<script>\n${audioMux}\n${appScripts.join('\n')}</script>`],
].reduce((page, [named, part]) => inline(page, named, part), html);
if (/<script src=/.test(standalone)) throw new Error('A script of src/index.html was left out of the page');

const { pages, covers, helps } = buildTargets(process.argv.slice(2), coverFilename);
const help = await readFile(new URL(helpFilename, sourceDir), 'utf8');
for (const [paths, content] of [[pages, withPolicy(standalone, appPolicy)], [covers, cover], [helps, withPolicy(help)]]) {
  for (const path of paths) {
    await mkdir(new URL('.', new URL(path, root)), { recursive: true });
    await writeFile(new URL(path, root), content);
  }
}
console.log(`Built ${[...pages, ...covers, ...helps].join(', ')}`);
