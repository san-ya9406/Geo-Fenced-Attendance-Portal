// CampusFlow API layer.
//
// Two modes (picked automatically):
//  - "server": real shared backend. Login happens on the server, every device sees the same data.
//  - "local" : no backend (VITE_USE_BACKEND=false, or localhost backend not running). Data stays in this browser only.
const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};
const API_URL = String(ENV.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const ENABLED = String(ENV.VITE_USE_BACKEND ?? 'true') !== 'false';
// Demo mode pre-fills the demo logins. Set VITE_DEMO_MODE=false for real use.
export const DEMO_MODE = String(ENV.VITE_DEMO_MODE ?? 'true') !== 'false';

const TOKEN_KEY = 'campusflow_api_token_v2';
const POLL_MS = 6000;
const TABLES = [
  'users', 'departments', 'courses', 'semesters', 'sections', 'subjects', 'classrooms', 'enrollments',
  'professorAssignments', 'attendanceSessions', 'attendanceRecords', 'notifications', 'auditLogs', 'databaseBackups'
];

const isLocalUrl = /^https?:\/\/(localhost|127\.|\[::1\]|192\.168\.|10\.)/i.test(API_URL);

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- mode ----------
let mode = ENABLED && !isLocalUrl ? 'server' : 'local';
let initPromise = null;

export function isServerMode() {
  return mode === 'server';
}

// Call once before using the app. Local dev: if the backend is not running we fall back to browser-only mode.
export function initBackend() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (!ENABLED) {
      mode = 'local';
    } else if (isLocalUrl) {
      try {
        await rawRequest('/api/health', { method: 'GET', auth: false, timeoutMs: 2500 });
        mode = 'server';
      } catch {
        mode = 'local';
      }
    } else {
      mode = 'server';
      // wake a sleeping free-tier server early (fire and forget)
      rawRequest('/api/health', { method: 'GET', auth: false, timeoutMs: 70000 }).catch(() => {});
    }
    return mode;
  })();
  return initPromise;
}

// ---------- token ----------
let memoryToken = '';
export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || memoryToken;
  } catch {
    return memoryToken;
  }
}
export function setToken(token) {
  memoryToken = token || '';
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage blocked: token only lives in memory
  }
}

// ---------- http ----------
async function rawRequest(path, { method = 'GET', body, auth = true, timeoutMs = 20000 } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = auth ? getToken() : '';
    if (token) headers.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(API_URL + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl ? ctrl.signal : undefined
      });
    } catch {
      throw new ApiError(0, 'Cannot reach the server. Check your internet connection and try again.');
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok) throw new ApiError(res.status, (data && data.error) || `Server error (${res.status})`);
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------- auth ----------
export async function apiLogin(email, password, role) {
  const data = await rawRequest('/api/auth/login', { method: 'POST', body: { email, password, role }, auth: false, timeoutMs: 70000 });
  adopt(data);
  return data;
}

export async function apiRegister(payload) {
  const data = await rawRequest('/api/auth/register', { method: 'POST', body: payload, auth: false, timeoutMs: 70000 });
  if (data.token) adopt(data);
  return data;
}

export function apiResetPassword(email, codeId, newPassword) {
  return rawRequest('/api/auth/reset-password', { method: 'POST', body: { email, codeId, newPassword }, auth: false, timeoutMs: 70000 });
}

// Load the snapshot for the saved session (null when not signed in or the session expired).
export async function apiLoadSession() {
  if (!getToken()) return null;
  try {
    const data = await rawRequest('/api/db', { timeoutMs: 70000 });
    adopt({ ...data, token: getToken() });
    return data;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) setToken('');
    return null;
  }
}

// Sends any unsaved change first (up to ~8 s), then forgets the session.
export async function apiSignOut() {
  stopPolling();
  const gen = sessionGen;
  const deadline = Date.now() + 8000;
  while ((sending || pendingOps.length > 0) && Date.now() < deadline) {
    if (!sending) flushOps();
    await new Promise((r) => setTimeout(r, 150));
  }
  if (sessionGen !== gen) return; // someone signed in again meanwhile: keep the new session
  setToken('');
  baseSnapshot = null;
  pendingOps = [];
  serverVersion = -1;
}

// ---------- sync engine ----------
let baseSnapshot = null; // what the server is known to have (plus our own queued changes)
let serverVersion = -1;
let localChangeCounter = 0;
let sessionGen = 0;
let pendingOps = [];
let sending = false;
let retryTimer = null;
let pollTimer = null;
let listeners = { snapshot: null, rejected: null, expired: null };

function adopt(data) {
  if (data && data.token) {
    sessionGen += 1;
    setToken(data.token);
  }
  if (data && data.snapshot) {
    baseSnapshot = data.snapshot;
    serverVersion = typeof data.version === 'number' ? data.version : serverVersion;
  }
}

export function setSyncListeners(next) {
  listeners = { ...listeners, ...next };
}

function diffOps(prev, next) {
  const ops = [];
  for (const table of TABLES) {
    const before = (prev && Array.isArray(prev[table]) ? prev[table] : []);
    const after = (next && Array.isArray(next[table]) ? next[table] : []);
    const beforeById = new Map(before.map((r) => [r.id, r]));
    const seen = new Set();
    for (const rec of after) {
      if (!rec || rec.id == null) continue;
      seen.add(rec.id);
      const old = beforeById.get(rec.id);
      if (old === rec) continue; // same object: unchanged (fast path)
      if (old && JSON.stringify(old) === JSON.stringify(rec)) continue;
      ops.push({ table, type: 'put', record: rec });
    }
    for (const rec of before) {
      if (rec && rec.id != null && !seen.has(rec.id)) ops.push({ table, type: 'delete', id: rec.id });
    }
  }
  return ops;
}

// Called with the full next snapshot after every local change.
export function syncCommit(nextSnapshot) {
  if (!isServerMode() || !getToken()) return;
  const ops = diffOps(baseSnapshot, nextSnapshot);
  baseSnapshot = nextSnapshot;
  if (ops.length === 0) return;
  localChangeCounter += 1;
  pendingOps.push(...ops);
  flushOps();
}

async function flushOps() {
  if (sending || pendingOps.length === 0) return;
  sending = true;
  const batch = pendingOps.splice(0, 200);
  try {
    const res = await rawRequest('/api/ops', { method: 'POST', body: { ops: batch }, timeoutMs: 60000 });
    if (res.rejected && res.rejected.length > 0 && listeners.rejected) listeners.rejected(res.rejected);
    serverVersion = -1; // force a fresh read so we show exactly what the server stored
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      pendingOps = [];
      setToken('');
      if (listeners.expired) listeners.expired();
    } else if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) {
      if (listeners.rejected) listeners.rejected([{ error: e.message }]); // the server refuses this batch: do not retry forever
    } else {
      pendingOps.unshift(...batch); // network problem: keep the changes and retry
      clearTimeout(retryTimer);
      retryTimer = setTimeout(flushOps, 4000);
    }
  } finally {
    sending = false;
  }
  if (pendingOps.length > 0) flushOps();
  else pollOnce();
}

async function pollOnce() {
  if (!getToken() || sending || pendingOps.length > 0) return;
  const startedAt = localChangeCounter;
  try {
    const data = await rawRequest(`/api/db?since=${serverVersion}`, { timeoutMs: 30000 });
    // ignore the answer if the person changed something while we were waiting
    if (startedAt !== localChangeCounter || sending || pendingOps.length > 0) return;
    serverVersion = data.version;
    if (data.unchanged || !data.snapshot) return;
    baseSnapshot = data.snapshot;
    if (listeners.snapshot) listeners.snapshot(data.snapshot);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      setToken('');
      stopPolling();
      if (listeners.expired) listeners.expired();
    }
    // other errors: try again at the next tick
  }
}

export function refreshNow() {
  return pollOnce();
}

export function startPolling() {
  stopPolling();
  if (!isServerMode()) return;
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    pollOnce();
  }, POLL_MS);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
}

function onVisible() {
  if (typeof document !== 'undefined' && !document.hidden) pollOnce();
}

export function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  clearTimeout(retryTimer);
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
}
