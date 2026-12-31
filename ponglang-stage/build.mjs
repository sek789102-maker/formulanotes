import { build } from 'esbuild';
import fs from 'fs';
fs.mkdirSync('dist', { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'chrome80', outfile: 'dist/game.js', legalComments: 'none' });
const face = (f, w) => `@font-face{font-family:Kanit;font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync('src/' + f).toString('base64')})}`;
fs.writeFileSync('dist/index.html', fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => face('Kanit-Medium.ttf', 500) + face('Kanit-Bold.ttf', 700)));
