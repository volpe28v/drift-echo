import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const sourceDir = new URL('../src/', import.meta.url);
const outputDir = new URL('../outputs/', import.meta.url);
const pagesDir = new URL('../docs/', import.meta.url);

const previewOnly = process.argv.includes('--preview-only');
const [html, css] = await Promise.all([
  readFile(new URL('index.html', sourceDir), 'utf8'),
  readFile(new URL('style.css', sourceDir), 'utf8'),
]);
const coverPattern = /\bstudio-cover(?:-[a-z0-9-]+)?\.jpg\b/g;
const covers = new Map(await Promise.all([...new Set(html.match(coverPattern))].map(async filename => {
  const data = await readFile(new URL(filename, sourceDir));
  return [filename, `data:image/jpeg;base64,${data.toString('base64')}`];
})));
const scriptBlock = html.match(/(?:<script src="[\w-]+\.js"><\/script>\s*)+/)?.[0];
if (!scriptBlock) throw new Error('Missing application scripts in src/index.html');
const appScripts = await Promise.all(Array.from(scriptBlock.matchAll(/src="([^"]+)"/g), ([, path]) =>
  readFile(new URL(path, sourceDir), 'utf8')));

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

const audioMux = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const standalone = html
  .replace('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`)
  .replace(coverPattern, filename => covers.get(filename))
  .replace(scriptBlock, () => `<script>\n${audioMux}\n${appScripts.join('\n')}</script>`);

await mkdir(outputDir, { recursive: true });
await writeFile(new URL('drift-dna.html', outputDir), standalone);
if (previewOnly) {
  console.log('Built outputs/drift-dna.html');
} else {
  await mkdir(pagesDir, { recursive: true });
  await writeFile(new URL('index.html', pagesDir), standalone);
  console.log('Built outputs/drift-dna.html and docs/index.html');
}
