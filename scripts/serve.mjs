import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, normalize, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const portValue = process.argv[2] ?? process.env.PORT ?? '8000';
const port = Number(portValue);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`Invalid port: ${portValue}`);
  process.exit(1);
}

const MIME_TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
}));

function contentType(filePath) {
  return MIME_TYPES.get(extname(filePath).toLowerCase()) || 'application/octet-stream';
}

async function sendNotFound(req, res) {
  try {
    const body = await readFile(resolve(root, '404.html'));
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    const body = Buffer.from('404 Not Found\n', 'utf8');
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  }
}

async function sendFile(req, res, filePath) {
  const info = await stat(filePath);
  const headers = {
    'Content-Type': contentType(filePath),
    'Content-Length': info.size,
    'Cache-Control': 'no-cache'
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  await new Promise((done) => {
    const stream = createReadStream(filePath);
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      done();
    };
    stream.on('error', () => {
      res.destroy();
      finish();
    });
    stream.on('end', finish);
    res.on('close', finish);
    stream.pipe(res);
  });
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      Allow: 'GET, HEAD',
      'Content-Type': 'text/plain; charset=utf-8'
    });
    res.end('Method Not Allowed\n');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request\n');
    return;
  }
  if (pathname.includes('\0')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request\n');
    return;
  }

  const relative = normalize(pathname).replace(/^[/\\]+/, '');
  const target = resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden\n');
    return;
  }

  try {
    let info = await stat(target);
    let filePath = target;
    if (info.isDirectory()) {
      filePath = resolve(target, 'index.html');
      info = await stat(filePath);
    }
    if (info.isFile()) {
      await sendFile(req, res, filePath);
      return;
    }
  } catch {
    // Fall through to the 404 page below.
  }
  await sendNotFound(req, res);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Try another port, e.g. node scripts/serve.mjs ${port + 1}`);
  } else {
    console.error(`Server error: ${error.message}`);
  }
  process.exitCode = 1;
});

server.listen(port, () => {
  console.log(`Serving http://localhost:${port}`);
});
