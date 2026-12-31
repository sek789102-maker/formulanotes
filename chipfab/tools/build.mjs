// รวมทุกอย่างเป็น HTML ไฟล์เดียว แล้วคัดลอกเข้าแอป Android
import { buildSync } from 'esbuild'; import { readFileSync as R, writeFileSync as W, mkdirSync } from 'fs';
const F = (p, n, w) => ['thai', 'latin'].map(s => `@font-face{font-family:"${n}";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${R(`node_modules/@fontsource/${p}/files/${p}-${s}-${w}-normal.woff2`).toString('base64')}) format("woff2");unicode-range:${s === 'thai' ? 'U+0E01-0E5B,U+200C-200D,U+25CC' : 'U+0000-00FF,U+2000-206F,U+2122,U+2191,U+2193,U+2212,U+00B2'}}`).join('');
const js = buildSync({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'chrome90', write: false }).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = F('chakra-petch', 'Chakra Petch', 600) + F('chakra-petch', 'Chakra Petch', 700) + F('ibm-plex-sans-thai', 'IBM Plex Sans Thai', 400) + F('ibm-plex-sans-thai', 'IBM Plex Sans Thai', 500) + F('ibm-plex-sans-thai', 'IBM Plex Sans Thai', 600) + R('src/style.css', 'utf8');
const html = R('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
for (const d of ['dist', 'android/app/src/main/assets']) { mkdirSync(d, { recursive: true }); W(d + '/index.html', html); } console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');
