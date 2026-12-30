import { HillScene } from '/scene.js';
import { AnalyticsMap } from '/analytics-map.js';

const MARKER_LABELS = {
  companion: 'Sitting Buddy',
  doll: 'Plushie Doll',
  lantern: 'Sky Lantern',
  gift: 'Gift Box',
  jar: 'Starry Jar',
};

const MARKER_ICONS = {
  companion:
    '<svg viewBox="0 0 32 32" fill="none"><circle cx="16" cy="11" r="4.5" stroke="currentColor" stroke-width="1.7"/><path d="M9.5 24.5c0-4 2.8-7 6.5-7s6.5 3 6.5 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12.5 24.5h7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  doll:
    '<svg viewBox="0 0 32 32" fill="none"><circle cx="11.5" cy="9.5" r="2.2" stroke="currentColor" stroke-width="1.6"/><circle cx="20.5" cy="9.5" r="2.2" stroke="currentColor" stroke-width="1.6"/><circle cx="16" cy="13.5" r="4.6" stroke="currentColor" stroke-width="1.7"/><path d="M11 24.5c.6-3.2 2.4-5.2 5-5.2s4.4 2 5 5.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="14.3" cy="13.2" r="0.9" fill="currentColor"/><circle cx="17.7" cy="13.2" r="0.9" fill="currentColor"/></svg>',
  lantern:
    '<svg viewBox="0 0 32 32" fill="none"><path d="M11 11.5c0-3 2.2-5 5-5s5 2 5 5l-1.4 9.5h-7.2L11 11.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12.4 21h7.2M16 21v3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="16" cy="14.2" r="2" fill="currentColor"/></svg>',
  gift:
    '<svg viewBox="0 0 32 32" fill="none"><rect x="8.5" y="13.5" width="15" height="11" rx="1.8" stroke="currentColor" stroke-width="1.7"/><path d="M7.5 13.5h17v-3h-17v3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M16 10.5v14M16 10.5c-1.8-2.8-5-2.6-4.5-.6.3 1.2 2.2.8 4.5.6Zm0 0c1.8-2.8 5-2.6 4.5-.6-.3 1.2-2.2.8-4.5.6Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  jar:
    '<svg viewBox="0 0 32 32" fill="none"><path d="M12 8h8v2.5h-8V8Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11 11.5h10l1.2 2.8v8.4a2 2 0 0 1-2 2h-8.4a2 2 0 0 1-2-2v-8.4l1.2-2.8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m16 14.8.7 1.7 1.8.2-1.4 1.2.4 1.8-1.5-.9-1.5.9.4-1.8-1.4-1.2 1.8-.2.7-1.7Z" fill="currentColor"/></svg>',
};

const STORAGE_HOST_TOKEN_KEY = 'ny2027_host_token';
const STORAGE_HOST_DEVICE_KEY = 'ny2027_is_host_device';
const STORAGE_VISITOR_ID_KEY = 'ny2027_visitor_id';
const STORAGE_VISIT_LOGGED_KEY = 'ny2027_visit_logged_v2';
const VISIT_CLIENT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const DEFAULT_UNLOCK_TIMESTAMP = Date.parse('2027-01-01T00:00:00+08:00');
const MODAL_CLOSE_MS = 220;
const SECRET_TAP_COUNT = 5;
const SECRET_TAP_WINDOW_MS = 2500;

const els = {
  canvasContainer: document.getElementById('canvas-container'),
  sceneStatus: document.getElementById('scene-status'),
  siteTitle: document.getElementById('site-title'),
  companionCount: document.getElementById('companion-count'),
  countdownPanel: document.getElementById('countdown-panel'),
  countdownCaption: document.getElementById('countdown-caption'),
  cdDays: document.getElementById('cd-days'),
  cdHours: document.getElementById('cd-hours'),
  cdMinutes: document.getElementById('cd-minutes'),
  cdSeconds: document.getElementById('cd-seconds'),
  celebrationBanner: document.getElementById('celebration-banner'),
  celebrationSub: document.getElementById('celebration-sub'),
  analyticsBtn: document.getElementById('analytics-btn'),
  hostLogoutBtn: document.getElementById('host-logout-btn'),
  previewToggle: document.getElementById('preview-toggle'),
  previewToggleLabel: document.getElementById('preview-toggle-label'),
  composeBtn: document.getElementById('compose-btn'),
  hoverTooltip: document.getElementById('hover-tooltip'),
  tooltipBadge: document.getElementById('tooltip-badge'),
  tooltipAuthor: document.getElementById('tooltip-author'),
  tooltipMeta: document.getElementById('tooltip-meta'),
  toast: document.getElementById('toast'),

  composeModal: document.getElementById('compose-modal'),
  composeForm: document.getElementById('compose-form'),
  authorName: document.getElementById('author-name'),
  markerGrid: document.getElementById('marker-grid'),
  swatchRow: document.getElementById('swatch-row'),
  messageText: document.getElementById('message-text'),
  messageCounter: document.getElementById('message-counter'),
  composeError: document.getElementById('compose-error'),
  composeSubmit: document.getElementById('compose-submit'),

  hostModal: document.getElementById('host-modal'),
  hostForm: document.getElementById('host-form'),
  hostPinInput: document.getElementById('host-pin-input'),
  hostError: document.getElementById('host-error'),
  hostSubmit: document.getElementById('host-submit'),

  analyticsModal: document.getElementById('analytics-modal'),
  analyticsClearBtn: document.getElementById('analytics-clear-btn'),
  analyticsRefreshBtn: document.getElementById('analytics-refresh-btn'),
  analyticsLoading: document.getElementById('analytics-loading'),
  analyticsError: document.getElementById('analytics-error'),
  analyticsContent: document.getElementById('analytics-content'),
  analyticsMap: document.getElementById('analytics-map'),
  analyticsFitBtn: document.getElementById('analytics-fit-btn'),
  analyticsMapEmpty: document.getElementById('analytics-map-empty'),
  statTotalVisits: document.getElementById('stat-total-visits'),
  statUniqueVisitors: document.getElementById('stat-unique-visitors'),
  statTotalMessages: document.getElementById('stat-total-messages'),
  analyticsDevices: document.getElementById('analytics-devices'),
  analyticsLocations: document.getElementById('analytics-locations'),
  analyticsRecentCount: document.getElementById('analytics-recent-count'),
  analyticsRecent: document.getElementById('analytics-recent'),
  analyticsAccuracyNote: document.getElementById('analytics-accuracy-note'),

  letterModal: document.getElementById('letter-modal'),
  letterEmblem: document.getElementById('letter-emblem'),
  letterAuthor: document.getElementById('letter-author'),
  letterMeta: document.getElementById('letter-meta'),
  letterLoading: document.getElementById('letter-loading'),
  letterSealedView: document.getElementById('letter-sealed-view'),
  waxSeal: document.getElementById('wax-seal'),
  letterSealedHeading: document.getElementById('letter-sealed-heading'),
  letterSealedCopy: document.getElementById('letter-sealed-copy'),
  letterSealedAction: document.getElementById('letter-sealed-action'),
  letterOpenView: document.getElementById('letter-open-view'),
  letterPreviewNote: document.getElementById('letter-preview-note'),
  letterBody: document.getElementById('letter-body'),
  letterSignature: document.getElementById('letter-signature'),
  letterError: document.getElementById('letter-error'),
};

const state = {
  messages: [],
  unlockTimestamp: DEFAULT_UNLOCK_TIMESTAMP,
  serverOffsetMs: 0,
  isUnlocked: false,
  hostToken: loadStoredHostToken(),
  previewMidnight: false,
  activeModal: null,
  modalHideTimers: new Map(),
  lastFocusedEl: null,
  selectedMessage: null,
  pendingMessageAfterHostLogin: null,
  lastPointer: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
  toastTimer: null,
  tooltipHideTimer: null,
  countdownTimer: null,
  fireworksActive: null,
};

let scene = null;
let analyticsMap = null;
let visitTrackedThisLoad = false;

function loadStoredHostToken() {
  try {
    return window.sessionStorage.getItem(STORAGE_HOST_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function saveStoredHostToken(token) {
  try {
    if (token) {
      window.sessionStorage.setItem(STORAGE_HOST_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(STORAGE_HOST_TOKEN_KEY);
    }
  } catch {
    // Ignore storage unavailability in restricted contexts.
  }
}

function getMarkerIconSvg(markerType) {
  return MARKER_ICONS[markerType] || MARKER_ICONS.companion;
}

function getSyncedNow() {
  return Date.now() + state.serverOffsetMs;
}

function isCelebrationActive() {
  return state.isUnlocked || (Boolean(state.hostToken) && state.previewMidnight);
}

function canReadLetterNow() {
  return Boolean(state.hostToken) && isCelebrationActive();
}

function formatDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function showToast(text, durationMs = 3000) {
  if (!els.toast) return;
  if (state.toastTimer) {
    window.clearTimeout(state.toastTimer);
  }
  els.toast.textContent = text;
  els.toast.hidden = false;
  state.toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
    state.toastTimer = null;
  }, durationMs);
}

function setFormError(el, message) {
  if (!el) return;
  if (message) {
    el.textContent = message;
    el.hidden = false;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

function updateCompanionCount() {
  const count = state.messages.length;
  if (count === 0) {
    els.companionCount.textContent = 'Asta waits quietly under the stars';
  } else if (count === 1) {
    els.companionCount.textContent = '1 keepsake on the hill';
  } else {
    els.companionCount.textContent = `${count} keepsakes on the hill`;
  }
}

function updateHostControls() {
  const isHost = Boolean(state.hostToken);
  els.hostLogoutBtn.hidden = !isHost;
  els.analyticsBtn.hidden = !isHost;
  els.previewToggle.hidden = !isHost;
  els.previewToggle.setAttribute('aria-pressed', String(isHost && state.previewMidnight));
  els.previewToggleLabel.textContent = state.previewMidnight ? 'Exit preview' : 'Preview midnight';
}

function syncCelebrationState() {
  const active = isCelebrationActive();
  els.countdownPanel.hidden = active;
  els.celebrationBanner.hidden = !active;

  if (active) {
    if (!state.isUnlocked && state.previewMidnight) {
      els.celebrationSub.textContent = 'Midnight preview active';
    } else if (state.hostToken) {
      els.celebrationSub.textContent = 'Click any keepsake to read its letter';
    } else {
      els.celebrationSub.textContent = 'Midnight has arrived on the hill';
    }
  }

  if (scene && typeof scene.setFireworksActive === 'function' && state.fireworksActive !== active) {
    state.fireworksActive = active;
    scene.setFireworksActive(active);
  }
}

function tickCountdown() {
  const remainingMs = state.unlockTimestamp - getSyncedNow();
  if (remainingMs <= 0) {
    if (!state.isUnlocked) {
      state.isUnlocked = true;
      syncCelebrationState();
      if (state.activeModal === 'letter' && state.selectedMessage) {
        openLetterModal(state.selectedMessage);
      }
    }
    els.cdDays.textContent = '0';
    els.cdHours.textContent = '00';
    els.cdMinutes.textContent = '00';
    els.cdSeconds.textContent = '00';
    return;
  }

  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  els.cdDays.textContent = String(days);
  els.cdHours.textContent = String(hours).padStart(2, '0');
  els.cdMinutes.textContent = String(minutes).padStart(2, '0');
  els.cdSeconds.textContent = String(seconds).padStart(2, '0');
}

function getModalElement(name) {
  if (name === 'compose') return els.composeModal;
  if (name === 'host') return els.hostModal;
  if (name === 'letter') return els.letterModal;
  if (name === 'analytics') return els.analyticsModal;
  return null;
}

function hideHoverTooltip() {
  els.canvasContainer.style.cursor = '';
  if (els.hoverTooltip.hidden) return;
  els.hoverTooltip.classList.remove('is-visible');
  if (state.tooltipHideTimer) {
    window.clearTimeout(state.tooltipHideTimer);
  }
  state.tooltipHideTimer = window.setTimeout(() => {
    if (!els.hoverTooltip.classList.contains('is-visible')) {
      els.hoverTooltip.hidden = true;
    }
    state.tooltipHideTimer = null;
  }, 150);
}

function hideModalImmediately(name) {
  const modal = getModalElement(name);
  if (!modal) return;
  const existingTimer = state.modalHideTimers.get(name);
  if (existingTimer) {
    window.clearTimeout(existingTimer);
    state.modalHideTimers.delete(name);
  }
  modal.classList.remove('is-open');
  modal.hidden = true;
}

function openModal(name, focusTarget) {
  if (state.activeModal && state.activeModal !== name) {
    hideModalImmediately(state.activeModal);
  }
  if (!state.activeModal) {
    state.lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  hideHoverTooltip();
  state.activeModal = name;
  const modal = getModalElement(name);
  if (!modal) return;

  const existingTimer = state.modalHideTimers.get(name);
  if (existingTimer) {
    window.clearTimeout(existingTimer);
    state.modalHideTimers.delete(name);
  }

  modal.hidden = false;
  // Trigger smooth CSS entrance on next frame
  window.requestAnimationFrame(() => {
    if (state.activeModal !== name) return;
    modal.classList.add('is-open');
    const target = focusTarget || modal.querySelector('.modal-sheet');
    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  });
}

function closeActiveModal({ restoreFocus = true } = {}) {
  if (!state.activeModal) return;
  const closingName = state.activeModal;
  const modal = getModalElement(closingName);
  state.activeModal = null;

  if (modal) {
    modal.classList.remove('is-open');
    const timer = window.setTimeout(() => {
      if (state.activeModal !== closingName) {
        modal.hidden = true;
      }
      state.modalHideTimers.delete(closingName);
    }, MODAL_CLOSE_MS);
    state.modalHideTimers.set(closingName, timer);
  }

  if (restoreFocus && state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
    state.lastFocusedEl.focus();
  }
  state.lastFocusedEl = null;
}

function syncComposeAccent() {
  const checkedColor = els.composeForm.querySelector('input[name="color"]:checked');
  const accent = checkedColor ? checkedColor.value : '#f5c451';
  els.markerGrid.style.setProperty('--selected-accent', accent);
}

function openComposeModal() {
  setFormError(els.composeError, '');
  syncComposeAccent();
  els.messageCounter.textContent = `${els.messageText.value.length} / 2000`;
  openModal('compose', els.authorName);
}

function openHostModal() {
  setFormError(els.hostError, '');
  els.hostPinInput.value = '';
  openModal('host', els.hostPinInput);
}

function formatVisitTime(isoString) {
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

function highlightLocationChip(pointId, label) {
  if (!els.analyticsLocations) return;
  const targetLabel = String(label || '').toLowerCase();
  els.analyticsLocations.querySelectorAll('.analytics-chip').forEach((chip) => {
    const matchId = pointId && chip.dataset.pointId === String(pointId);
    const matchLabel = !pointId && targetLabel && chip.dataset.pointLabel === targetLabel;
    chip.classList.toggle('is-active', Boolean(matchId || matchLabel));
  });
}

function getAnalyticsMap() {
  if (!analyticsMap && els.analyticsMap) {
    analyticsMap = new AnalyticsMap(els.analyticsMap, {
      onMarkerSelect: (point) => {
        highlightLocationChip(point.id, point.label);
      },
    });
  }
  return analyticsMap;
}

function scheduleMapInvalidate({ fit = false } = {}) {
  const map = getAnalyticsMap();
  if (!map) return;
  window.requestAnimationFrame(() => {
    map.refreshSize({ fit });
  });
  window.setTimeout(() => {
    map.refreshSize({ fit });
  }, 260);
}

function hasValidCoords(obj) {
  if (!obj) return false;
  const lat = Number(obj.lat);
  const lng = Number(obj.lng);
  return (
    obj.lat !== null &&
    obj.lat !== undefined &&
    obj.lng !== null &&
    obj.lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

async function renderAnalytics(data) {
  els.statTotalVisits.textContent = String(data.totalVisits ?? 0);
  els.statUniqueVisitors.textContent = String(data.uniqueVisitors ?? 0);
  els.statTotalMessages.textContent = String(data.totalMessages ?? 0);

  const mobile = data.byDevice?.mobile ?? 0;
  const desktop = data.byDevice?.desktop ?? 0;
  els.analyticsDevices.textContent = `${mobile} mobile · ${desktop} desktop`;

  const mapPoints = Array.isArray(data.mapPoints) ? data.mapPoints : [];
  const mapPointByLabel = new Map(
    mapPoints
      .filter((p) => p && p.label)
      .map((p) => [String(p.label).toLowerCase(), p])
  );
  const rawLocations =
    Array.isArray(data.byLocation) && data.byLocation.length > 0
      ? data.byLocation.map((loc) => {
          const matched = loc?.label
            ? mapPointByLabel.get(String(loc.label).toLowerCase())
            : null;
          return matched ? { ...matched, ...loc, id: matched.id, lat: matched.lat, lng: matched.lng } : loc;
        })
      : mapPoints;
  const locations = rawLocations;

  els.analyticsLocations.replaceChildren();
  if (locations.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'analytics-empty';
    empty.textContent = 'No visits recorded yet.';
    els.analyticsLocations.appendChild(empty);
  } else {
    for (const loc of locations) {
      const clickable = hasValidCoords(loc);
      const chip = document.createElement(clickable ? 'button' : 'div');
      if (clickable) {
        chip.type = 'button';
      }
      chip.className = clickable ? 'analytics-chip analytics-chip--clickable' : 'analytics-chip';
      chip.setAttribute('role', 'listitem');
      if (loc.id) chip.dataset.pointId = String(loc.id);
      if (loc.label) chip.dataset.pointLabel = String(loc.label).toLowerCase();

      const dot = document.createElement('span');
      dot.className = clickable ? 'analytics-chip-dot' : 'analytics-chip-dot analytics-chip-dot--muted';
      dot.setAttribute('aria-hidden', 'true');

      const nameSpan = document.createElement('span');
      nameSpan.textContent = loc.label || 'Unknown';

      const countSpan = document.createElement('span');
      countSpan.className = 'analytics-chip-count';
      countSpan.textContent = String(loc.count ?? 0);

      chip.append(dot, nameSpan, countSpan);

      if (clickable) {
        chip.addEventListener('click', () => {
          highlightLocationChip(loc.id, loc.label);
          getAnalyticsMap()?.focusLocation({
            id: loc.id,
            label: loc.label,
            lat: loc.lat,
            lng: loc.lng,
          });
        });
      }

      els.analyticsLocations.appendChild(chip);
    }
  }

  els.analyticsRecent.replaceChildren();
  const recent = Array.isArray(data.recentVisits) ? data.recentVisits : [];
  if (els.analyticsRecentCount) {
    els.analyticsRecentCount.textContent = recent.length > 0 ? `(${recent.length})` : '';
  }

  if (recent.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'analytics-empty';
    empty.textContent = 'Recent visits will appear here as friends open your link.';
    els.analyticsRecent.appendChild(empty);
  } else {
    for (const item of recent) {
      const li = document.createElement('li');
      const clickable = hasValidCoords(item);
      const row = document.createElement(clickable ? 'button' : 'div');
      if (clickable) row.type = 'button';
      row.className = clickable
        ? 'analytics-recent-row analytics-recent-row--clickable'
        : 'analytics-recent-row';

      const locSpan = document.createElement('span');
      locSpan.className = 'analytics-recent-loc';
      if (clickable) {
        const dot = document.createElement('span');
        dot.className = 'analytics-chip-dot';
        dot.setAttribute('aria-hidden', 'true');
        locSpan.appendChild(dot);
      }
      const locText = document.createElement('span');
      locText.textContent = item.label || 'Unknown';
      locSpan.appendChild(locText);

      const meta = document.createElement('span');
      meta.className = 'analytics-recent-meta';
      const dev = document.createElement('span');
      dev.className = 'analytics-device-tag';
      dev.textContent = item.device || 'Desktop';
      const time = document.createElement('span');
      time.textContent = formatVisitTime(item.visitedAt);
      meta.append(dev, time);

      row.append(locSpan, meta);

      if (clickable) {
        row.addEventListener('click', () => {
          highlightLocationChip('', item.label);
          getAnalyticsMap()?.focusLocation({
            label: item.label,
            lat: item.lat,
            lng: item.lng,
          });
        });
      }

      li.appendChild(row);
      els.analyticsRecent.appendChild(li);
    }
  }

  if (els.analyticsAccuracyNote) {
    els.analyticsAccuracyNote.textContent =
      data.accuracyNote ||
      'Locations are estimated from network IP geolocation (city-level approximate).';
  }

  els.analyticsContent.hidden = false;

  const map = getAnalyticsMap();
  if (map) {
    await map.mount();
    const mappedCount = map.setPoints(mapPoints);
    if (els.analyticsMapEmpty) {
      els.analyticsMapEmpty.hidden = mappedCount > 0;
    }
    if (els.analyticsFitBtn) {
      els.analyticsFitBtn.hidden = mappedCount === 0;
    }
    scheduleMapInvalidate({ fit: true });
  }
}

async function loadAnalytics() {
  if (!state.hostToken) {
    openHostModal();
    return;
  }

  setFormError(els.analyticsError, '');
  els.analyticsLoading.hidden = false;
  els.analyticsContent.hidden = true;

  try {
    const response = await fetch('/api/host/analytics', {
      headers: { 'x-host-token': state.hostToken },
    });

    if (response.status === 401) {
      state.hostToken = '';
      state.previewMidnight = false;
      saveStoredHostToken('');
      updateHostControls();
      syncCelebrationState();
      closeActiveModal({ restoreFocus: false });
      showToast('Host session expired. Enter your PIN again.');
      return;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      els.analyticsLoading.hidden = true;
      setFormError(els.analyticsError, data.error || 'Could not load analytics.');
      return;
    }

    els.analyticsLoading.hidden = true;
    await renderAnalytics(data);
  } catch {
    els.analyticsLoading.hidden = true;
    setFormError(els.analyticsError, 'Could not reach the server. Try again.');
  }
}

function openAnalyticsModal() {
  if (!state.hostToken) {
    openHostModal();
    return;
  }
  const sheet = els.analyticsModal.querySelector('.modal-sheet');
  openModal('analytics', sheet);
  scheduleMapInvalidate({ fit: false });
  loadAnalytics();
}

function renderLetterHeader(msg) {
  const markerLabel = MARKER_LABELS[msg.markerType] || 'Keepsake';
  const dateStr = formatDate(msg.createdAt);
  const color = msg.color || '#f5c451';

  els.letterEmblem.style.setProperty('--emblem-color', color);
  els.letterEmblem.innerHTML = getMarkerIconSvg(msg.markerType);
  els.letterAuthor.textContent = msg.authorName;
  els.letterMeta.textContent = dateStr ? `${markerLabel}, left ${dateStr}` : markerLabel;
}

function showSealedLetterView(msg) {
  els.letterLoading.hidden = true;
  els.letterOpenView.hidden = true;
  setFormError(els.letterError, '');

  els.waxSeal.style.setProperty('--seal-color', msg.color || '#f5c451');
  els.letterSealedView.hidden = false;

  if (!state.hostToken) {
    if (state.isUnlocked) {
      els.letterSealedHeading.textContent = 'Private keepsake';
      els.letterSealedCopy.textContent = 'This keepsake holds a private New Year letter for the host.';
    } else {
      els.letterSealedHeading.textContent = 'Sealed until midnight';
      els.letterSealedCopy.textContent = 'This keepsake holds a private message that opens on January 1, 2027.';
    }
    els.letterSealedAction.hidden = true;
    els.letterSealedAction.onclick = null;
  } else {
    els.letterSealedHeading.textContent = 'Sealed until midnight';
    els.letterSealedCopy.textContent = 'Letters remain sealed until January 1, 2027. You can turn on midnight preview to peek early.';
    els.letterSealedAction.textContent = 'Turn on Preview midnight';
    els.letterSealedAction.hidden = false;
    els.letterSealedAction.onclick = () => {
      state.previewMidnight = true;
      updateHostControls();
      syncCelebrationState();
      showToast('Midnight preview on');
      openLetterModal(msg);
    };
  }
}

async function openLetterModal(msg) {
  if (!msg || !msg.id) return;
  state.selectedMessage = msg;
  renderLetterHeader(msg);
  setFormError(els.letterError, '');
  els.letterOpenView.hidden = true;
  els.letterSealedView.hidden = true;

  const sheet = els.letterModal.querySelector('.modal-sheet');
  openModal('letter', sheet);

  if (!canReadLetterNow()) {
    showSealedLetterView(msg);
    return;
  }

  els.letterLoading.hidden = false;
  const previewQuery = !state.isUnlocked && state.previewMidnight ? '?preview=1' : '';

  try {
    const response = await fetch(`/api/host/messages/${encodeURIComponent(msg.id)}${previewQuery}`, {
      headers: {
        'x-host-token': state.hostToken,
      },
    });

    if (state.selectedMessage?.id !== msg.id || state.activeModal !== 'letter') {
      return;
    }

    if (response.status === 401) {
      state.hostToken = '';
      state.previewMidnight = false;
      saveStoredHostToken('');
      updateHostControls();
      syncCelebrationState();
      showSealedLetterView(msg);
      showToast('Host session expired. Enter your PIN again.');
      return;
    }

    if (response.status === 403) {
      showSealedLetterView(msg);
      return;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      els.letterLoading.hidden = true;
      setFormError(els.letterError, data.error || 'Could not load this letter.');
      return;
    }

    const entry = data && typeof data.message === 'object' && data.message !== null ? data.message : data;
    els.letterLoading.hidden = true;
    els.letterPreviewNote.hidden = state.isUnlocked;
    els.letterBody.textContent = typeof entry.message === 'string' ? entry.message : '';
    els.letterSignature.textContent = `— ${entry.authorName || msg.authorName || 'A friend'}`;
    els.letterOpenView.hidden = false;
  } catch {
    if (state.selectedMessage?.id !== msg.id || state.activeModal !== 'letter') {
      return;
    }
    els.letterLoading.hidden = true;
    setFormError(els.letterError, 'Could not reach the server. Try again.');
  }
}

async function handleComposeSubmit(event) {
  event.preventDefault();
  setFormError(els.composeError, '');

  const authorName = els.authorName.value.trim();
  const message = els.messageText.value.trim();
  const markerInput = els.composeForm.querySelector('input[name="markerType"]:checked');
  const colorInput = els.composeForm.querySelector('input[name="color"]:checked');
  const markerType = markerInput ? markerInput.value : 'companion';
  const color = colorInput ? colorInput.value : '#f5c451';

  if (!authorName) {
    setFormError(els.composeError, 'Enter your name before placing a keepsake.');
    els.authorName.focus();
    return;
  }
  if (authorName.length > 40) {
    setFormError(els.composeError, 'Name must be 40 characters or fewer.');
    els.authorName.focus();
    return;
  }
  if (!message) {
    setFormError(els.composeError, 'Write a message for the new year.');
    els.messageText.focus();
    return;
  }
  if (message.length > 2000) {
    setFormError(els.composeError, 'Message must be 2000 characters or fewer.');
    els.messageText.focus();
    return;
  }

  els.composeSubmit.disabled = true;
  els.composeSubmit.textContent = 'Placing...';

  try {
    const response = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authorName, markerType, color, message }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.message) {
      setFormError(els.composeError, data.error || 'Could not save your letter. Try again.');
      return;
    }

    const saved = data.message;
    if (!state.messages.some((m) => m.id === saved.id)) {
      state.messages.push(saved);
    }

    updateCompanionCount();
    if (scene && typeof scene.syncMessages === 'function') {
      scene.syncMessages(state.messages, saved.id);
    }

    els.authorName.value = '';
    els.messageText.value = '';
    els.messageCounter.textContent = '0 / 2000';
    closeActiveModal({ restoreFocus: false });
    showToast('Placed on the hill');
  } catch {
    setFormError(els.composeError, 'Could not reach the server. Check your connection and try again.');
  } finally {
    els.composeSubmit.disabled = false;
    els.composeSubmit.textContent = 'Place on the hill';
  }
}

async function handleHostSubmit(event) {
  event.preventDefault();
  setFormError(els.hostError, '');

  const pin = els.hostPinInput.value.trim();
  if (!pin) {
    setFormError(els.hostError, 'Enter the host PIN.');
    els.hostPinInput.focus();
    return;
  }

  els.hostSubmit.disabled = true;
  els.hostSubmit.textContent = 'Unlocking...';

  try {
    const response = await fetch('/api/host/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.token) {
      setFormError(els.hostError, data.error || 'Incorrect host PIN.');
      els.hostPinInput.focus();
      els.hostPinInput.select();
      return;
    }

    state.hostToken = data.token;
    saveStoredHostToken(data.token);
    try {
      window.localStorage.setItem(STORAGE_HOST_DEVICE_KEY, '1');
    } catch {
      // Ignore storage restrictions.
    }
    updateHostControls();
    syncCelebrationState();

    const pending = state.pendingMessageAfterHostLogin;
    state.pendingMessageAfterHostLogin = null;

    closeActiveModal({ restoreFocus: false });
    showToast('Host mode unlocked');

    if (pending) {
      openLetterModal(pending);
    }
  } catch {
    setFormError(els.hostError, 'Could not verify host PIN. Try again.');
  } finally {
    els.hostSubmit.disabled = false;
    els.hostSubmit.textContent = 'Unlock host mode';
  }
}

async function handleHostLogout() {
  const token = state.hostToken;
  state.hostToken = '';
  state.previewMidnight = false;
  state.pendingMessageAfterHostLogin = null;
  saveStoredHostToken('');
  updateHostControls();
  syncCelebrationState();
  showToast('Host mode locked');

  if (state.activeModal === 'letter' && state.selectedMessage) {
    showSealedLetterView(state.selectedMessage);
  } else if (state.activeModal === 'analytics') {
    closeActiveModal({ restoreFocus: false });
  }

  if (token) {
    fetch('/api/host/logout', {
      method: 'POST',
      headers: { 'x-host-token': token },
    }).catch(() => {});
  }
}

function handlePreviewToggle() {
  if (!state.hostToken) {
    openHostModal();
    return;
  }
  state.previewMidnight = !state.previewMidnight;
  updateHostControls();
  syncCelebrationState();
  showToast(state.previewMidnight ? 'Midnight preview on' : 'Midnight preview off');
}

function extractHoverPayload(arg1, arg2, arg3) {
  if (!arg1) return null;
  const message = arg1.message || arg1.msg || (arg1.id ? arg1 : null);
  if (!message) return null;

  let x = state.lastPointer.x;
  let y = state.lastPointer.y;

  if (typeof arg2 === 'number' && typeof arg3 === 'number') {
    x = arg2;
    y = arg3;
  } else if (arg2 && typeof arg2.x === 'number' && typeof arg2.y === 'number') {
    x = arg2.x;
    y = arg2.y;
  } else if (typeof arg1.x === 'number' && typeof arg1.y === 'number') {
    x = arg1.x;
    y = arg1.y;
  } else if (typeof arg1.clientX === 'number' && typeof arg1.clientY === 'number') {
    x = arg1.clientX;
    y = arg1.clientY;
  }

  return { message, x, y };
}

function handleSceneHover(arg1, arg2, arg3) {
  if (state.activeModal) {
    hideHoverTooltip();
    return;
  }

  const payload = extractHoverPayload(arg1, arg2, arg3);
  if (!payload) {
    hideHoverTooltip();
    return;
  }

  const { message, x, y } = payload;
  const markerLabel = MARKER_LABELS[message.markerType] || 'Keepsake';
  const actionHint = canReadLetterNow() ? 'click to open' : 'sealed until 2027';
  const accent = message.color || '#f5c451';

  if (state.tooltipHideTimer) {
    window.clearTimeout(state.tooltipHideTimer);
    state.tooltipHideTimer = null;
  }

  els.hoverTooltip.style.setProperty('--tooltip-accent', accent);
  els.tooltipBadge.innerHTML = getMarkerIconSvg(message.markerType);
  els.tooltipAuthor.textContent = message.authorName || 'Friend';
  els.tooltipMeta.textContent = `${markerLabel}, ${actionHint}`;

  els.hoverTooltip.hidden = false;
  els.canvasContainer.style.cursor = 'pointer';

  const pad = 16;
  const rect = els.hoverTooltip.getBoundingClientRect();
  let left = x + 16;
  let top = y - rect.height - 14;

  if (left + rect.width + pad > window.innerWidth) {
    left = Math.max(pad, x - rect.width - 16);
  }
  if (top < pad) {
    top = Math.min(window.innerHeight - rect.height - pad, y + 18);
  }

  els.hoverTooltip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  els.hoverTooltip.classList.add('is-visible');
}

function handleSceneSelect(arg) {
  if (!arg) return;
  let msg = null;
  if (typeof arg === 'string') {
    msg = state.messages.find((item) => item.id === arg) || null;
  } else {
    const candidate = arg.message || arg.msg || arg;
    if (candidate && candidate.id) {
      msg = state.messages.find((item) => item.id === candidate.id) || candidate;
    }
  }
  if (msg) {
    openLetterModal(msg);
  }
}

function handleSceneStatus(status) {
  if (!els.sceneStatus) return;
  if (!status || status === 'ready' || status.ready === true) {
    els.sceneStatus.hidden = true;
    return;
  }
  const text = typeof status === 'string' ? status : status.error || status.message || '';
  if (text) {
    els.sceneStatus.textContent = text;
    els.sceneStatus.hidden = false;
  } else {
    els.sceneStatus.hidden = true;
  }
}

async function fetchInitialData() {
  try {
    const [configRes, messagesRes] = await Promise.all([
      fetch('/api/config'),
      fetch('/api/messages'),
    ]);

    if (configRes.ok) {
      const cfg = await configRes.json();
      if (typeof cfg.unlockTimestamp === 'number' && !Number.isNaN(cfg.unlockTimestamp)) {
        state.unlockTimestamp = cfg.unlockTimestamp;
      }
      if (typeof cfg.serverNow === 'number' && !Number.isNaN(cfg.serverNow)) {
        state.serverOffsetMs = cfg.serverNow - Date.now();
      }
      state.isUnlocked = Boolean(cfg.isUnlocked) || getSyncedNow() >= state.unlockTimestamp;
    }

    if (messagesRes.ok) {
      const payload = await messagesRes.json();
      state.messages = Array.isArray(payload.messages) ? payload.messages : [];
      if (typeof payload.unlockTimestamp === 'number' && !Number.isNaN(payload.unlockTimestamp)) {
        state.unlockTimestamp = payload.unlockTimestamp;
      }
      if (payload.isUnlocked) {
        state.isUnlocked = true;
      }
    }
  } catch {
    showToast('Could not load saved keepsakes from the server.');
  }

  updateCompanionCount();
  updateHostControls();
  tickCountdown();
  syncCelebrationState();

  if (scene && typeof scene.syncMessages === 'function') {
    scene.syncMessages(state.messages, null);
  }
}

function getOrCreateVisitorId() {
  try {
    let id = window.localStorage.getItem(STORAGE_VISITOR_ID_KEY);
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(STORAGE_VISITOR_ID_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

function trackVisitOnce() {
  const params = new URLSearchParams(window.location.search);
  if (visitTrackedThisLoad || params.get('host') === '1' || Boolean(state.hostToken)) {
    return;
  }
  try {
    // Never count the host's own phone/computer once unlocked as host
    if (window.localStorage.getItem(STORAGE_HOST_DEVICE_KEY) === '1') {
      return;
    }
    const lastLoggedRaw = window.localStorage.getItem(STORAGE_VISIT_LOGGED_KEY);
    const lastLoggedMs = lastLoggedRaw ? Number(lastLoggedRaw) : 0;
    if (Number.isFinite(lastLoggedMs) && lastLoggedMs > 0 && Date.now() - lastLoggedMs < VISIT_CLIENT_COOLDOWN_MS) {
      return;
    }
    window.localStorage.setItem(STORAGE_VISIT_LOGGED_KEY, String(Date.now()));
  } catch {
    // Fall back to server-side 24h IP+UA dedup if localStorage is unavailable.
  }
  visitTrackedThisLoad = true;

  const visitorId = getOrCreateVisitorId();
  fetch('/api/visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId }),
    keepalive: true,
  }).catch(() => {});
}

async function handleClearAnalytics() {
  if (!state.hostToken) {
    openHostModal();
    return;
  }
  if (!window.confirm('Reset all recorded visit analytics? (Friend messages will NOT be deleted.)')) {
    return;
  }
  if (els.analyticsClearBtn) {
    els.analyticsClearBtn.disabled = true;
    els.analyticsClearBtn.textContent = 'Clearing...';
  }
  try {
    const response = await fetch('/api/host/analytics', {
      method: 'DELETE',
      headers: { 'x-host-token': state.hostToken },
    });
    if (response.ok) {
      showToast('Visit analytics cleared');
      await loadAnalytics();
    } else {
      showToast('Could not clear analytics');
    }
  } catch {
    showToast('Could not reach the server');
  } finally {
    if (els.analyticsClearBtn) {
      els.analyticsClearBtn.disabled = false;
      els.analyticsClearBtn.textContent = 'Clear';
    }
  }
}

function bindSecretHostTrigger(el) {
  if (!el) return;
  let tapCount = 0;
  let tapTimer = null;

  el.addEventListener('click', () => {
    if (state.hostToken) return;
    tapCount += 1;
    if (tapTimer) window.clearTimeout(tapTimer);
    if (tapCount >= SECRET_TAP_COUNT) {
      tapCount = 0;
      tapTimer = null;
      state.pendingMessageAfterHostLogin = null;
      openHostModal();
      return;
    }
    tapTimer = window.setTimeout(() => {
      tapCount = 0;
      tapTimer = null;
    }, SECRET_TAP_WINDOW_MS);
  });
}

function bindEvents() {
  els.canvasContainer.addEventListener('pointermove', (event) => {
    state.lastPointer.x = event.clientX;
    state.lastPointer.y = event.clientY;
  });

  els.composeBtn.addEventListener('click', openComposeModal);
  els.analyticsBtn.addEventListener('click', openAnalyticsModal);
  if (els.analyticsClearBtn) {
    els.analyticsClearBtn.addEventListener('click', handleClearAnalytics);
  }
  els.analyticsRefreshBtn.addEventListener('click', loadAnalytics);
  if (els.analyticsFitBtn) {
    els.analyticsFitBtn.addEventListener('click', () => {
      highlightLocationChip('', '');
      getAnalyticsMap()?.fitAll({ animate: true });
    });
  }
  els.hostLogoutBtn.addEventListener('click', handleHostLogout);
  els.previewToggle.addEventListener('click', handlePreviewToggle);

  bindSecretHostTrigger(els.siteTitle);
  bindSecretHostTrigger(els.countdownCaption);

  els.composeForm.addEventListener('submit', handleComposeSubmit);
  els.hostForm.addEventListener('submit', handleHostSubmit);

  els.swatchRow.addEventListener('change', syncComposeAccent);
  els.messageText.addEventListener('input', () => {
    els.messageCounter.textContent = `${els.messageText.value.length} / 2000`;
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pendingMessageAfterHostLogin = null;
      closeActiveModal();
    });
  });

  [els.composeModal, els.hostModal, els.letterModal, els.analyticsModal].forEach((overlay) => {
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        state.pendingMessageAfterHostLogin = null;
        closeActiveModal();
      }
    });
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.activeModal) {
      event.preventDefault();
      state.pendingMessageAfterHostLogin = null;
      closeActiveModal();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'h') {
      event.preventDefault();
      if (!state.hostToken) {
        state.pendingMessageAfterHostLogin = null;
        openHostModal();
      }
    }
  });
}

function checkHostQueryParam() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('host') === '1') {
    params.delete('host');
    const qs = params.toString();
    const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
    if (!state.hostToken) {
      openHostModal();
    }
  }
}

function init() {
  bindEvents();
  syncComposeAccent();
  updateHostControls();
  tickCountdown();
  trackVisitOnce();
  checkHostQueryParam();

  try {
    scene = new HillScene(els.canvasContainer, {
      onHover: handleSceneHover,
      onSelect: handleSceneSelect,
      onStatus: handleSceneStatus,
    });
  } catch (err) {
    console.error('Failed to initialize 3D scene:', err);
    handleSceneStatus('Could not start the 3D scene in this browser.');
  }

  state.countdownTimer = window.setInterval(tickCountdown, 1000);
  fetchInitialData();
}

init();
