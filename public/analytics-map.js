const LEAFLET_CSS_URL = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.css';
const LEAFLET_JS_URL = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.min.js';
const ESRI_DARK_BASE_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRI_DARK_REF_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';

const DEFAULT_CENTER = [14, 121];
const DEFAULT_ZOOM = 4;

let leafletLoadPromise = null;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function formatLastSeen(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function loadStylesheet(href) {
  return new Promise((resolve) => {
    const existing = document.querySelector(`link[rel="stylesheet"][href="${href}"]`);
    if (existing) {
      resolve();
      return;
    }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.crossOrigin = '';

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    window.setTimeout(done, 4000);
    document.head.appendChild(link);
  });
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }

    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.L), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Leaflet script.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = '';
    script.addEventListener(
      'load',
      () => {
        if (window.L) {
          resolve(window.L);
        } else {
          reject(new Error('Leaflet loaded without exposing window.L.'));
        }
      },
      { once: true }
    );
    script.addEventListener('error', () => reject(new Error('Could not load Leaflet library.')), {
      once: true,
    });
    document.head.appendChild(script);
  });
}

export function ensureLeafletLoaded() {
  if (!leafletLoadPromise) {
    leafletLoadPromise = Promise.all([
      loadStylesheet(LEAFLET_CSS_URL),
      loadScript(LEAFLET_JS_URL),
    ])
      .then(([, L]) => L)
      .catch((err) => {
        leafletLoadPromise = null;
        throw err;
      });
  }
  return leafletLoadPromise;
}

function isValidCoord(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function buildPopupElement(point) {
  const wrap = document.createElement('div');
  wrap.className = 'ny-popup-card';

  const header = document.createElement('div');
  header.className = 'ny-popup-head';

  const title = document.createElement('strong');
  title.className = 'ny-popup-title';
  title.textContent = point.label || 'Unknown location';
  header.appendChild(title);

  if (point.approximate) {
    const approx = document.createElement('span');
    approx.className = 'ny-popup-approx';
    approx.textContent = 'approx.';
    header.appendChild(approx);
  }
  wrap.appendChild(header);

  const count = Number(point.count) || 0;
  const uniqueCount = Number(point.uniqueCount ?? point.uniqueVisitors ?? count) || 0;

  const counts = document.createElement('div');
  counts.className = 'ny-popup-counts';
  counts.textContent = `${count} ${count === 1 ? 'visit' : 'visits'} · ${uniqueCount} unique`;
  wrap.appendChild(counts);

  const mobile = Number(point.mobile) || 0;
  const desktop = Number(point.desktop) || 0;
  const meta = document.createElement('div');
  meta.className = 'ny-popup-meta';

  const devices = document.createElement('span');
  devices.textContent = `${mobile} mobile, ${desktop} desktop`;
  meta.appendChild(devices);

  const lastSeen = formatLastSeen(point.lastVisitedAt);
  if (lastSeen) {
    const seen = document.createElement('span');
    seen.className = 'ny-popup-seen';
    seen.textContent = `Last seen ${lastSeen}`;
    meta.appendChild(seen);
  }

  wrap.appendChild(meta);
  return wrap;
}

function createPinIcon(L, point) {
  const count = Math.max(1, Number(point.count) || 1);
  const isCluster = count >= 2;
  const size = isCluster
    ? Math.min(40, 24 + Math.round(Math.log2(count) * 5.5))
    : 18;
  const haloSize = size + 16;

  const html = isCluster
    ? `<span class="ny-pin ny-pin--cluster" style="--pin-size:${size}px"><span class="ny-pin-pulse"></span><span class="ny-pin-core">${count}</span></span>`
    : `<span class="ny-pin" style="--pin-size:${size}px"><span class="ny-pin-pulse"></span><span class="ny-pin-core"></span></span>`;

  return L.divIcon({
    className: 'ny-pin-wrapper',
    html,
    iconSize: [haloSize, haloSize],
    iconAnchor: [haloSize / 2, haloSize / 2],
    popupAnchor: [0, -(size / 2 + 4)],
  });
}

export class AnalyticsMap {
  constructor(container, { onMarkerSelect } = {}) {
    this.container = container;
    this.onMarkerSelect = typeof onMarkerSelect === 'function' ? onMarkerSelect : null;
    this.L = null;
    this.map = null;
    this.baseTileLayer = null;
    this.refTileLayer = null;
    this.markerLayer = null;
    this.points = [];
    this.usePacificWrap = false;
    this.markersById = new Map();
    this.markersByLabel = new Map();
    this.markersList = [];
    this.tileErrors = 0;
    this.tileSuccesses = 0;
    this.resizeObserver = null;
    this.pendingFit = false;
    this._pendingMoveEnd = null;
  }

  async mount() {
    if (this.map) return true;
    if (!this.container) return false;

    try {
      this.L = await ensureLeafletLoaded();
    } catch (err) {
      console.warn('[AnalyticsMap] Leaflet load failed:', err);
      this.container.classList.add('is-tile-fallback');
      return false;
    }

    if (this.map) return true;

    const L = this.L;
    this.map = L.map(this.container, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      minZoom: 1,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: true,
      worldCopyJump: false,
    });

    this.baseTileLayer = L.tileLayer(ESRI_DARK_BASE_TILES, {
      maxNativeZoom: 16,
      maxZoom: 18,
      minZoom: 1,
      noWrap: false,
      zIndex: 200,
      attribution: '&copy; Esri &middot; &copy; OpenStreetMap',
    });

    this.refTileLayer = L.tileLayer(ESRI_DARK_REF_TILES, {
      maxNativeZoom: 16,
      maxZoom: 18,
      minZoom: 1,
      noWrap: false,
      opacity: 0.9,
      zIndex: 210,
    });

    this.baseTileLayer.on('tileload', () => {
      this.tileSuccesses += 1;
      this.container.classList.remove('is-tile-fallback');
    });

    this.baseTileLayer.on('tileerror', () => {
      this.tileErrors += 1;
      if (this.tileSuccesses === 0) {
        this.container.classList.add('is-tile-fallback');
      }
    });

    this.baseTileLayer.addTo(this.map);
    this.refTileLayer.addTo(this.map);
    this.markerLayer = L.layerGroup().addTo(this.map);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.map && this.container.offsetWidth > 0 && this.container.offsetHeight > 0) {
          this.map.invalidateSize({ animate: false });
        }
      });
      this.resizeObserver.observe(this.container);
    }

    return true;
  }

  _toDisplayLng(lng) {
    return this.usePacificWrap && lng < 0 ? lng + 360 : lng;
  }

  setPoints(rawPoints) {
    const valid = Array.isArray(rawPoints)
      ? rawPoints
          .filter((p) => p && isValidCoord(Number(p.lat), Number(p.lng)))
          .map((p) => ({
            ...p,
            lat: Number(p.lat),
            lng: Number(p.lng),
          }))
      : [];

    // Detect transpacific spans (e.g., East Asia + US West Coast) and shift negative
    // longitudes by +360 so bounds and markers frame cleanly across the Pacific.
    let usePacific = false;
    if (valid.length >= 2) {
      const stdLngs = valid.map((p) => p.lng);
      const stdSpan = Math.max(...stdLngs) - Math.min(...stdLngs);
      if (stdSpan > 180) {
        const pacLngs = stdLngs.map((l) => (l < 0 ? l + 360 : l));
        const pacSpan = Math.max(...pacLngs) - Math.min(...pacLngs);
        usePacific = pacSpan < stdSpan;
      }
    }
    this.usePacificWrap = usePacific;

    this.points = valid.map((p) => ({
      ...p,
      displayLng: this._toDisplayLng(p.lng),
    }));
    this.markersById.clear();
    this.markersByLabel.clear();
    this.markersList = [];

    if (!this.map || !this.markerLayer || !this.L) return this.points.length;

    const L = this.L;
    this.markerLayer.clearLayers();

    for (const point of this.points) {
      const marker = L.marker([point.lat, point.displayLng], {
        icon: createPinIcon(L, point),
        riseOnHover: true,
        keyboard: true,
        title: point.label || '',
      });

      marker.bindPopup(buildPopupElement(point), {
        className: 'ny-map-popup',
        maxWidth: 256,
        minWidth: 185,
        closeButton: true,
        autoPanPadding: [26, 26],
      });

      marker.on('mouseover', () => {
        marker.openPopup();
      });

      marker.on('click', () => {
        marker.openPopup();
        if (this.onMarkerSelect) {
          this.onMarkerSelect(point);
        }
      });

      marker.addTo(this.markerLayer);

      const entry = { point, marker };
      this.markersList.push(entry);
      if (point.id) {
        this.markersById.set(String(point.id), entry);
      }
      if (point.label) {
        this.markersByLabel.set(String(point.label).toLowerCase(), entry);
      }
    }

    this.pendingFit = true;
    this.fitAll({ animate: false });
    return this.points.length;
  }

  fitAll({ animate = true } = {}) {
    if (!this.map || !this.L) return;
    const allowAnimate = animate && !prefersReducedMotion();

    if (this.points.length === 0) {
      this.map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: allowAnimate });
      return;
    }

    if (this.points.length === 1) {
      const p = this.points[0];
      this.map.setView([p.lat, p.displayLng], 9, { animate: allowAnimate });
      return;
    }

    const bounds = this.L.latLngBounds(this.points.map((p) => [p.lat, p.displayLng]));
    this.map.fitBounds(bounds, {
      padding: [42, 42],
      maxZoom: 11,
      animate: allowAnimate,
    });
  }

  refreshSize({ fit = false } = {}) {
    if (!this.map || !this.container) return;
    if (this.container.offsetWidth === 0 || this.container.offsetHeight === 0) return;

    this.map.invalidateSize({ animate: false });
    if (fit || this.pendingFit) {
      this.pendingFit = false;
      this.fitAll({ animate: false });
    }
  }

  _findMarker({ id, label, lat, lng }) {
    if (id && this.markersById.has(String(id))) {
      return this.markersById.get(String(id));
    }
    if (label && this.markersByLabel.has(String(label).toLowerCase())) {
      return this.markersByLabel.get(String(label).toLowerCase());
    }
    if (isValidCoord(lat, lng) && this.markersList.length > 0) {
      let best = null;
      let bestDist = Infinity;
      for (const entry of this.markersList) {
        const dLat = entry.point.lat - lat;
        const dLng = entry.point.lng - lng;
        const distSq = dLat * dLat + dLng * dLng;
        if (distSq < bestDist) {
          bestDist = distSq;
          best = entry;
        }
      }
      if (best && bestDist < 1.0) {
        return best;
      }
    }
    return null;
  }

  focusLocation({ id, label, lat, lng } = {}) {
    if (!this.map) return false;
    const found = this._findMarker({
      id,
      label,
      lat: Number(lat),
      lng: Number(lng),
    });

    const targetLat = found ? found.point.lat : Number(lat);
    const rawTargetLng = found ? found.point.lng : Number(lng);
    if (!isValidCoord(targetLat, rawTargetLng)) return false;
    const targetLng = found ? found.point.displayLng : this._toDisplayLng(rawTargetLng);

    if (this._pendingMoveEnd) {
      this.map.off('moveend', this._pendingMoveEnd);
      this._pendingMoveEnd = null;
    }

    const targetZoom = Math.max(this.map.getZoom(), 10);
    const currentCenter = this.map.getCenter();
    const alreadyThere =
      currentCenter.distanceTo([targetLat, targetLng]) < 250 &&
      Math.abs(this.map.getZoom() - targetZoom) < 0.05;

    if (alreadyThere || prefersReducedMotion()) {
      if (!alreadyThere) {
        this.map.setView([targetLat, targetLng], targetZoom, { animate: false });
      }
      if (found) found.marker.openPopup();
    } else {
      if (found) {
        this._pendingMoveEnd = () => {
          this._pendingMoveEnd = null;
          found.marker.openPopup();
        };
        this.map.once('moveend', this._pendingMoveEnd);
      }
      this.map.flyTo([targetLat, targetLng], targetZoom, {
        duration: 0.72,
        easeLinearity: 0.25,
      });
    }

    return true;
  }
}
