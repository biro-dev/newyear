'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST_PIN = String(process.env.HOST_PIN || '2027');
const UNLOCK_ISO = process.env.UNLOCK_ISO || '2027-01-01T00:00:00+08:00';
const UNLOCK_TIMESTAMP = new Date(UNLOCK_ISO).getTime();

if (Number.isNaN(UNLOCK_TIMESTAMP)) {
  throw new Error(`Invalid UNLOCK_ISO timestamp: ${UNLOCK_ISO}`);
}

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'messages.json');

const MAX_BODY_BYTES = 64 * 1024;
const ALLOWED_MARKER_TYPES = new Set([
  'companion',
  'doll',
  'lantern',
  'gift',
  'jar',
]);
const ALLOWED_COLORS = new Set([
  '#f5c451',
  '#ff7aa2',
  '#64c8ff',
  '#6ee7b7',
  '#c084fc',
  '#fb923c',
  '#fde047',
  '#e2e8f0',
]);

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

const hostTokens = new Set();
let writeQueue = Promise.resolve();

function ensureStorageSync() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]\n', 'utf8');
  }
}

async function readMessages() {
  try {
    const raw = await fsp.readFile(DATA_FILE, 'utf8');
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.writeFile(DATA_FILE, '[]\n', 'utf8');
      return [];
    }
    throw err;
  }
}

function appendMessage(entry) {
  const next = writeQueue.then(async () => {
    const messages = await readMessages();
    messages.push(entry);
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(DATA_FILE, `${JSON.stringify(messages, null, 2)}\n`, 'utf8');
    return entry;
  });
  writeQueue = next.catch(() => {});
  return next;
}

function toPublicMessage(entry) {
  return {
    id: entry.id,
    authorName: entry.authorName,
    markerType: entry.markerType,
    color: entry.color,
    createdAt: entry.createdAt,
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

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

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Request body is too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('Expected a JSON object.');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON payload.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

function safeComparePin(inputPin, expectedPin) {
  const a = Buffer.from(String(inputPin), 'utf8');
  const b = Buffer.from(String(expectedPin), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getHostToken(req) {
  const header = req.headers['x-host-token'];
  if (typeof header !== 'string') return '';
  return header.trim();
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;

  if (pathname === '/api/config') {
    if (method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }
    const serverNow = Date.now();
    return sendJson(res, 200, {
      unlockTimestamp: UNLOCK_TIMESTAMP,
      serverNow,
      isUnlocked: serverNow >= UNLOCK_TIMESTAMP,
    });
  }

  if (pathname === '/api/messages') {
    if (method === 'GET') {
      const entries = await readMessages();
      const serverNow = Date.now();
      return sendJson(res, 200, {
        messages: entries.map(toPublicMessage),
        unlockTimestamp: UNLOCK_TIMESTAMP,
        isUnlocked: serverNow >= UNLOCK_TIMESTAMP,
      });
    }

    if (method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }

      const authorName = typeof body.authorName === 'string' ? body.authorName.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const markerType = typeof body.markerType === 'string' ? body.markerType.trim() : '';
      const color = typeof body.color === 'string' ? body.color.trim().toLowerCase() : '';

      if (!authorName) {
        return sendJson(res, 400, { error: 'Please enter your name.' });
      }
      if (authorName.length > 40) {
        return sendJson(res, 400, { error: 'Name must be 40 characters or fewer.' });
      }
      if (!message) {
        return sendJson(res, 400, { error: 'Please write a New Year message.' });
      }
      if (message.length > 2000) {
        return sendJson(res, 400, { error: 'Message must be 2000 characters or fewer.' });
      }
      if (!ALLOWED_MARKER_TYPES.has(markerType)) {
        return sendJson(res, 400, { error: 'Choose a valid companion keepsake.' });
      }
      if (!ALLOWED_COLORS.has(color)) {
        return sendJson(res, 400, { error: 'Choose one of the curated colors.' });
      }

      const entry = {
        id: crypto.randomUUID(),
        authorName,
        markerType,
        color,
        message,
        createdAt: new Date().toISOString(),
      };

      await appendMessage(entry);
      return sendJson(res, 201, { message: toPublicMessage(entry) });
    }

    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  if (pathname === '/api/host/verify') {
    if (method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { error: err.message });
    }

    const pin = body.pin !== undefined && body.pin !== null ? String(body.pin).trim() : '';
    if (!pin || !safeComparePin(pin, HOST_PIN)) {
      return sendJson(res, 401, { error: 'Incorrect host PIN.' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    hostTokens.add(token);
    return sendJson(res, 200, { token });
  }

  if (pathname === '/api/host/logout') {
    if (method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }
    const token = getHostToken(req);
    if (token) {
      hostTokens.delete(token);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/host/messages/')) {
    if (method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const token = getHostToken(req);
    if (!token || !hostTokens.has(token)) {
      return sendJson(res, 401, { error: 'Host authentication required.' });
    }

    const rawId = pathname.slice('/api/host/messages/'.length);
    let messageId;
    try {
      messageId = decodeURIComponent(rawId);
    } catch {
      return sendJson(res, 400, { error: 'Invalid message id.' });
    }

    if (!messageId || messageId.includes('/')) {
      return sendJson(res, 400, { error: 'Invalid message id.' });
    }

    const previewParam = urlObj.searchParams.get('preview');
    const isPreview = previewParam === '1' || previewParam === 'true';
    const isUnlocked = Date.now() >= UNLOCK_TIMESTAMP;

    if (!isUnlocked && !isPreview) {
      return sendJson(res, 403, {
        error: 'Messages stay sealed until midnight on January 1, 2027.',
        unlockTimestamp: UNLOCK_TIMESTAMP,
        isUnlocked: false,
      });
    }

    const entries = await readMessages();
    const found = entries.find((item) => item.id === messageId);
    if (!found) {
      return sendJson(res, 404, { error: 'Message not found.' });
    }

    return sendJson(res, 200, found);
  }

  return sendJson(res, 404, { error: 'API route not found.' });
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

ensureStorageSync();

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
