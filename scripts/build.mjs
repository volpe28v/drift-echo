import { mkdir, readFile, writeFile } from 'node:fs/promises';

const sourceDir = new URL('../src/', import.meta.url);
const outputDir = new URL('../outputs/', import.meta.url);
const pagesDir = new URL('../docs/', import.meta.url);

const [html, css, js] = await Promise.all([
  readFile(new URL('index.html', sourceDir), 'utf8'),
  readFile(new URL('style.css', sourceDir), 'utf8'),
  readFile(new URL('drift-dna.js', sourceDir), 'utf8'),
]);

const standalone = html
  .replace('<link rel="stylesheet" href="style.css">', `<style>\n${css}</style>`)
  .replace('<script src="drift-dna.js"></script>', `<script>\n${js}</script>`);

await mkdir(outputDir, { recursive: true });
await mkdir(pagesDir, { recursive: true });
await writeFile(new URL('drift-dna.html', outputDir), standalone);
await writeFile(new URL('index.html', pagesDir), standalone);
console.log('Built outputs/drift-dna.html and docs/index.html');
