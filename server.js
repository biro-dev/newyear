'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { ensureLocalStorageSync, handleApi, sendJson } = require('./lib/api');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendText(res, statusCode, text) {
  const body = String(text);
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

async function handleStatic(req, res, urlObj) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, 'Method Not Allowed');
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(urlObj.pathname);
  } catch {
    return sendText(res, 400, 'Bad Request');
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolvedPath = path.resolve(PUBLIC_DIR, relativePath);
  const publicPrefix = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : `${PUBLIC_DIR}${path.sep}`;

  if (!resolvedPath.startsWith(publicPrefix)) {
    return sendText(res, 403, 'Forbidden');
  }

  let stat;
  try {
    stat = await fsp.stat(resolvedPath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return sendText(res, 404, 'Not Found');
    }
    throw err;
  }

  if (!stat.isFile()) {
    return sendText(res, 404, 'Not Found');
  }

  const ext = path.extname(resolvedPath).toLowerCase();
  const mimeType = MIME_TYPES[ext] || 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(resolvedPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendText(res, 500, 'Internal Server Error');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

ensureLocalStorageSync();

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      await handleStatic(req, res, urlObj);
    }
  } catch (err) {
    console.error('[server error]', err);
    if (!res.headersSent) {
      if ((req.url || '').startsWith('/api/')) {
        sendJson(res, 500, { error: 'Internal server error.' });
      } else {
        sendText(res, 500, 'Internal Server Error');
      }
    }
  }
});

server.listen(PORT, () => {
  console.log(`New Year 2027 Hill listening on http://localhost:${PORT}`);
});
