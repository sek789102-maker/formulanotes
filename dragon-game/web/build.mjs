import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const out = process.argv[2] || 'dist';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
cpSync('public', out, { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: ['chrome70'], outfile: `${out}/game.js`, legalComments: 'linked' });
console.log('built', out);
