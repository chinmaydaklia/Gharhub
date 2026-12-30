// Runs the app on this computer with a pretend Google Sheet (kept in memory).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeGoogle } from './fake-google.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

export function start(port = 0, google = fakeGoogle(), options = {}) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'POST' && path === '/exec') {
      let body = '';
      for await (const chunk of req) body += chunk;
      if (options.refuse?.(body)) return req.socket.destroy();
      return res.end(JSON.stringify(google.post(body)));
    }
    try {
      const file = join(root, normalize(path.endsWith('/') ? `${path}index.html` : path));
      const data = await readFile(file);
      res.setHeader('content-type', TYPES[extname(file)] || 'text/plain');
      res.end(data);
    } catch { res.statusCode = 404; res.end('Not found'); }
  });
  return new Promise((r) => server.listen(port, 'localhost', () => r({ google, server, url: `http://localhost:${server.address().port}/` })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await start(Number(process.env.PORT) || 5173);
  console.log(`App: ${url}\nWeb app address to connect: ${url}exec\nFamily code: test-family-code`);
}
