import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.argv[2] || 'dist'), port = +(process.argv[3] || 8080);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
http.createServer((q, s) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.statusCode = 404; return s.end(); }
  s.setHeader('content-type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(s);
}).listen(port, () => console.log('http://localhost:' + port));
