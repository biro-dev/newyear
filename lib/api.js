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
const VISIT_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;
const VISITOR_HASH_SALT = String(
  process.env.VISITOR_HASH_SALT || `ny2027-visitor-salt-${HOST_SESSION_SECRET}`
);
const ACCURACY_NOTE =
  'Locations come from network IP geolocation (ISP regional hub, not exact GPS — mobile data often routes through nearby cities).';

const BOT_UA_PATTERN =
  /bot|crawler|spider|facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|^whatsapp\/|telegrambot|discordbot|twitterbot|slackbot|linkedinbot|headless|curl|wget|uptime|vercel|monitor|lighthouse|prerender|slurp|mediapartners-google|adsbot|apis-google|python-requests|python-urllib|scrapy|phantomjs|playwright|puppeteer|selenium|pagespeed|gtmetrix|pingdom|statuscake|checkly|embedly|skypeuripreview|line-poker|kakaotalk-scrap/i;

const PREVIEW_PURPOSE_PATTERN = /preview|prefetch|prerender/i;

const STATE_LABEL_COUNTRIES = new Set(['US', 'CA', 'AU']);

const REGION_DISPLAY_NAMES =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

// Fallback city coordinates (lat, lng) for legacy visits stored without Vercel lat/lng headers.
const CITY_COORDS = {
  // Philippines — NCR & Luzon
  'manila|PH': [14.5995, 120.9842],
  'quezon city|PH': [14.676, 121.0437],
  'makati|PH': [14.5547, 121.0244],
  'taguig|PH': [14.5176, 121.0509],
  'pasig|PH': [14.5764, 121.0851],
  'mandaluyong|PH': [14.5794, 121.0359],
  'pasay|PH': [14.5378, 121.0014],
  'paranaque|PH': [14.4793, 121.0198],
  'las pinas|PH': [14.4445, 120.9939],
  'muntinlupa|PH': [14.4081, 121.0415],
  'caloocan|PH': [14.6488, 120.984],
  'marikina|PH': [14.6507, 121.1029],
  'san juan|PH': [14.6019, 121.0355],
  'valenzuela|PH': [14.7011, 120.983],
  'malabon|PH': [14.6625, 120.9567],
  'navotas|PH': [14.6667, 120.9417],
  'pateros|PH': [14.5446, 121.0663],
  'antipolo|PH': [14.5863, 121.1758],
  'cainta|PH': [14.5786, 121.1222],
  'taytay|PH': [14.5692, 121.1325],
  'bacoor|PH': [14.4589, 120.9585],
  'imus|PH': [14.4297, 120.9367],
  'dasmarinas|PH': [14.3294, 120.9367],
  'cavite|PH': [14.4791, 120.897],
  'tagaytay|PH': [14.1153, 120.9621],
  'calamba|PH': [14.2117, 121.1653],
  'santa rosa|PH': [14.3122, 121.1114],
  'binan|PH': [14.3396, 121.084],
  'san pablo|PH': [14.0683, 121.3256],
  'batangas|PH': [13.7565, 121.0583],
  'lipa|PH': [13.9411, 121.1631],
  'lucena|PH': [13.9372, 121.6172],
  'baguio|PH': [16.4023, 120.596],
  'angeles|PH': [15.145, 120.5887],
  'san fernando|PH': [15.0286, 120.6898],
  'olongapo|PH': [14.8292, 120.2828],
  'tarlac|PH': [15.4755, 120.5963],
  'cabanatuan|PH': [15.486, 120.967],
  'malolos|PH': [14.8433, 120.8114],
  'meycauayan|PH': [14.7369, 120.9606],
  'san jose del monte|PH': [14.8139, 121.0453],
  'dagupan|PH': [16.0433, 120.3333],
  'laoag|PH': [18.1987, 120.5937],
  'vigan|PH': [17.5747, 120.3869],
  'tuguegarao|PH': [17.6132, 121.727],
  'legazpi|PH': [13.1391, 123.7438],
  'naga|PH': [13.6218, 123.1948],
  'sorsogon|PH': [12.9742, 124.0058],
  'puerto princesa|PH': [9.7392, 118.7353],
  // Philippines — Visayas
  'cebu|PH': [10.3157, 123.8854],
  'mandaue|PH': [10.3236, 123.9223],
  'lapu-lapu|PH': [10.3103, 123.9494],
  'talisay|PH': [10.2447, 123.8494],
  'danao|PH': [10.5208, 124.0273],
  'toledo|PH': [10.3772, 123.6386],
  'carcar|PH': [10.1061, 123.6402],
  'bogo|PH': [11.0517, 124.0055],
  'calbayog|PH': [12.0676, 124.5908],
  'catbalogan|PH': [11.7753, 124.8861],
  'tacloban|PH': [11.2447, 125.0038],
  'ormoc|PH': [11.005, 124.6075],
  'maasin|PH': [10.1336, 124.8447],
  'borongan|PH': [11.6081, 125.4319],
  'catarman|PH': [12.4989, 124.6377],
  'iloilo|PH': [10.7202, 122.5621],
  'bacolod|PH': [10.6765, 122.9509],
  'dumaguete|PH': [9.3068, 123.3054],
  'tagbilaran|PH': [9.65, 123.85],
  'roxas|PH': [11.5853, 122.7511],
  'kalibo|PH': [11.7061, 122.3649],
  // Philippines — Mindanao
  'davao|PH': [7.1907, 125.4553],
  'cagayan de oro|PH': [8.4542, 124.6319],
  'zamboanga|PH': [6.9214, 122.079],
  'general santos|PH': [6.1164, 125.1716],
  'iligan|PH': [8.228, 124.2452],
  'butuan|PH': [8.9475, 125.5406],
  'cotabato|PH': [7.2236, 124.2464],
  'pagadian|PH': [7.8257, 123.437],
  'dipolog|PH': [8.5883, 123.3409],
  'ozamiz|PH': [8.1481, 123.8405],
  'surigao|PH': [9.789, 125.495],
  'tagum|PH': [7.4478, 125.8078],
  'digos|PH': [6.7497, 125.3572],
  'koronadal|PH': [6.5031, 124.8469],
  'malaybalay|PH': [8.1575, 125.1278],
  'valencia|PH': [7.9064, 125.0942],
  'marawi|PH': [8.0034, 124.285],
  // United States
  'san jose|US': [37.3382, -121.8863],
  'san francisco|US': [37.7749, -122.4194],
  'los angeles|US': [34.0522, -118.2437],
  'san diego|US': [32.7157, -117.1611],
  'mountain view|US': [37.3861, -122.0839],
  'santa clara|US': [37.3541, -121.9552],
  'palo alto|US': [37.4419, -122.143],
  'menlo park|US': [37.453, -122.1817],
  'prineville|US': [44.3001, -120.8345],
  'portland|US': [45.5152, -122.6784],
  'boardman|US': [45.8399, -119.7006],
  'seattle|US': [47.6062, -122.3321],
  'fort worth|US': [32.7555, -97.3308],
  'dallas|US': [32.7767, -96.797],
  'austin|US': [30.2672, -97.7431],
  'houston|US': [29.7604, -95.3698],
  'new york|US': [40.7128, -74.006],
  'boston|US': [42.3601, -71.0589],
  'philadelphia|US': [39.9526, -75.1652],
  'washington|US': [38.9072, -77.0369],
  'ashburn|US': [39.0438, -77.4874],
  'chicago|US': [41.8781, -87.6298],
  'atlanta|US': [33.749, -84.388],
  'miami|US': [25.7617, -80.1918],
  'denver|US': [39.7392, -104.9903],
  'phoenix|US': [33.4484, -112.074],
  'las vegas|US': [36.1699, -115.1398],
  'council bluffs|US': [41.2619, -95.8608],
  'honolulu|US': [21.3069, -157.8583],
  // Asia-Pacific & Middle East
  'tokyo|JP': [35.6762, 139.6503],
  'osaka|JP': [34.6937, 135.5023],
  'yokohama|JP': [35.4437, 139.638],
  'kyoto|JP': [35.0116, 135.7681],
  'nagoya|JP': [35.1815, 136.9066],
  'sapporo|JP': [43.0618, 141.3545],
  'fukuoka|JP': [33.5902, 130.4017],
  'seoul|KR': [37.5665, 126.978],
  'busan|KR': [35.1796, 129.0756],
  'incheon|KR': [37.4563, 126.7052],
  'singapore|SG': [1.3521, 103.8198],
  'hong kong|HK': [22.3193, 114.1694],
  'taipei|TW': [25.033, 121.5654],
  'kaohsiung|TW': [22.6273, 120.3014],
  'taichung|TW': [24.1477, 120.6736],
  'bangkok|TH': [13.7563, 100.5018],
  'kuala lumpur|MY': [3.139, 101.6869],
  'penang|MY': [5.4141, 100.3288],
  'jakarta|ID': [-6.2088, 106.8456],
  'surabaya|ID': [-7.2575, 112.7521],
  'bandung|ID': [-6.9175, 107.6191],
  'ho chi minh|VN': [10.8231, 106.6297],
  'hanoi|VN': [21.0278, 105.8342],
  'sydney|AU': [-33.8688, 151.2093],
  'melbourne|AU': [-37.8136, 144.9631],
  'brisbane|AU': [-27.4698, 153.0251],
  'perth|AU': [-31.9505, 115.8605],
  'adelaide|AU': [-34.9285, 138.6007],
  'auckland|NZ': [-36.8509, 174.7645],
  'wellington|NZ': [-41.2865, 174.7762],
  'beijing|CN': [39.9042, 116.4074],
  'shanghai|CN': [31.2304, 121.4737],
  'shenzhen|CN': [22.5431, 114.0579],
  'guangzhou|CN': [23.1291, 113.2644],
  'mumbai|IN': [19.076, 72.8777],
  'new delhi|IN': [28.6139, 77.209],
  'delhi|IN': [28.7041, 77.1025],
  'bengaluru|IN': [12.9716, 77.5946],
  'bangalore|IN': [12.9716, 77.5946],
  'hyderabad|IN': [17.385, 78.4867],
  'chennai|IN': [13.0827, 80.2707],
  'dubai|AE': [25.2048, 55.2708],
  'abu dhabi|AE': [24.4539, 54.3773],
  'doha|QA': [25.2854, 51.531],
  'riyadh|SA': [24.7136, 46.6753],
  'jeddah|SA': [21.4858, 39.1925],
  // Europe & Americas
  'london|GB': [51.5072, -0.1276],
  'manchester|GB': [53.4808, -2.2426],
  'paris|FR': [48.8566, 2.3522],
  'berlin|DE': [52.52, 13.405],
  'frankfurt|DE': [50.1109, 8.6821],
  'munich|DE': [48.1351, 11.582],
  'amsterdam|NL': [52.3676, 4.9041],
  'dublin|IE': [53.3498, -6.2603],
  'madrid|ES': [40.4168, -3.7038],
  'barcelona|ES': [41.3874, 2.1686],
  'rome|IT': [41.9028, 12.4964],
  'milan|IT': [45.4642, 9.19],
  'zurich|CH': [47.3769, 8.5417],
  'stockholm|SE': [59.3293, 18.0686],
  'oslo|NO': [59.9139, 10.7522],
  'copenhagen|DK': [55.6761, 12.5683],
  'helsinki|FI': [60.1699, 24.9384],
  'warsaw|PL': [52.2297, 21.0122],
  'prague|CZ': [50.0755, 14.4378],
  'vienna|AT': [48.2082, 16.3738],
  'brussels|BE': [50.8503, 4.3517],
  'lisbon|PT': [38.7223, -9.1393],
  'istanbul|TR': [41.0082, 28.9784],
  'toronto|CA': [43.6532, -79.3832],
  'vancouver|CA': [49.2827, -123.1207],
  'montreal|CA': [45.5017, -73.5673],
  'calgary|CA': [51.0447, -114.0719],
  'ottawa|CA': [45.4215, -75.6972],
  'mexico|MX': [19.4326, -99.1332],
  'sao paulo|BR': [-23.5505, -46.6333],
  'rio de janeiro|BR': [-22.9068, -43.1729],
  'buenos aires|AR': [-34.6037, -58.3816],
  'bogota|CO': [4.711, -74.0721],
  'lima|PE': [-12.0464, -77.0428],
  'santiago|CL': [-33.4489, -70.6693],
};

// Country-level capital/centroid fallback (lat, lng) keyed by ISO 3166-1 alpha-2.
const COUNTRY_COORDS = {
  PH: [12.8797, 121.774],
  US: [39.8283, -98.5795],
  CA: [56.1304, -106.3468],
  GB: [54.5, -2.5],
  JP: [36.2048, 138.2529],
  KR: [35.9078, 127.7669],
  SG: [1.3521, 103.8198],
  AU: [-25.2744, 133.7751],
  NZ: [-40.9006, 174.886],
  HK: [22.3193, 114.1694],
  TW: [23.6978, 120.9605],
  CN: [35.8617, 104.1954],
  MY: [4.2105, 101.9758],
  ID: [-0.7893, 113.9213],
  TH: [15.87, 100.9925],
  VN: [14.0583, 108.2772],
  IN: [20.5937, 78.9629],
  AE: [23.4241, 53.8478],
  SA: [23.8859, 45.0792],
  QA: [25.3548, 51.1839],
  KW: [29.3117, 47.4818],
  BH: [26.0667, 50.5577],
  OM: [21.4735, 55.9754],
  DE: [51.1657, 10.4515],
  FR: [46.2276, 2.2137],
  NL: [52.1326, 5.2913],
  IT: [41.8719, 12.5674],
  ES: [40.4637, -3.7492],
  SE: [60.1282, 18.6435],
  NO: [60.472, 8.4689],
  DK: [56.2639, 9.5018],
  FI: [61.9241, 25.7482],
  CH: [46.8182, 8.2275],
  IE: [53.1424, -7.6921],
  BE: [50.5039, 4.4699],
  AT: [47.5162, 14.5501],
  PL: [51.9194, 19.1451],
  CZ: [49.8175, 15.473],
  PT: [39.3999, -8.2245],
  GR: [39.0742, 21.8243],
  TR: [38.9637, 35.2433],
  RU: [61.524, 105.3188],
  UA: [48.3794, 31.1656],
  BR: [-14.235, -51.9253],
  MX: [23.6345, -102.5528],
  AR: [-38.4161, -63.6167],
  CL: [-35.6751, -71.543],
  CO: [4.5709, -74.2973],
  PE: [-9.19, -75.0152],
  ZA: [-30.5595, 22.9375],
  EG: [26.8206, 30.8025],
  NG: [9.082, 8.6753],
  KE: [-0.0236, 37.9062],
  IL: [31.0461, 34.8516],
  PK: [30.3753, 69.3451],
  BD: [23.685, 90.3563],
  LK: [7.8731, 80.7718],
  NP: [28.3949, 84.124],
  KH: [12.5657, 104.991],
  LA: [19.8563, 102.4955],
  MM: [21.9162, 95.956],
  BN: [4.5353, 114.7277],
};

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
const recentBlobVisits = new Map();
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
        const result = await get(b.pathname, { access: 'private', useCache: false });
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

async function listVisitBlobs() {
  const { list } = getBlobSdk();
  const blobs = [];
  let cursor;

  do {
    const page = await list({ prefix: VISITS_BLOB_PREFIX, cursor, limit: 1000 });
    if (Array.isArray(page.blobs)) {
      blobs.push(...page.blobs);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return blobs;
}

async function readVisitsFromBlob() {
  const { get } = getBlobSdk();
  const blobs = await listVisitBlobs();

  const items = await Promise.all(
    blobs.map(async (b) => {
      try {
        const result = await get(b.pathname, { access: 'private', useCache: false });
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

function computeVisitorIdPrefix(visitorId) {
  if (!visitorId) return '';
  return crypto
    .createHash('sha256')
    .update(`vid|${visitorId}|${VISITOR_HASH_SALT}`)
    .digest('hex')
    .slice(0, 12);
}

function parseVisitBlobMeta(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith(VISITS_BLOB_PREFIX)) {
    return null;
  }
  const base = pathname.slice(VISITS_BLOB_PREFIX.length);
  const v2 = /^(\d{15})-h([0-9a-f]{16})-v([0-9a-f]{12})-[a-z0-9-]+\.json$/i.exec(base);
  if (v2) {
    return {
      ts: Number(v2[1]),
      hashPrefix: v2[2].toLowerCase(),
      vidPrefix: v2[3].toLowerCase(),
    };
  }
  const v1 = /^(\d{15})-h([0-9a-f]{16})-[a-z0-9-]+\.json$/i.exec(base);
  if (v1) {
    return {
      ts: Number(v1[1]),
      hashPrefix: v1[2].toLowerCase(),
      vidPrefix: '',
    };
  }
  return null;
}

function pruneRecentBlobVisits(nowMs) {
  for (const [key, ts] of recentBlobVisits.entries()) {
    if (nowMs - ts >= VISIT_DEDUP_WINDOW_MS) {
      recentBlobVisits.delete(key);
    }
  }
}

async function recordVisitInBlob(entry, hasClientVisitorId) {
  const { put } = getBlobSdk();
  const ts = Date.parse(entry.visitedAt) || Date.now();
  const hashKey = `h:${entry.visitorHash}`;
  const vidPrefix = hasClientVisitorId ? computeVisitorIdPrefix(entry.visitorId) : '';
  const vidKey = vidPrefix ? `v:${vidPrefix}` : '';

  pruneRecentBlobVisits(ts);
  const lastHashTs = recentBlobVisits.get(hashKey);
  if (lastHashTs !== undefined && Math.abs(ts - lastHashTs) < VISIT_DEDUP_WINDOW_MS) {
    return { recorded: false, deduplicated: true };
  }
  if (vidKey) {
    const lastVidTs = recentBlobVisits.get(vidKey);
    if (lastVidTs !== undefined && Math.abs(ts - lastVidTs) < VISIT_DEDUP_WINDOW_MS) {
      return { recorded: false, deduplicated: true };
    }
  }

  // Reserve immediately to block concurrent double-fires on the same warm instance.
  recentBlobVisits.set(hashKey, ts);
  if (vidKey) recentBlobVisits.set(vidKey, ts);

  try {
    const hashPrefix = entry.visitorHash.slice(0, 16).toLowerCase();
    const blobs = await listVisitBlobs();
    for (const b of blobs) {
      const meta = parseVisitBlobMeta(b.pathname);
      if (!meta || !Number.isFinite(meta.ts)) continue;
      const withinWindow = Math.abs(ts - meta.ts) < VISIT_DEDUP_WINDOW_MS;
      const sameIpUa = withinWindow && meta.hashPrefix === hashPrefix;
      const sameDevice = Boolean(vidPrefix && meta.vidPrefix && meta.vidPrefix === vidPrefix);
      if (sameIpUa || sameDevice) {
        recentBlobVisits.set(hashKey, meta.ts);
        if (vidKey) recentBlobVisits.set(vidKey, meta.ts);
        return { recorded: false, deduplicated: true };
      }
    }

    const vidSegment = vidPrefix ? `-v${vidPrefix}` : '-v000000000000';
    const pathname = `${VISITS_BLOB_PREFIX}${String(ts).padStart(15, '0')}-h${hashPrefix}${vidSegment}-${entry.id.slice(0, 8)}.json`;
    await put(pathname, JSON.stringify(entry), {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
    });
    return { recorded: true, deduplicated: false, entry };
  } catch (err) {
    recentBlobVisits.delete(hashKey);
    if (vidKey) recentBlobVisits.delete(vidKey);
    throw err;
  }
}

async function clearAllVisits() {
  recentBlobVisits.clear();
  if (useBlobStorage()) {
    const { del } = getBlobSdk();
    const blobs = await listVisitBlobs();
    if (blobs.length > 0) {
      const targets = blobs.map((b) => b.url || b.pathname);
      for (let i = 0; i < targets.length; i += 100) {
        await del(targets.slice(i, i + 100));
      }
    }
    return blobs.length;
  }

  let removed = 0;
  const existing = await readVisitsFromFile();
  removed = existing.length;
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.writeFile(VISITS_FILE, '[]\n', 'utf8');
  return removed;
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

function recordVisitInFile(entry, hasClientVisitorId) {
  const next = visitsWriteQueue.then(async () => {
    const visits = await readVisitsFromFile();
    const ts = Date.parse(entry.visitedAt) || Date.now();
    const isDuplicate = visits.some((existing) => {
      if (!existing || typeof existing !== 'object') return false;
      const existingTs = Date.parse(existing.visitedAt);
      if (!Number.isFinite(existingTs) || Math.abs(ts - existingTs) >= VISIT_DEDUP_WINDOW_MS) {
        return false;
      }
      if (entry.visitorHash && existing.visitorHash && existing.visitorHash === entry.visitorHash) {
        return true;
      }
      if (hasClientVisitorId && entry.visitorId && existing.visitorId === entry.visitorId) {
        return true;
      }
      return false;
    });

    if (isDuplicate) {
      return { recorded: false, deduplicated: true };
    }

    visits.unshift(entry);
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(VISITS_FILE, `${JSON.stringify(visits, null, 2)}\n`, 'utf8');
    return { recorded: true, deduplicated: false, entry };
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

async function recordVisit(entry, hasClientVisitorId) {
  if (useBlobStorage()) {
    return recordVisitInBlob(entry, hasClientVisitorId);
  }
  return recordVisitInFile(entry, hasClientVisitorId);
}

function safeHeaderDecode(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    return decodeURIComponent(value.trim());
  } catch {
    return value.trim();
  }
}

function parseCoordinate(value, min, max) {
  if (value === undefined || value === null) return null;
  const raw = typeof value === 'number' ? String(value) : String(value).trim();
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return Number(num.toFixed(4));
}

function parseLatLng(rawLat, rawLng) {
  const lat = parseCoordinate(rawLat, -90, 90);
  const lng = parseCoordinate(rawLng, -180, 180);
  if (lat === null || lng === null) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

function isBotRequest(req) {
  const ua = String(req.headers['user-agent'] || '').trim();
  if (ua && BOT_UA_PATTERN.test(ua)) return true;
  const purpose = String(
    req.headers['sec-purpose'] || req.headers['x-purpose'] || req.headers.purpose || ''
  ).trim();
  if (purpose && PREVIEW_PURPOSE_PATTERN.test(purpose)) return true;
  return false;
}

function isStoredBotVisit(visit) {
  if (!visit || typeof visit !== 'object') return true;
  if (visit.isBot === true) return true;
  if (typeof visit.userAgent === 'string' && BOT_UA_PATTERN.test(visit.userAgent)) {
    return true;
  }
  return false;
}

function extractClientIp(req) {
  const forwarded =
    req.headers['x-vercel-forwarded-for'] ||
    req.headers['x-forwarded-for'] ||
    req.headers['cf-connecting-ip'] ||
    req.headers['x-real-ip'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return String(forwarded[0]).split(',')[0].trim();
  }
  return String(req.socket?.remoteAddress || '').trim();
}

function isLoopbackIp(ip) {
  if (!ip) return true;
  const normalized = ip.toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '::ffff:127.0.0.1' ||
    normalized === 'localhost'
  );
}

function computeVisitorHash({ clientIp, userAgent, rawVisitorId, geoFingerprint }) {
  const ua = String(userAgent || '').trim();
  // On loopback without proxy IP headers, include geo + client-supplied visitorId so local
  // multi-location seeding and multi-visitor tests don't collide on 127.0.0.1 while reloads still dedup.
  const identitySource = isLoopbackIp(clientIp)
    ? `loopback|${geoFingerprint || ''}|${rawVisitorId || ''}|${ua}|${VISITOR_HASH_SALT}`
    : `${clientIp}|${ua}|${VISITOR_HASH_SALT}`;
  return crypto.createHash('sha256').update(identitySource).digest('hex').slice(0, 32);
}

function detectDevice(userAgent) {
  const ua = String(userAgent || '');
  if (/mobile|android|iphone|ipad|ipod|blackberry|iemobile|opera mini|tablet|kindle|silk/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

function normalizeCountry(rawCountry, rawCountryCode) {
  const explicitCode =
    typeof rawCountryCode === 'string' ? rawCountryCode.trim().toUpperCase() : '';
  const raw = typeof rawCountry === 'string' ? rawCountry.trim() : '';

  let countryCode = /^[A-Z]{2}$/.test(explicitCode) ? explicitCode : '';
  if (!countryCode && /^[A-Z]{2}$/i.test(raw)) {
    countryCode = raw.toUpperCase();
  }

  if (countryCode === 'XX' || countryCode === 'ZZ' || countryCode === 'T1') {
    return { countryCode: '', country: 'Unknown' };
  }

  if (countryCode && REGION_DISPLAY_NAMES) {
    try {
      const resolved = REGION_DISPLAY_NAMES.of(countryCode);
      if (resolved && resolved !== countryCode) {
        return { countryCode, country: resolved };
      }
    } catch {
      // Fall through to raw value.
    }
  }

  if (raw && !/^[A-Z]{2}$/i.test(raw)) {
    return { countryCode, country: raw };
  }
  return { countryCode, country: countryCode || 'Unknown' };
}

function isNumericOrPlaceholderRegion(region) {
  if (!region) return true;
  const trimmed = region.trim();
  if (!trimmed) return true;
  if (/^\d+$/.test(trimmed)) return true;
  if (/^(00|unknown|n\/a|none)$/i.test(trimmed)) return true;
  return false;
}

function formatLocationLabel(city, region, country, countryCode) {
  const cleanCity = String(city || '').trim();
  const cleanRegion = String(region || '').trim();
  const cleanCountry = String(country || '').trim();

  if (cleanCity.toLowerCase() === 'localhost' && (!cleanCountry || cleanCountry.toLowerCase() === 'local')) {
    return 'Localhost';
  }

  const parts = [];
  if (cleanCity) parts.push(cleanCity);

  const includeStateCode =
    cleanRegion &&
    cleanRegion !== cleanCity &&
    !isNumericOrPlaceholderRegion(cleanRegion) &&
    ((cleanCity && STATE_LABEL_COUNTRIES.has(countryCode) && /^[A-Z]{2}$/.test(cleanRegion)) ||
      !cleanCity);

  if (includeStateCode) {
    parts.push(cleanRegion);
  }

  if (cleanCountry && cleanCountry.toLowerCase() !== 'unknown' && cleanCountry.toLowerCase() !== 'local') {
    parts.push(cleanCountry);
  }

  return parts.length ? parts.join(', ') : 'Unknown';
}

function slugifyLocationId(city, region, countryCode, country) {
  const parts = [];
  if (city) parts.push(city);
  if (
    city &&
    region &&
    !isNumericOrPlaceholderRegion(region) &&
    STATE_LABEL_COUNTRIES.has(countryCode) &&
    /^[A-Z]{2}$/.test(region)
  ) {
    parts.push(region);
  }
  parts.push(countryCode || country || 'unknown');

  return (
    parts
      .join('-')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unknown'
  );
}

function normalizeCityKey(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function lookupFallbackCoords(city, countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  const normCity = normalizeCityKey(city);

  if (normCity && code) {
    const exact = CITY_COORDS[`${normCity}|${code}`];
    if (exact) return { lat: exact[0], lng: exact[1] };

    const stripped = normCity.replace(/\s+city$/i, '').replace(/^city of\s+/i, '').trim();
    if (stripped && stripped !== normCity) {
      const strippedMatch = CITY_COORDS[`${stripped}|${code}`];
      if (strippedMatch) return { lat: strippedMatch[0], lng: strippedMatch[1] };
    }
  }

  if (code && COUNTRY_COORDS[code]) {
    const cc = COUNTRY_COORDS[code];
    return { lat: cc[0], lng: cc[1] };
  }

  return null;
}

function resolveVisitCoords(visit, city, countryCode) {
  const exact = parseLatLng(visit.lat, visit.lng);
  if (exact) {
    return { lat: exact.lat, lng: exact.lng, approximate: false };
  }
  const fallback = lookupFallbackCoords(city, countryCode);
  if (fallback) {
    return { lat: fallback.lat, lng: fallback.lng, approximate: true };
  }
  return { lat: null, lng: null, approximate: true };
}

function createIdentityResolver() {
  const parent = new Map();

  function find(key) {
    if (!parent.has(key)) {
      parent.set(key, key);
      return key;
    }
    let root = key;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    let curr = key;
    while (parent.get(curr) !== root) {
      const next = parent.get(curr);
      parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  function union(a, b) {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) {
      parent.set(rootB, rootA);
    }
  }

  return { find, union };
}

function buildAnalyticsSummary(rawVisits, totalMessages) {
  const isProdBlob = useBlobStorage();

  // Filter out detectable bot records and stray localhost dev noise in production Blob storage.
  const filtered = (Array.isArray(rawVisits) ? rawVisits : []).filter((v) => {
    if (isStoredBotVisit(v)) return false;
    if (
      isProdBlob &&
      String(v.city || '').toLowerCase() === 'localhost' &&
      String(v.country || '').toLowerCase() === 'local'
    ) {
      return false;
    }
    return true;
  });

  // Deduplicate rapid repeat visits (e.g., legacy reloads / double-fires) in chronological order.
  const chronological = filtered
    .slice()
    .sort((a, b) => String(a.visitedAt || '').localeCompare(String(b.visitedAt || '')));

  const lastSeenByKey = new Map();
  const dedupedChronological = [];

  for (const v of chronological) {
    const ts = Date.parse(v.visitedAt);
    const keys = [];
    if (typeof v.visitorHash === 'string' && v.visitorHash.trim()) {
      keys.push(`h:${v.visitorHash.trim()}`);
    }
    if (typeof v.visitorId === 'string' && v.visitorId.trim()) {
      keys.push(`v:${v.visitorId.trim()}`);
    }

    let isRapidDup = false;
    if (Number.isFinite(ts) && keys.length > 0) {
      for (const k of keys) {
        const prevTs = lastSeenByKey.get(k);
        if (prevTs !== undefined && Math.abs(ts - prevTs) < VISIT_DEDUP_WINDOW_MS) {
          isRapidDup = true;
          break;
        }
      }
    }

    if (isRapidDup) continue;

    if (Number.isFinite(ts)) {
      for (const k of keys) {
        lastSeenByKey.set(k, ts);
      }
    }
    dedupedChronological.push(v);
  }

  // Newest-first for presentation and recency.
  const visits = dedupedChronological.reverse();

  // Link visitorHash <-> visitorId via union-find so unique visitors remain accurate across
  // both in-app browser re-opens (same hash, new visitorId) and network switches (same visitorId, new hash).
  const resolver = createIdentityResolver();
  const visitPrimaryKeys = visits.map((v, idx) => {
    const hashKey =
      typeof v.visitorHash === 'string' && v.visitorHash.trim()
        ? `h:${v.visitorHash.trim()}`
        : '';
    const vidKey =
      typeof v.visitorId === 'string' && v.visitorId.trim()
        ? `v:${v.visitorId.trim()}`
        : '';

    if (hashKey && vidKey) {
      resolver.union(hashKey, vidKey);
      return hashKey;
    }
    if (hashKey) {
      resolver.find(hashKey);
      return hashKey;
    }
    if (vidKey) {
      resolver.find(vidKey);
      return vidKey;
    }
    const fallbackKey = `id:${v.id || idx}`;
    resolver.find(fallbackKey);
    return fallbackKey;
  });

  const globalUniqueSet = new Set();
  const locationMap = new Map();
  let mobile = 0;
  let desktop = 0;
  const recentVisits = [];

  for (let i = 0; i < visits.length; i += 1) {
    const v = visits[i];
    const canonicalVisitor = resolver.find(visitPrimaryKeys[i]);
    globalUniqueSet.add(canonicalVisitor);

    const device = v.device === 'Mobile' ? 'Mobile' : 'Desktop';
    if (device === 'Mobile') mobile += 1;
    else desktop += 1;

    const city = String(v.city || '').trim();
    const region = String(v.region || '').trim();
    const { country, countryCode } = normalizeCountry(v.country, v.countryCode);
    const label = formatLocationLabel(city, region, country, countryCode);
    const locId = slugifyLocationId(city, region, countryCode, country);
    const coords = resolveVisitCoords(v, city, countryCode);
    const visitedAt = String(v.visitedAt || '');

    let loc = locationMap.get(locId);
    if (!loc) {
      loc = {
        id: locId,
        label,
        city,
        country,
        countryCode,
        lat: coords.lat,
        lng: coords.lng,
        approximate: coords.approximate,
        count: 0,
        mobile: 0,
        desktop: 0,
        lastVisitedAt: visitedAt,
        _uniqueSet: new Set(),
      };
      locationMap.set(locId, loc);
    }

    loc.count += 1;
    loc._uniqueSet.add(canonicalVisitor);
    if (device === 'Mobile') loc.mobile += 1;
    else loc.desktop += 1;

    if (visitedAt && (!loc.lastVisitedAt || visitedAt > loc.lastVisitedAt)) {
      loc.lastVisitedAt = visitedAt;
    }
    // Prefer exact IP-header coordinates over fallback coordinates when merging visits for a location.
    if (coords.lat !== null && coords.lng !== null && (loc.lat === null || (loc.approximate && !coords.approximate))) {
      loc.lat = coords.lat;
      loc.lng = coords.lng;
      loc.approximate = coords.approximate;
    }

    if (recentVisits.length < 25) {
      recentVisits.push({
        id: locId,
        label,
        city,
        country,
        countryCode,
        lat: coords.lat,
        lng: coords.lng,
        approximate: coords.approximate,
        device,
        visitedAt,
      });
    }
  }

  const byLocation = Array.from(locationMap.values())
    .map((loc) => ({
      id: loc.id,
      lat: loc.lat,
      lng: loc.lng,
      label: loc.label,
      city: loc.city,
      country: loc.country,
      countryCode: loc.countryCode,
      count: loc.count,
      uniqueCount: loc._uniqueSet.size,
      mobile: loc.mobile,
      desktop: loc.desktop,
      approximate: loc.approximate,
      lastVisitedAt: loc.lastVisitedAt,
    }))
    .sort((a, b) => b.count - a.count || b.lastVisitedAt.localeCompare(a.lastVisitedAt));

  const mapPoints = byLocation.filter(
    (loc) => typeof loc.lat === 'number' && typeof loc.lng === 'number'
  );

  return {
    totalVisits: visits.length,
    uniqueVisitors: globalUniqueSet.size,
    totalMessages,
    byDevice: { mobile, desktop },
    mapPoints,
    byLocation,
    recentVisits,
    accuracyNote: ACCURACY_NOTE,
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
  if (typeof header === 'string' && header.trim()) {
    return header.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match && match[1]) return match[1].trim();
  }
  return '';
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

    if (isBotRequest(req)) {
      return sendJson(res, 200, { ok: true, ignored: true });
    }

    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      body = {};
    }

    const rawVisitorId = typeof body.visitorId === 'string' ? body.visitorId.trim().slice(0, 64) : '';
    const hasClientVisitorId = /^[a-zA-Z0-9_-]{4,64}$/.test(rawVisitorId);
    const visitorId = hasClientVisitorId ? rawVisitorId : crypto.randomUUID();

    const rawCountry = safeHeaderDecode(
      req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry']
    );
    const city = safeHeaderDecode(req.headers['x-vercel-ip-city']);
    const region = safeHeaderDecode(req.headers['x-vercel-ip-country-region']);
    const parsedCoords = parseLatLng(
      req.headers['x-vercel-ip-latitude'],
      req.headers['x-vercel-ip-longitude']
    );
    const isLocal =
      !rawCountry &&
      !city &&
      !parsedCoords &&
      /^(localhost|127\.0\.0\.1)/i.test(String(req.headers.host || ''));

    const { country, countryCode } = isLocal
      ? { country: 'Local', countryCode: '' }
      : normalizeCountry(rawCountry, rawCountry);

    const clientIp = extractClientIp(req);
    const userAgent = String(req.headers['user-agent'] || '').trim();
    const geoFingerprint = `${city}|${countryCode || country}|${parsedCoords ? `${parsedCoords.lat},${parsedCoords.lng}` : ''}`;
    const visitorHash = computeVisitorHash({
      clientIp,
      userAgent,
      rawVisitorId: hasClientVisitorId ? rawVisitorId : '',
      geoFingerprint,
    });

    const visitEntry = {
      id: crypto.randomUUID(),
      visitorId,
      visitorHash,
      city: city || (isLocal ? 'Localhost' : ''),
      region: region || '',
      country,
      countryCode,
      lat: parsedCoords ? parsedCoords.lat : null,
      lng: parsedCoords ? parsedCoords.lng : null,
      device: detectDevice(userAgent),
      visitedAt: new Date().toISOString(),
    };

    const result = await recordVisit(visitEntry, hasClientVisitorId);
    if (result.deduplicated) {
      return sendJson(res, 200, { ok: true, deduplicated: true });
    }
    return sendJson(res, 201, { ok: true });
  }

  if (pathname === '/api/host/analytics') {
    const token = getHostToken(req);
    if (!verifyHostToken(token)) {
      return sendJson(res, 401, { error: 'Host authentication required.' });
    }
    if (method === 'GET') {
      const [visits, messages] = await Promise.all([readVisits(), readMessages()]);
      return sendJson(res, 200, buildAnalyticsSummary(visits, messages.length));
    }
    if (method === 'DELETE') {
      const cleared = await clearAllVisits();
      return sendJson(res, 200, { ok: true, cleared });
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
