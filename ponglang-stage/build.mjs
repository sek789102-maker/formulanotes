import { build } from 'esbuild';
import fs from 'fs';
fs.mkdirSync('dist', { recursive: true });
const M = 'src/models/', files = fs.readdirSync(M), b64 = f => fs.readFileSync(M + f).toString('base64');
const models = { name: 'models', setup(b) {
  b.onResolve({ filter: /^models:/ }, a => ({ path: a.path, namespace: 'models' }));
  b.onLoad({ filter: /.*/, namespace: 'models' }, () => ({ loader: 'js', contents: `const d=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));export default {glb:{${files.filter(f => f.endsWith('.glb')).map(f => `${f.slice(0, -4)}:d("${b64(f)}")`)}},tex:{${files.filter(f => f.endsWith('.webp')).map(f => `"${f}":"data:image/webp;base64,${b64(f)}"`)}},mats:${fs.readFileSync(M + 'materials.json')}}` }));
} };
const common = { bundle: true, minify: true, format: 'iife', target: 'chrome80', legalComments: 'none', plugins: [models] };
if (process.argv[2]) { await build({ ...common, entryPoints: [process.argv[2]], outfile: process.argv[3] }); process.exit(); }
await build({ entryPoints: ['src/main.js'], outfile: 'dist/game.js', ...common });
const face = (f, w) => `@font-face{font-family:Kanit;font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync('src/' + f).toString('base64')})}`;
fs.writeFileSync('dist/index.html', fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => face('Kanit-Medium.ttf', 500) + face('Kanit-Bold.ttf', 700)));
