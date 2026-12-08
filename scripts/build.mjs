import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const sourceDir = new URL('../src/', import.meta.url);
const outputDir = new URL('../outputs/', import.meta.url);
const pagesDir = new URL('../docs/', import.meta.url);

const previewOnly = process.argv.includes('--preview-only');
const [html, css, autoDirector, js] = await Promise.all([
  readFile(new URL('index.html', sourceDir), 'utf8'),
  readFile(new URL('style.css', sourceDir), 'utf8'),
  readFile(new URL('auto-director.js', sourceDir), 'utf8'),
  readFile(new URL('drift-dna.js', sourceDir), 'utf8'),
]);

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
  .replace('<script src="auto-director.js"></script><script src="drift-dna.js"></script>',
    () => `<script>\n${audioMux}\n${autoDirector}\n${js}</script>`);

await mkdir(outputDir, { recursive: true });
await writeFile(new URL('drift-dna.html', outputDir), standalone);
if (previewOnly) {
  console.log('Built outputs/drift-dna.html');
} else {
  await mkdir(pagesDir, { recursive: true });
  await writeFile(new URL('index.html', pagesDir), standalone);
  console.log('Built outputs/drift-dna.html and docs/index.html');
}
