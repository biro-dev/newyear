'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const HOST_PIN = String(process.env.HOST_PIN || '2027');
const HOST_SESSION_SECRET = String(
  process.env.HOST_SESSION_SECRET || `ny2027-host-secret-${HOST_PIN}`
);
const UNLOCK_ISO = process.env.UNLOCK_ISO || '2027-01-01T00:00:00+08:00';
const UNLOCK_TIMESTAMP = new Date(UNLOCK_ISO).getTime();

if (Number.isNaN(UNLOCK_TIMESTAMP)) {
  throw new Error(`Invalid UNLOCK_ISO timestamp: ${UNLOCK_ISO}`);
}

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'messages.json');
const VISITS_FILE = path.join(DATA_DIR, 'visits.json');

const MAX_BODY_BYTES = 64 * 1024;
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const BLOB_PREFIX = 'messages/';
const VISITS_BLOB_PREFIX = 'visits/';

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

const revokedTokens = new Set();
let writeQueue = Promise.resolve();
let visitsWriteQueue = Promise.resolve();
let blobSdk = null;

function useBlobStorage() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function getBlobSdk() {
  if (!blobSdk) {
    blobSdk = require('@vercel/blob');
  }
  return blobSdk;
}

function ensureLocalStorageSync() {
  if (useBlobStorage()) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]\n', 'utf8');
  }
}

async function readMessagesFromBlob() {
  const { list, get } = getBlobSdk();
  const blobs = [];
  let cursor;

  do {
    const page = await list({ prefix: BLOB_PREFIX, cursor, limit: 1000 });
    if (Array.isArray(page.blobs)) {
      blobs.push(...page.blobs);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const items = await Promise.all(
    blobs.map(async (b) => {
      try {
        const result = await get(b.pathname, { access: 'private' });
        if (!result || result.statusCode !== 200 || !result.stream) return null;
        const parsed = await new Response(result.stream).json();
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    })
  );

  return items
    .filter(Boolean)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

async function appendMessageToBlob(entry) {
  const { put } = getBlobSdk();
  const ts = Date.parse(entry.createdAt) || Date.now();
  const pathname = `${BLOB_PREFIX}${String(ts).padStart(15, '0')}-${entry.id}.json`;
  await put(pathname, JSON.stringify(entry), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
  });
  return entry;
}

async function readMessagesFromFile() {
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

function appendMessageToFile(entry) {
  const next = writeQueue.then(async () => {
    const messages = await readMessagesFromFile();
    messages.push(entry);
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(DATA_FILE, `${JSON.stringify(messages, null, 2)}\n`, 'utf8');
    return entry;
  });
  writeQueue = next.catch(() => {});
  return next;
}

async function readMessages() {
  if (useBlobStorage()) {
    return readMessagesFromBlob();
  }
  return readMessagesFromFile();
}

async function appendMessage(entry) {
  if (useBlobStorage()) {
    return appendMessageToBlob(entry);
  }
  return appendMessageToFile(entry);
}

async function readVisitsFromBlob() {
  const { list, get } = getBlobSdk();
  const blobs = [];
  let cursor;

  do {
    const page = await list({ prefix: VISITS_BLOB_PREFIX, cursor, limit: 1000 });
    if (Array.isArray(page.blobs)) {
      blobs.push(...page.blobs);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const items = await Promise.all(
    blobs.map(async (b) => {
      try {
        const result = await get(b.pathname, { access: 'private' });
        if (!result || result.statusCode !== 200 || !result.stream) return null;
        const parsed = await new Response(result.stream).json();
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    })
  );

  return items
    .filter(Boolean)
    .sort((a, b) => String(b.visitedAt || '').localeCompare(String(a.visitedAt || '')));
}

async function appendVisitToBlob(entry) {
  const { put } = getBlobSdk();
  const ts = Date.parse(entry.visitedAt) || Date.now();
  const pathname = `${VISITS_BLOB_PREFIX}${String(ts).padStart(15, '0')}-${entry.id}.json`;
  await put(pathname, JSON.stringify(entry), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
  });
  return entry;
}

async function readVisitsFromFile() {
  try {
    const raw = await fsp.readFile(VISITS_FILE, 'utf8');
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => String(b.visitedAt || '').localeCompare(String(a.visitedAt || '')))
      : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function appendVisitToFile(entry) {
  const next = visitsWriteQueue.then(async () => {
    const visits = await readVisitsFromFile();
    visits.unshift(entry);
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(VISITS_FILE, `${JSON.stringify(visits, null, 2)}\n`, 'utf8');
    return entry;
  });
  visitsWriteQueue = next.catch(() => {});
  return next;
}

async function readVisits() {
  if (useBlobStorage()) {
    return readVisitsFromBlob();
  }
  return readVisitsFromFile();
}

async function appendVisit(entry) {
  if (useBlobStorage()) {
    return appendVisitToBlob(entry);
  }
  return appendVisitToFile(entry);
}

function safeHeaderDecode(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    return decodeURIComponent(value.trim());
  } catch {
    return value.trim();
  }
}

function detectDevice(userAgent) {
  const ua = String(userAgent || '');
  if (/mobile|android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

function formatLocationLabel(city, region, country) {
  const parts = [];
  if (city) parts.push(city);
  if (region && region !== city && parts.length < 2) parts.push(region);
  if (country) parts.push(country);
  return parts.length ? parts.join(', ') : 'Unknown';
}

function buildAnalyticsSummary(visits, totalMessages) {
  const uniqueSet = new Set();
  const locationMap = new Map();
  let mobile = 0;
  let desktop = 0;

  for (const v of visits) {
    if (v.visitorId) {
      uniqueSet.add(v.visitorId);
    } else if (v.id) {
      uniqueSet.add(v.id);
    }

    if (v.device === 'Mobile') mobile += 1;
    else desktop += 1;

    const city = v.city || '';
    const region = v.region || '';
    const country = v.country || '';
    const label = formatLocationLabel(city, region, country);
    const existing = locationMap.get(label);
    if (existing) {
      existing.count += 1;
    } else {
      locationMap.set(label, { label, city, region, country, count: 1 });
    }
  }

  const byLocation = Array.from(locationMap.values()).sort((a, b) => b.count - a.count);
  const recentVisits = visits.slice(0, 25).map((v) => ({
    label: formatLocationLabel(v.city || '', v.region || '', v.country || ''),
    city: v.city || '',
    region: v.region || '',
    country: v.country || '',
    device: v.device || 'Desktop',
    visitedAt: v.visitedAt || '',
  }));

  return {
    totalVisits: visits.length,
    uniqueVisitors: uniqueSet.size,
    totalMessages,
    byDevice: { mobile, desktop },
    byLocation,
    recentVisits,
  };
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

function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Array.isArray(req.body) && !Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    const raw = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8').trim()
      : String(req.body).trim();
    if (!raw) return Promise.resolve({});
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        const err = new Error('Expected a JSON object.');
        err.statusCode = 400;
        return Promise.reject(err);
      }
      return Promise.resolve(parsed);
    } catch {
      const err = new Error('Invalid JSON payload.');
      err.statusCode = 400;
      return Promise.reject(err);
    }
  }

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

function safeCompareStrings(aStr, bStr) {
  const a = Buffer.from(String(aStr), 'utf8');
  const b = Buffer.from(String(bStr), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createHostToken() {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'host',
      exp: Date.now() + TOKEN_TTL_MS,
      jti: crypto.randomBytes(12).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', HOST_SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

function verifyHostToken(token) {
  if (!token || typeof token !== 'string') return false;
  if (revokedTokens.has(token)) return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return false;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', HOST_SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  if (!safeCompareStrings(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return parsed && parsed.role === 'host' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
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

  if (pathname === '/api/visit') {
    if (method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }
    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      body = {};
    }

    const rawVisitorId = typeof body.visitorId === 'string' ? body.visitorId.trim().slice(0, 64) : '';
    const visitorId = /^[a-zA-Z0-9_-]{4,64}$/.test(rawVisitorId) ? rawVisitorId : crypto.randomUUID();
    const country = safeHeaderDecode(req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry']);
    const city = safeHeaderDecode(req.headers['x-vercel-ip-city']);
    const region = safeHeaderDecode(req.headers['x-vercel-ip-country-region']);
    const isLocal = !country && !city && /^(localhost|127\.0\.0\.1)/i.test(String(req.headers.host || ''));

    const visitEntry = {
      id: crypto.randomUUID(),
      visitorId,
      city: city || (isLocal ? 'Localhost' : ''),
      region: region || '',
      country: country || (isLocal ? 'Local' : 'Unknown'),
      device: detectDevice(req.headers['user-agent']),
      visitedAt: new Date().toISOString(),
    };

    await appendVisit(visitEntry);
    return sendJson(res, 201, { ok: true });
  }

  if (pathname === '/api/host/analytics') {
    if (method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }
    const token = getHostToken(req);
    if (!verifyHostToken(token)) {
      return sendJson(res, 401, { error: 'Host authentication required.' });
    }
    const [visits, messages] = await Promise.all([readVisits(), readMessages()]);
    return sendJson(res, 200, buildAnalyticsSummary(visits, messages.length));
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
    if (!pin || !safeCompareStrings(pin, HOST_PIN)) {
      return sendJson(res, 401, { error: 'Incorrect host PIN.' });
    }

    const token = createHostToken();
    return sendJson(res, 200, { token });
  }

  if (pathname === '/api/host/logout') {
    if (method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }
    const token = getHostToken(req);
    if (token) {
      revokedTokens.add(token);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/host/messages/')) {
    if (method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const token = getHostToken(req);
    if (!verifyHostToken(token)) {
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

async function handleApiRequest(req, res) {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    await handleApi(req, res, urlObj);
  } catch (err) {
    console.error('[api error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error.' });
    }
  }
}

module.exports = {
  ensureLocalStorageSync,
  handleApi,
  handleApiRequest,
  sendJson,
};
