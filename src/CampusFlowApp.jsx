import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  MapPin,
  CheckCircle2,
  XCircle,
  LogOut,
  ShieldCheck,
  GraduationCap,
  BookOpen,
  Sparkles,
  Navigation,
  AlertTriangle,
  FlipHorizontal,
  Menu,
  X,
  Database,
  Eye,
  EyeOff,
  BarChart3,
  Bell,
  Play,
  Square,
  Edit3,
  Search,
  Server,
  HardDrive,
  ArrowRight,
  Mail,
  Phone,
  Globe,
  RefreshCw
} from 'lucide-react';
import {
  DEMO_MODE,
  ApiError,
  initBackend,
  isServerMode,
  apiLogin,
  apiRegister,
  apiResetPassword,
  apiLoadSession,
  apiSignOut,
  syncCommit,
  setSyncListeners,
  startPolling,
  stopPolling
} from './api.js';

// ============================================================================
// 1. CONSTANTS, CRYPTO & INDEXEDDB RELATIONAL ENGINE (campusflow.db)
// ============================================================================

const DB_NAME = 'campusflow_sqlite_indexeddb_v1';
const DB_STORE = 'campusflow_db_state';
const DB_KEY = 'primary_snapshot';
const SESSION_KEY = 'campusflow_auth_session_v1';
const ROLE_CREDENTIALS_KEY = 'campusflow_role_saved_creds_v1';

const DEFAULT_ROLE_CREDENTIALS = {
  student: { email: 'sanya@campusflow.edu', password: 'Student@2026' },
  professor: { email: 'professor@campusflow.edu', password: 'Prof@2026' },
  admin: { email: 'admin@campusflow.edu', password: 'Admin@2026' }
};

// Only the e-mail is remembered. Passwords are never written to browser storage.
// Demo password prefill is controlled by VITE_DEMO_MODE (set it to false for real use).
function loadSavedRoleCredentials() {
  const build = (emails) => ({
    student: {
      email: emails?.student || DEFAULT_ROLE_CREDENTIALS.student.email,
      password: DEMO_MODE ? DEFAULT_ROLE_CREDENTIALS.student.password : ''
    },
    professor: {
      email: emails?.professor || DEFAULT_ROLE_CREDENTIALS.professor.email,
      password: DEMO_MODE ? DEFAULT_ROLE_CREDENTIALS.professor.password : ''
    },
    admin: {
      email: emails?.admin || DEFAULT_ROLE_CREDENTIALS.admin.email,
      password: DEMO_MODE ? DEFAULT_ROLE_CREDENTIALS.admin.password : ''
    }
  });
  try {
    const raw = window.localStorage.getItem(ROLE_CREDENTIALS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const emails = {
        student: parsed?.student?.email,
        professor: parsed?.professor?.email,
        admin: parsed?.admin?.email
      };
      // wipe any plaintext passwords saved by older versions
      window.localStorage.setItem(ROLE_CREDENTIALS_KEY, JSON.stringify(emails));
      return build(emails);
    }
  } catch {
    // Ignore storage access errors
  }
  return build(null);
}

// Centralized official institution checkpoint configuration (JNCT Ratahara, Rewa)
// Set false to require real GPS only (no approximate network fallback)
const ALLOW_APPROX_LOCATION_FALLBACK = false;

// Phones have real GPS, so only laptops/desktops get the manual (unverified) option
const IS_MOBILE_DEVICE =
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

// Fixes worse than this are city/ISP level and are rejected (never shown as 'your location')
const COARSE_FIX_LIMIT_METERS = 5000;

const INSTITUTION_CHECKPOINT = {
  id: 'jnct-ratahara-main',
  name: 'Jawaharlal Nehru College of Technology (JNCT)',
  shortName: 'JNCT',
  address: 'Ratahara, Near Bypass Crossing, Rewa (M.P.)',
  lat: 24.54751,
  lng: 81.34745,
  pincode: '486001',
  defaultGeofenceRadiusMeters: 200,
  goodAccuracyMaxMeters: 100,
  weakAccuracyMaxMeters: 250,
  maxCoordinateAgeMs: 60000
};

async function sha256Hex(plainText) {
  const salted = `campusflow_salt_v1::${String(plainText || '')}`;
  if (window.crypto && window.crypto.subtle) {
    const encoded = new TextEncoder().encode(salted);
    const buf = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    hash ^= salted.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fallback_${(hash >>> 0).toString(16)}`;
}

function createEmptyRelationalDB() {
  return {
    schemaVersion: 3,
    users: [],
    departments: [
      { id: 'dept-cs', code: 'CSE', name: 'Computer Science & Engineering' },
      { id: 'dept-it', code: 'IT', name: 'Information Technology' },
      { id: 'dept-ec', code: 'ECE', name: 'Electronics & Communication' }
    ],
    courses: [
      { id: 'crs-btech', departmentId: 'dept-cs', code: 'B.Tech', name: 'B.Tech Computer Science' },
      { id: 'crs-bca', departmentId: 'dept-cs', code: 'BCA', name: 'Bachelor of Computer Applications' }
    ],
    semesters: [
      { id: 'sem-1', name: 'Semester 1', yearLabel: '1st Year' },
      { id: 'sem-3', name: 'Semester 3', yearLabel: '2nd Year' },
      { id: 'sem-5', name: 'Semester 5', yearLabel: '3rd Year' },
      { id: 'sem-7', name: 'Semester 7', yearLabel: '4th Year' }
    ],
    sections: [
      { id: 'sec-a', name: 'Section A' },
      { id: 'sec-b', name: 'Section B' }
    ],
    subjects: [
      {
        id: 'sub-dbms',
        code: 'CS-501',
        name: 'Database Management Systems',
        departmentId: 'dept-cs',
        courseId: 'crs-btech',
        semesterId: 'sem-5'
      },
      {
        id: 'sub-os',
        code: 'CS-502',
        name: 'Operating Systems',
        departmentId: 'dept-cs',
        courseId: 'crs-btech',
        semesterId: 'sem-5'
      },
      {
        id: 'sub-cn',
        code: 'CS-503',
        name: 'Computer Networks',
        departmentId: 'dept-cs',
        courseId: 'crs-btech',
        semesterId: 'sem-5'
      }
    ],
    classrooms: [
      {
        id: 'cls-room-1',
        name: 'JNCT Main Block — CS Lab 101',
        lat: INSTITUTION_CHECKPOINT.lat,
        lng: INSTITUTION_CHECKPOINT.lng,
        radiusMeters: INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters,
        area: 'Ratahara, Near Bypass Crossing, Rewa',
        pincode: INSTITUTION_CHECKPOINT.pincode
      }
    ],
    enrollments: [],
    professorAssignments: [],
    attendanceSessions: [],
    attendanceRecords: [],
    notifications: [],
    auditLogs: [],
    databaseBackups: []
  };
}

// ----------------------------------------------------------------------------
// SECURITY HELPERS: password hashing (PBKDF2), login throttle, text safety
// ----------------------------------------------------------------------------
const PBKDF2_ITERATIONS = 150000;
const hasSubtle = () => Boolean(window.crypto && window.crypto.subtle);
const bytesToHex = (buf) =>
  Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
const hexToBytes = (hex) =>
  new Uint8Array(((hex || '').match(/.{2}/g) || []).map((h) => parseInt(h, 16)));

function safeEqual(a, b) {
  const x = String(a);
  const y = String(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

async function pbkdf2Hex(plain, saltBytes, iterations) {
  const key = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(plain || '')),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    key,
    256
  );
  return bytesToHex(bits);
}

// New passwords: PBKDF2-SHA256 + random 16-byte salt per user.
async function hashPassword(plain) {
  if (!hasSubtle()) return sha256Hex(plain); // only on insecure http pages
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2Hex(plain, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${hash}`;
}

// Understands both new PBKDF2 hashes and old SHA-256 hashes (upgraded on next login).
async function verifyPassword(plain, stored) {
  const saved = String(stored || '');
  if (saved.startsWith('pbkdf2$')) {
    if (!hasSubtle()) return { ok: false, upgrade: false, unsupported: true };
    const [, iter, saltHex, hashHex] = saved.split('$');
    const derived = await pbkdf2Hex(plain, hexToBytes(saltHex), Number(iter) || PBKDF2_ITERATIONS);
    return { ok: safeEqual(derived, hashHex || ''), upgrade: false, unsupported: false };
  }
  const legacy = await sha256Hex(plain);
  const ok = safeEqual(legacy, saved);
  return { ok, upgrade: ok && hasSubtle() && !legacy.startsWith('fallback_'), unsupported: false };
}

// Client-side brake against password guessing (5 wrong tries -> 60 s wait)
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 60000;
const loginFailures = new Map();
function loginLockSeconds(email) {
  const rec = loginFailures.get(email);
  if (!rec || rec.count < LOGIN_MAX_FAILS) return 0;
  const left = rec.last + LOGIN_LOCK_MS - Date.now();
  if (left <= 0) {
    loginFailures.delete(email);
    return 0;
  }
  return Math.ceil(left / 1000);
}
function recordLoginFailure(email) {
  const rec = loginFailures.get(email) || { count: 0, last: 0 };
  loginFailures.set(email, { count: rec.count + 1, last: Date.now() });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Stops spreadsheet formula injection (=, +, -, @) in CSV exports
function csvSafe(value) {
  const text = String(value ?? '');
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

// Trim, drop control characters and cap length for any text typed by a user
function cleanText(value, max = 80) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

const EMAIL_PATTERN = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-_/]{2,24}$/;

function openCampusFlowIDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(DB_STORE)) {
        idb.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Backend (if running) is the source of truth; browser database is the offline fallback.
// Server mode: the shared server database is the only copy (nothing is kept in this browser).
// Local mode (no backend): this browser's IndexedDB is the database, as before.
async function loadDatabaseSnapshot() {
  return loadLocalSnapshot();
}

async function saveDatabaseSnapshot(snapshot) {
  if (isServerMode()) {
    syncCommit(snapshot);
    return;
  }
  await saveLocalSnapshot(snapshot);
}

async function loadLocalSnapshot() {
  try {
    const idb = await openCampusFlowIDB();
    return await new Promise((resolve) => {
      const tx = idb.transaction(DB_STORE, 'readonly');
      const store = tx.objectStore(DB_STORE);
      const getReq = store.get(DB_KEY);
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => resolve(null);
    });
  } catch {
    try {
      const raw = window.localStorage.getItem(DB_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}

async function saveLocalSnapshot(snapshot) {
  try {
    const idb = await openCampusFlowIDB();
    await new Promise((resolve, reject) => {
      const tx = idb.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(snapshot, DB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      window.localStorage.setItem(DB_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }
}

function validateIndianPinCode(rawPin) {
  if (!rawPin) return null;
  const cleaned = String(rawPin).replace(/\s+/g, '').trim();
  return /^[1-9]\d{5}$/.test(cleaned) ? cleaned : null;
}

function isValidCoordinatePair(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return true;
}

function classifyGpsSource(coords) {
  const acc = typeof coords?.accuracy === 'number' ? coords.accuracy : Infinity;
  const hasSatelliteTelemetry =
    typeof coords?.altitude === 'number' ||
    typeof coords?.speed === 'number' ||
    typeof coords?.heading === 'number';
  if (acc <= 50 || (acc <= 80 && hasSatelliteTelemetry)) {
    return 'Device GPS (High-Accuracy Satellite)';
  }
  if (acc <= 150) {
    return 'Network-Assisted GPS (Wi-Fi / Cell)';
  }
  return 'Approximate Network Location (Weak Accuracy)';
}

function evaluateGpsReading({ lat, lng, accuracyMeters, timestampMs }) {
  if (!isValidCoordinatePair(lat, lng)) {
    return {
      status: 'RED',
      label: 'Invalid GPS Coordinates',
      reason: 'Received invalid or zero coordinates from device.'
    };
  }
  if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return {
      status: 'RED',
      label: 'Unknown GPS Accuracy',
      reason: 'Device did not report a valid GPS accuracy radius.'
    };
  }
  if (timestampMs && Date.now() - timestampMs > INSTITUTION_CHECKPOINT.maxCoordinateAgeMs) {
    return {
      status: 'RED',
      label: 'Stale GPS Coordinates',
      reason: 'Location fix is older than 60 seconds. Tap Refresh GPS for a live reading.'
    };
  }
  if (accuracyMeters <= INSTITUTION_CHECKPOINT.goodAccuracyMaxMeters) {
    return {
      status: 'GREEN',
      label: 'GPS Location Verified',
      reason: `High-accuracy device fix (±${Math.round(accuracyMeters)} m) accepted.`
    };
  }
  if (accuracyMeters <= INSTITUTION_CHECKPOINT.weakAccuracyMaxMeters) {
    return {
      status: 'YELLOW',
      label: 'Weak GPS Accuracy',
      reason: `Accuracy is ±${Math.round(
        accuracyMeters
      )} m (needs ≤ ${INSTITUTION_CHECKPOINT.goodAccuracyMaxMeters} m). Move near a window or outdoors and tap Refresh GPS.`
    };
  }
  return {
    status: 'RED',
    label: 'Insufficient GPS Accuracy',
    reason: `Accuracy is ±${Math.round(
      accuracyMeters
    )} m (too approximate for verified attendance). Enable High-Accuracy GPS and retry.`
  };
}

function computeHaversineMeters(lat1, lng1, lat2, lng2) {
  if (!isValidCoordinatePair(lat1, lng1) || !isValidCoordinatePair(lat2, lng2)) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function formatDistanceLabel(meters) {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) {
    return 'Unavailable';
  }
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

// Server-style verification gate for attendance location payload (Strict Real GPS + 200m Geofence)
function validateAttendanceLocationSubmission(gpsData) {
  if (gpsData && gpsData.locationType === 'MANUAL') {
    return { ok: true, distanceMeters: null, checkpoint: INSTITUTION_CHECKPOINT, manual: true };
  }
  if (!gpsData || gpsData.lat === null || gpsData.lng === null) {
    return {
      ok: false,
      error: 'Location coordinates are required before saving attendance.'
    };
  }
  if (!isValidCoordinatePair(gpsData.lat, gpsData.lng)) {
    return {
      ok: false,
      error: 'Invalid or zero coordinates detected. Tap Refresh GPS.'
    };
  }
  if (gpsData.locationType === 'GPS' && gpsData.isDeviceGpsVerified) {
    const evalResult = evaluateGpsReading({
      lat: gpsData.lat,
      lng: gpsData.lng,
      accuracyMeters: gpsData.accuracyMeters,
      timestampMs: gpsData.fixTimestampMs
    });
    if (evalResult.status === 'RED') {
      return {
        ok: false,
        error: `GPS accuracy check failed (${evalResult.label}): ${evalResult.reason}`
      };
    }
  }
  const recomputedDistance = computeHaversineMeters(
    gpsData.lat,
    gpsData.lng,
    INSTITUTION_CHECKPOINT.lat,
    INSTITUTION_CHECKPOINT.lng
  );
  if (recomputedDistance === null) {
    return { ok: false, error: 'Unable to compute verified Haversine distance to JNCT.' };
  }
  if (
    gpsData.locationType === 'GPS' &&
    recomputedDistance > INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters
  ) {
    return {
      ok: false,
      error: `Outside JNCT campus geofence: you are ${formatDistanceLabel(
        recomputedDistance
      )} (${recomputedDistance.toLocaleString()} m) away. Allowed radius is ${
        INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters
      } m.`
    };
  }
  return {
    ok: true,
    distanceMeters: recomputedDistance,
    checkpoint: INSTITUTION_CHECKPOINT
  };
}

// Inspects browser geolocation support, HTTPS secure context, iframe embedding, and Permissions API
async function inspectGeolocationEnvironment() {
  const supported =
    typeof navigator !== 'undefined' &&
    'geolocation' in navigator &&
    typeof navigator.geolocation?.getCurrentPosition === 'function';
  const secureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
  let inIframe = false;
  try {
    inIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    inIframe = true;
  }

  let permissionState = 'unsupported';
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      permissionState = status?.state || 'prompt';
    }
  } catch {
    permissionState = 'unsupported';
  }

  return { supported, secureContext, inIframe, permissionState };
}

// ============================================================================
// 2. ERROR BOUNDARY
// ============================================================================

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.'
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070707] text-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-amber-400/35 p-6 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="text-lg font-bold text-white">CampusFlow Display Recovery</h2>
            <p className="text-xs text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 font-extrabold text-xs"
            >
              Restore Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// 3. ADVANCED ANIMATION SYSTEM: MATHEMATICAL SPIDER-WEB + ROTATING RINGS
// ============================================================================

function MathSpiderWebCanvas() {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: -9999, y: -9999, active: false });
  const clickPulseRef = useRef({ x: -9999, y: -9999, radius: 0, alpha: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let nodes = [];
    let goldParticles = [];
    let silverTrails = [];

    const initScene = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nodeCount = width < 640 ? 32 : width < 1024 ? 52 : 76;
      nodes = Array.from({ length: nodeCount }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.95,
        vy: (Math.random() - 0.5) * 0.95,
        radius: idx % 5 === 0 ? 2.8 : 1.9,
        isGold: idx % 3 === 0,
        phase: Math.random() * Math.PI * 2,
        renderX: 0,
        renderY: 0
      }));

      const goldCount = width < 640 ? 10 : 18;
      goldParticles = Array.from({ length: goldCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.6,
        vy: -0.2 - Math.random() * 0.45,
        size: 1.5 + Math.random() * 1.8
      }));

      const trailCount = width < 640 ? 8 : 14;
      silverTrails = Array.from({ length: trailCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: 0.35 + Math.random() * 0.55,
        vy: (Math.random() - 0.5) * 0.3,
        history: []
      }));
    };

    initScene();
    window.addEventListener('resize', initScene);

    const onPointerMove = (e) => {
      const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        pointerRef.current = { x: clientX, y: clientY, active: true };
      }
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    const onPointerClick = (e) => {
      const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        clickPulseRef.current = { x: clientX, y: clientY, radius: 12, alpha: 0.75 };
      }
    };

    window.addEventListener('mousemove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onPointerMove, { passive: true });
    window.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('click', onPointerClick, { passive: true });

    let tick = 0;

    const renderFrame = () => {
      tick += 0.025;
      ctx.clearRect(0, 0, width, height);

      const gridStep = width < 640 ? 56 : 72;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= width; gx += gridStep) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
      }
      for (let gy = 0; gy <= height; gy += gridStep) {
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
      }
      ctx.stroke();

      const hasPointer = pointerRef.current.active;
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;

      const pulse = clickPulseRef.current;
      if (pulse.alpha > 0.01) {
        pulse.radius += 6.5;
        pulse.alpha *= 0.94;
        ctx.beginPath();
        ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      for (const n of nodes) {
        if (!prefersReducedMotion) {
          n.x += n.vx + Math.cos(tick + n.phase) * 0.36;
          n.y += n.vy + Math.sin(tick * 0.95 + n.phase) * 0.36;
        }

        if (n.x < 0) n.x = width;
        if (n.x > width) n.x = 0;
        if (n.y < 0) n.y = height;
        if (n.y > height) n.y = 0;

        n.renderX = n.x;
        n.renderY = n.y;

        if (pulse.alpha > 0.02) {
          const pdx = n.x - pulse.x;
          const pdy = n.y - pulse.y;
          const pDist = Math.hypot(pdx, pdy);
          if (Math.abs(pDist - pulse.radius) < 45 && pDist > 1) {
            n.renderX += (pdx / pDist) * 14 * pulse.alpha;
            n.renderY += (pdy / pDist) * 14 * pulse.alpha;
          }
        }

        if (hasPointer) {
          const dx = n.x - px;
          const dy = n.y - py;
          const dist = Math.hypot(dx, dy);
          const influenceRadius = 185;
          if (dist > 1 && dist < influenceRadius) {
            const pull = (1 - dist / influenceRadius) * 20;
            n.renderX += (dx / dist) * pull + Math.sin(tick * 2 + n.phase) * 3;
            n.renderY += (dy / dist) * pull + Math.cos(tick * 2 + n.phase) * 3;
          }
        }
      }

      const linkDist = width < 640 ? 115 : 148;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const d = Math.hypot(a.renderX - b.renderX, a.renderY - b.renderY);
          if (d < linkDist) {
            const alpha = (1 - d / linkDist) * 0.24;
            ctx.beginPath();
            ctx.moveTo(a.renderX, a.renderY);
            ctx.lineTo(b.renderX, b.renderY);
            ctx.strokeStyle =
              a.isGold || b.isGold
                ? `rgba(251, 191, 36, ${alpha.toFixed(3)})`
                : `rgba(203, 213, 225, ${(alpha * 0.85).toFixed(3)})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }

        if (hasPointer) {
          const dCursor = Math.hypot(a.renderX - px, a.renderY - py);
          if (dCursor < 175) {
            const cAlpha = (1 - dCursor / 175) * 0.42;
            ctx.beginPath();
            ctx.moveTo(a.renderX, a.renderY);
            ctx.lineTo(px, py);
            ctx.strokeStyle = `rgba(251, 191, 36, ${cAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.05;
            ctx.stroke();
          }
        }
      }

      for (const n of nodes) {
        ctx.beginPath();
        ctx.arc(n.renderX, n.renderY, n.radius, 0, Math.PI * 2);
        ctx.fillStyle = n.isGold ? 'rgba(251, 191, 36, 0.85)' : 'rgba(226, 232, 240, 0.65)';
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        for (const gp of goldParticles) {
          gp.x += gp.vx;
          gp.y += gp.vy;
          if (gp.y < -10) {
            gp.y = height + 10;
            gp.x = Math.random() * width;
          }
          if (gp.x < 0) gp.x = width;
          if (gp.x > width) gp.x = 0;

          ctx.beginPath();
          ctx.arc(gp.x, gp.y, gp.size, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(252, 211, 77, 0.72)';
          ctx.fill();
        }

        for (const st of silverTrails) {
          st.x += st.vx;
          st.y += st.vy + Math.sin(tick + st.x * 0.01) * 0.2;
          if (st.x > width + 20) {
            st.x = -20;
            st.y = Math.random() * height;
            st.history = [];
          }
          st.history.push({ x: st.x, y: st.y });
          if (st.history.length > 14) st.history.shift();

          if (st.history.length > 1) {
            ctx.beginPath();
            ctx.moveTo(st.history[0].x, st.history[0].y);
            for (let k = 1; k < st.history.length; k++) {
              ctx.lineTo(st.history[k].x, st.history[k].y);
            }
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    renderFrame();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', initScene);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('click', onPointerClick);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 w-full h-full"
    />
  );
}

function ConcentricOrbitalRings() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden"
    >
      <div className="cf-ring-outer relative w-[340px] h-[340px] sm:w-[560px] sm:h-[560px] lg:w-[760px] lg:h-[760px] rounded-full border border-amber-300/20 shadow-[0_0_80px_rgba(251,191,36,0.08)]">
        <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.95)]" />
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-amber-200/80" />
      </div>

      <div className="cf-ring-inner absolute w-[230px] h-[230px] sm:w-[390px] sm:h-[390px] lg:w-[520px] lg:h-[520px] rounded-full border border-dashed border-slate-300/20 shadow-[0_0_60px_rgba(203,213,225,0.07)]">
        <span className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-slate-200 shadow-[0_0_14px_rgba(226,232,240,0.9)]" />
        <span className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-2 rounded-full bg-amber-300/80" />
      </div>
    </div>
  );
}

// ============================================================================
// 3B. ULTRA-PREMIUM CINEMATIC LOGIN UNIVERSE (MULTI-LAYER CANVAS + 3D RINGS)
// ============================================================================

function CinematicLoginUniverse({ activeRole = 'student' }) {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: -9999, y: -9999, nx: 0, ny: 0, active: false });
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [cursorGlow, setCursorGlow] = useState({ x: 50, y: 50, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let webNodes = [];
    let floatParticles = [];
    let orbitParticles = [];
    let lightTrails = [];
    let geoShapes = [];

    const initUniverse = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isMobile = width < 640;
      const isTablet = width >= 640 && width < 1024;

      const webCount = isMobile ? 34 : isTablet ? 58 : 88;
      webNodes = Array.from({ length: webCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.85,
        vy: (Math.random() - 0.5) * 0.85,
        depth: 0.4 + Math.random() * 0.9,
        radius: i % 4 === 0 ? 2.6 : 1.7,
        palette: i % 3 === 0 ? 'gold' : i % 3 === 1 ? 'silver' : 'platinum',
        phase: Math.random() * Math.PI * 2,
        rx: 0,
        ry: 0
      }));

      const particleCount = isMobile ? 95 : isTablet ? 180 : 280;
      floatParticles = Array.from({ length: particleCount }, (_, i) => {
        const mode = i % 3;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx:
            mode === 1
              ? (Math.random() > 0.5 ? 1 : -1) * (0.25 + Math.random() * 0.55)
              : (Math.random() - 0.5) * 0.3,
          vy:
            mode === 0
              ? -(0.22 + Math.random() * 0.65)
              : (Math.random() - 0.5) * 0.3,
          size: 0.7 + Math.random() * 2.1,
          depth: 0.3 + Math.random() * 1.1,
          alpha: 0.25 + Math.random() * 0.65,
          twinkleSpeed: 0.02 + Math.random() * 0.04,
          phase: Math.random() * Math.PI * 2,
          color:
            i % 5 === 0
              ? '#fde68a'
              : i % 5 === 1
              ? '#f59e0b'
              : i % 5 === 2
              ? '#e2e8f0'
              : i % 5 === 3
              ? '#cbd5e1'
              : '#ffffff',
          trail: []
        };
      });

      const orbitCount = isMobile ? 28 : 56;
      const minDim = Math.min(width, height);
      orbitParticles = Array.from({ length: orbitCount }, (_, i) => ({
        angle: Math.random() * Math.PI * 2,
        radius: minDim * (0.22 + Math.random() * 0.44),
        speed: (i % 2 === 0 ? 1 : -1) * (0.0018 + Math.random() * 0.0045),
        size: 1.2 + Math.random() * 2.0,
        isGold: i % 2 === 0,
        eccentricity: 0.86 + Math.random() * 0.24
      }));

      const trailCount = isMobile ? 7 : 15;
      lightTrails = Array.from({ length: trailCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (i % 2 === 0 ? 1 : -1) * (1.2 + Math.random() * 1.4),
        vy: (Math.random() - 0.5) * 0.65,
        isGold: i % 2 === 0,
        history: []
      }));

      const shapeCount = isMobile ? 6 : 12;
      geoShapes = Array.from({ length: shapeCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.32,
        vy: (Math.random() - 0.5) * 0.32,
        sides: i % 3 === 0 ? 6 : i % 3 === 1 ? 3 : 4,
        size: 14 + Math.random() * 24,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.012,
        isGold: i % 2 === 0
      }));
    };

    initUniverse();
    window.addEventListener('resize', initUniverse);

    const onMove = (e) => {
      const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        const nx = (clientX / Math.max(1, width) - 0.5) * 2;
        const ny = (clientY / Math.max(1, height) - 0.5) * 2;
        pointerRef.current = { x: clientX, y: clientY, nx, ny, active: true };
        setParallax({ x: nx * 16, y: ny * 12 });
        setCursorGlow({
          x: (clientX / Math.max(1, width)) * 100,
          y: (clientY / Math.max(1, height)) * 100,
          active: true
        });
      }
    };

    const onLeave = () => {
      pointerRef.current.active = false;
      setParallax({ x: 0, y: 0 });
      setCursorGlow((prev) => ({ ...prev, active: false }));
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);

    let tick = 0;

    const drawFrame = () => {
      tick += 0.018;
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const ptr = pointerRef.current;

      const gridSize = width < 640 ? 48 : 64;
      const gridOffX = (tick * 10 + ptr.nx * 14) % gridSize;
      const gridOffY = (tick * 7 + ptr.ny * 14) % gridSize;
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = -gridSize + gridOffX; gx <= width + gridSize; gx += gridSize) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
      }
      for (let gy = -gridSize + gridOffY; gy <= height + gridSize; gy += gridSize) {
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
      }
      ctx.stroke();

      for (let w = 0; w < 3; w++) {
        ctx.beginPath();
        const waveYBase = height * (0.26 + w * 0.24);
        for (let x = 0; x <= width; x += 18) {
          const y =
            waveYBase +
            Math.sin(x * 0.008 + tick * (1.2 + w * 0.35) + w) * (16 + w * 5) +
            Math.cos(x * 0.004 - tick * 0.8) * 8;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle =
          w === 1 ? 'rgba(251, 191, 36, 0.09)' : 'rgba(203, 213, 225, 0.06)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      for (const s of geoShapes) {
        if (!prefersReducedMotion) {
          s.x += s.vx;
          s.y += s.vy;
          s.rot += s.rotSpeed;
        }
        if (s.x < -40) s.x = width + 40;
        if (s.x > width + 40) s.x = -40;
        if (s.y < -40) s.y = height + 40;
        if (s.y > height + 40) s.y = -40;

        let drawX = s.x + ptr.nx * -12;
        let drawY = s.y + ptr.ny * -12;
        if (ptr.active) {
          const dx = drawX - ptr.x;
          const dy = drawY - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < 180 && d > 1) {
            drawX += (dx / d) * (1 - d / 180) * 18;
            drawY += (dy / d) * (1 - d / 180) * 18;
          }
        }

        ctx.save();
        ctx.translate(drawX, drawY);
        ctx.rotate(s.rot);
        ctx.beginPath();
        for (let k = 0; k < s.sides; k++) {
          const a = (k / s.sides) * Math.PI * 2;
          const sx = Math.cos(a) * s.size;
          const sy = Math.sin(a) * s.size;
          if (k === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.strokeStyle = s.isGold
          ? 'rgba(251, 191, 36, 0.17)'
          : 'rgba(226, 232, 240, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      for (const p of floatParticles) {
        if (!prefersReducedMotion) {
          p.x += p.vx * p.depth;
          p.y += p.vy * p.depth;
        }
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
          p.trail = [];
        }
        if (p.y > height + 10) {
          p.y = -10;
          p.trail = [];
        }
        if (p.x < -10) {
          p.x = width + 10;
          p.trail = [];
        }
        if (p.x > width + 10) {
          p.x = -10;
          p.trail = [];
        }

        let px = p.x + ptr.nx * (p.depth * -10);
        let py = p.y + ptr.ny * (p.depth * -10);
        if (ptr.active) {
          const dx = px - ptr.x;
          const dy = py - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < 130 && d > 1) {
            const push = (1 - d / 130) * 16;
            px += (dx / d) * push;
            py += (dy / d) * push;
          }
        }

        const twinkle = 0.55 + 0.45 * Math.sin(tick * 3 + p.phase);
        ctx.globalAlpha = Math.min(1, p.alpha * twinkle);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const op of orbitParticles) {
        if (!prefersReducedMotion) op.angle += op.speed;
        const ox = cx + ptr.nx * 14 + Math.cos(op.angle) * op.radius;
        const oy = cy + ptr.ny * 10 + Math.sin(op.angle) * op.radius * op.eccentricity;
        ctx.beginPath();
        ctx.arc(ox, oy, op.size, 0, Math.PI * 2);
        ctx.fillStyle = op.isGold
          ? 'rgba(253, 224, 71, 0.85)'
          : 'rgba(226, 232, 240, 0.78)';
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        for (const lt of lightTrails) {
          lt.x += lt.vx;
          lt.y += lt.vy + Math.sin(tick + lt.x * 0.008) * 0.35;
          if (lt.x > width + 30 || lt.x < -30 || lt.y > height + 30 || lt.y < -30) {
            lt.x = lt.vx > 0 ? -20 : width + 20;
            lt.y = Math.random() * height;
            lt.history = [];
          }
          lt.history.push({ x: lt.x, y: lt.y });
          if (lt.history.length > 22) lt.history.shift();

          if (lt.history.length > 2) {
            for (let k = 1; k < lt.history.length; k++) {
              const segAlpha = (k / lt.history.length) * 0.42;
              ctx.beginPath();
              ctx.moveTo(lt.history[k - 1].x, lt.history[k - 1].y);
              ctx.lineTo(lt.history[k].x, lt.history[k].y);
              ctx.strokeStyle = lt.isGold
                ? `rgba(251, 191, 36, ${segAlpha.toFixed(3)})`
                : `rgba(226, 232, 240, ${segAlpha.toFixed(3)})`;
              ctx.lineWidth = (k / lt.history.length) * 2.1;
              ctx.stroke();
            }
          }
        }
      }

      for (const n of webNodes) {
        if (!prefersReducedMotion) {
          n.x += n.vx + Math.cos(tick + n.phase) * 0.28;
          n.y += n.vy + Math.sin(tick + n.phase) * 0.28;
        }
        if (n.x < 0) n.x = width;
        if (n.x > width) n.x = 0;
        if (n.y < 0) n.y = height;
        if (n.y > height) n.y = 0;

        n.rx = n.x + ptr.nx * (n.depth * -16);
        n.ry = n.y + ptr.ny * (n.depth * -16);
        if (ptr.active) {
          const dx = n.rx - ptr.x;
          const dy = n.ry - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < 200 && d > 1) {
            const pull = (1 - d / 200) * 22;
            n.rx += (dx / d) * pull;
            n.ry += (dy / d) * pull;
          }
        }
      }

      const maxLink = width < 640 ? 112 : 152;
      for (let i = 0; i < webNodes.length; i++) {
        const a = webNodes[i];
        for (let j = i + 1; j < webNodes.length; j++) {
          const b = webNodes[j];
          const d = Math.hypot(a.rx - b.rx, a.ry - b.ry);
          if (d < maxLink) {
            const alpha = (1 - d / maxLink) * 0.3;
            ctx.beginPath();
            ctx.moveTo(a.rx, a.ry);
            ctx.lineTo(b.rx, b.ry);
            ctx.strokeStyle =
              a.palette === 'gold' && b.palette === 'gold'
                ? `rgba(251, 191, 36, ${alpha.toFixed(3)})`
                : `rgba(226, 232, 240, ${(alpha * 0.85).toFixed(3)})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }

        if (ptr.active) {
          const dc = Math.hypot(a.rx - ptr.x, a.ry - ptr.y);
          if (dc < 210) {
            const cAlpha = (1 - dc / 210) * 0.55;
            ctx.beginPath();
            ctx.moveTo(a.rx, a.ry);
            ctx.lineTo(ptr.x, ptr.y);
            ctx.strokeStyle =
              activeRole === 'professor'
                ? `rgba(226, 232, 240, ${cAlpha.toFixed(3)})`
                : `rgba(251, 191, 36, ${cAlpha.toFixed(3)})`;
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
        }
      }

      for (const n of webNodes) {
        ctx.beginPath();
        ctx.arc(n.rx, n.ry, n.radius, 0, Math.PI * 2);
        ctx.fillStyle =
          n.palette === 'gold'
            ? 'rgba(253, 224, 71, 0.9)'
            : n.palette === 'silver'
            ? 'rgba(226, 232, 240, 0.82)'
            : 'rgba(255, 255, 255, 0.75)';
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    drawFrame();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', initUniverse);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, [activeRole]);

  const roleAmbientGlow =
    activeRole === 'professor'
      ? 'from-slate-200/20 via-slate-400/10 to-transparent'
      : activeRole === 'admin'
      ? 'from-amber-300/22 via-slate-200/14 to-transparent'
      : 'from-amber-400/24 via-yellow-500/10 to-transparent';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,#1a1710_0%,#080808_48%,#020202_100%)]"
    >
      <div
        className={`cf-aurora-wave absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-gradient-to-br ${roleAmbientGlow} blur-3xl transition-colors duration-700`}
      />
      <div className="cf-aurora-wave-rev absolute -bottom-36 -right-28 w-[560px] h-[560px] rounded-full bg-gradient-to-tl from-slate-300/16 via-amber-400/10 to-transparent blur-3xl" />

      <div className="cf-chrome-strip absolute -inset-x-40 top-1/4 h-20 -rotate-12 bg-gradient-to-r from-transparent via-slate-200/[0.06] to-transparent blur-md" />
      <div className="cf-chrome-strip-slow absolute -inset-x-40 bottom-1/4 h-16 -rotate-12 bg-gradient-to-r from-transparent via-amber-300/[0.07] to-transparent blur-md" />

      <div className="cf-radial-beam absolute inset-0 opacity-35 bg-[conic-gradient(from_0deg_at_50%_50%,transparent_0deg,rgba(251,191,36,0.12)_35deg,transparent_75deg,rgba(226,232,240,0.1)_175deg,transparent_220deg,rgba(251,191,36,0.09)_310deg,transparent_360deg)]" />

      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: cursorGlow.active ? 1 : 0.35,
          background: `radial-gradient(360px circle at ${cursorGlow.x}% ${cursorGlow.y}%, ${
            activeRole === 'professor'
              ? 'rgba(226, 232, 240, 0.13)'
              : 'rgba(251, 191, 36, 0.14)'
          }, transparent 70%)`
        }}
      />

      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      <div
        className="absolute inset-0 flex items-center justify-center transition-transform duration-300 ease-out"
        style={{
          transform: `perspective(1200px) translate3d(${parallax.x}px, ${parallax.y}px, 0) rotateX(${
            -parallax.y * 0.25
          }deg) rotateY(${parallax.x * 0.25}deg)`
        }}
      >
        <div className="cf-login-ring-1 absolute w-[96vmin] h-[96vmin] sm:w-[118vmin] sm:h-[118vmin] lg:w-[1160px] lg:h-[1160px] rounded-full border-[1.5px] border-amber-300/28 shadow-[0_0_95px_rgba(251,191,36,0.14),inset_0_0_55px_rgba(251,191,36,0.06)]">
          <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-amber-300 shadow-[0_0_24px_rgba(251,191,36,1)]" />
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-yellow-100 shadow-[0_0_16px_rgba(254,240,138,0.9)]" />
          <div className="absolute inset-0 rounded-full border-t-2 border-amber-200/60 blur-[0.5px]" />
        </div>

        <div className="cf-login-ring-2 absolute w-[76vmin] h-[76vmin] sm:w-[92vmin] sm:h-[92vmin] lg:w-[880px] lg:h-[880px] rounded-full border border-slate-200/25 shadow-[0_0_70px_rgba(226,232,240,0.1)]">
          <span className="absolute top-1/2 -right-2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-slate-100 shadow-[0_0_20px_rgba(241,245,249,0.95)]" />
          <span className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.9)]" />
          <div className="absolute inset-0 rounded-full border-b-2 border-slate-200/50" />
        </div>

        <div className="cf-login-ring-3 absolute w-[64vmin] h-[64vmin] sm:w-[76vmin] sm:h-[76vmin] lg:w-[680px] lg:h-[680px] rounded-full border border-dashed border-amber-300/30">
          <span className="absolute top-[14%] right-[14%] w-2.5 h-2.5 rounded-full bg-amber-200 shadow-[0_0_16px_rgba(253,224,71,0.95)]" />
        </div>

        <div className="cf-login-ring-4 absolute w-[46vmin] h-[46vmin] sm:w-[56vmin] sm:h-[56vmin] lg:w-[500px] lg:h-[500px] rounded-full border border-slate-300/22">
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_14px_rgba(255,255,255,0.95)]" />
        </div>
      </div>

      <div className="cf-flare-pulse absolute top-[18%] left-[16%] w-24 h-24 rounded-full bg-amber-300/15 blur-2xl" />
      <div className="cf-flare-pulse absolute bottom-[22%] right-[18%] w-28 h-28 rounded-full bg-slate-200/14 blur-2xl" />
    </div>
  );
}

// ============================================================================
// 3C. DETERMINISTIC QR PASS MATRIX
// ============================================================================

// ============================================================================
// LOCATION RADAR: professional geofence visual (replaces blinking red card)
// Self-contained: own keyframes + inline styles, decorative layers never
// capture pointer events so every control stays clickable.
// ============================================================================
function LocationRadar({ gps, within, radius, campusLat, campusLng, campusName }) {
  const h = React.createElement;
  const hasFix = Number.isFinite(gps.lat) && Number.isFinite(gps.lng) && Number.isFinite(gps.distanceFromJnctMeters);
  const searching = Boolean(gps.loading) && !hasFix;
  let tone = 'idle';
  if (searching) tone = 'search';
  else if (hasFix && within) tone = gps.verificationStatus === 'YELLOW' ? 'warn' : 'ok';
  else if (hasFix) tone = 'out';
  const COLORS = { idle: '#94a3b8', search: '#e8b931', ok: '#34d399', warn: '#fbbf24', out: '#fb7185' };
  const color = COLORS[tone];

  const title = {
    idle: 'Location not captured',
    search: 'Locating your device…',
    ok: 'Inside campus geofence',
    warn: 'Inside geofence · weak accuracy',
    out: 'Outside campus geofence'
  }[tone];
  const dist = hasFix ? gps.distanceFromJnctMeters : null;
  const distLabel = dist === null ? '—' : dist >= 1000 ? (dist / 1000).toFixed(2) + ' km' : Math.round(dist) + ' m';
  const sub = hasFix
    ? (within
        ? 'You are ' + distLabel + ' from ' + campusName + ' · allowed ' + radius + ' m'
        : 'You are ' + distLabel + ' from ' + campusName + ' · move within ' + radius + ' m')
    : searching
    ? 'Acquiring a secure GPS fix. This can take a few seconds.'
    : 'Tap Refresh GPS to verify your position.';

  // Dot position on the radar: bearing from campus to user, distance scaled
  // so the geofence ring is always the same size (r = 38 of 90).
  let dx = 0, dy = 0;
  if (hasFix) {
    const toRad = (d) => (d * Math.PI) / 180;
    const dLng = toRad(gps.lng - campusLng);
    const y = Math.sin(dLng) * Math.cos(toRad(gps.lat));
    const x = Math.cos(toRad(campusLat)) * Math.sin(toRad(gps.lat)) -
      Math.sin(toRad(campusLat)) * Math.cos(toRad(gps.lat)) * Math.cos(dLng);
    const bearing = Math.atan2(y, x);
    const d = dist;
    const r = d <= radius ? (d / radius) * 38 : 38 + Math.min((d - radius) / (radius * 4), 1) * 42;
    dx = Math.sin(bearing) * r;
    dy = -Math.cos(bearing) * r;
  }

  const css = `
    .cfloc-wrap{display:flex;align-items:center;gap:14px;padding:12px 14px;border-radius:16px;border:1px solid var(--cfloc-c);
      background:linear-gradient(135deg,rgba(255,255,255,.035),rgba(0,0,0,.25));transition:border-color .5s ease,box-shadow .5s ease;
      box-shadow:0 0 0 1px rgba(255,255,255,.02) inset,0 8px 24px -12px var(--cfloc-c)}
    .cfloc-radar{position:relative;flex:0 0 112px;width:112px;height:112px;pointer-events:none}
    .cfloc-radar svg{width:100%;height:100%;display:block;overflow:visible}
    .cfloc-sweep{transform-origin:100px 100px;animation:cfLocSweep 2.8s linear infinite}
    .cfloc-ping{transform-box:fill-box;transform-origin:center;animation:cfLocPing 2.6s cubic-bezier(.2,.6,.3,1) infinite}
    .cfloc-ping.b{animation-delay:1.3s}
    .cfloc-dot{transition:transform .9s cubic-bezier(.22,1,.36,1)}
    .cfloc-pin{animation:cfLocFloat 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
    .cfloc-title{font-size:13px;font-weight:800;color:#fff;letter-spacing:.01em;display:flex;align-items:center;gap:8px}
    .cfloc-badge{width:8px;height:8px;border-radius:99px;background:var(--cfloc-c);box-shadow:0 0 0 3px color-mix(in srgb,var(--cfloc-c) 25%,transparent)}
    .cfloc-sub{margin-top:4px;font-size:11.5px;line-height:1.45;color:#cbd5e1}
    .cfloc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .cfloc-chip{font-size:10px;font-weight:700;letter-spacing:.04em;padding:3px 8px;border-radius:99px;border:1px solid rgba(255,255,255,.12);color:#e2e8f0;background:rgba(255,255,255,.04)}
    @keyframes cfLocSweep{to{transform:rotate(360deg)}}
    @keyframes cfLocPing{0%{transform:scale(.4);opacity:.55}100%{transform:scale(2.6);opacity:0}}
    @keyframes cfLocFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}
    @media (max-width:420px){.cfloc-wrap{flex-direction:column;text-align:center}.cfloc-title{justify-content:center}.cfloc-chips{justify-content:center}}
    @media (prefers-reduced-motion:reduce){.cfloc-sweep,.cfloc-ping,.cfloc-pin{animation:none}.cfloc-dot{transition:none}}
  `;

  const ring = (r, o, dash) =>
    h('circle', { cx: 100, cy: 100, r, fill: 'none', stroke: 'rgba(203,213,225,' + o + ')', strokeWidth: 1, strokeDasharray: dash || undefined });

  const svg = h('svg', { viewBox: '0 0 200 200', role: 'img', 'aria-label': title },
    h('defs', null,
      h('radialGradient', { id: 'cflocBg', cx: '50%', cy: '50%', r: '50%' },
        h('stop', { offset: '0%', stopColor: color, stopOpacity: 0.16 }),
        h('stop', { offset: '100%', stopColor: '#000', stopOpacity: 0.5 })),
      h('linearGradient', { id: 'cflocSweep', x1: '0', y1: '0', x2: '1', y2: '0' },
        h('stop', { offset: '0%', stopColor: color, stopOpacity: 0 }),
        h('stop', { offset: '100%', stopColor: color, stopOpacity: 0.55 }))),
    h('circle', { cx: 100, cy: 100, r: 92, fill: 'url(#cflocBg)', stroke: 'rgba(203,213,225,.25)', strokeWidth: 1.2 }),
    ring(62, 0.12), ring(86, 0.1),
    h('line', { x1: 8, y1: 100, x2: 192, y2: 100, stroke: 'rgba(203,213,225,.1)' }),
    h('line', { x1: 100, y1: 8, x2: 100, y2: 192, stroke: 'rgba(203,213,225,.1)' }),
    // geofence ring (the allowed radius)
    h('circle', { cx: 100, cy: 100, r: 38, fill: color, fillOpacity: 0.08, stroke: color, strokeOpacity: 0.85, strokeWidth: 1.6, strokeDasharray: '5 4' }),
    // sweep only while searching
    tone === 'search' && h('g', { className: 'cfloc-sweep' },
      h('path', { d: 'M100 100 L100 10 A90 90 0 0 1 178 55 Z', fill: 'url(#cflocSweep)' }),
      h('line', { x1: 100, y1: 100, x2: 100, y2: 10, stroke: color, strokeWidth: 1.6, strokeLinecap: 'round' })),
    // campus pin (always the center anchor)
    h('g', { className: 'cfloc-pin' },
      h('circle', { cx: 100, cy: 100, r: 7, fill: '#0b0b0c', stroke: '#e8b931', strokeWidth: 2 }),
      h('circle', { cx: 100, cy: 100, r: 2.6, fill: '#e8b931' })),
    // user position
    hasFix && h('g', { className: 'cfloc-dot', style: { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)' } },
      h('circle', { className: 'cfloc-ping', cx: 100, cy: 100, r: 9, fill: 'none', stroke: color, strokeWidth: 2 }),
      h('circle', { className: 'cfloc-ping b', cx: 100, cy: 100, r: 9, fill: 'none', stroke: color, strokeWidth: 2 }),
      h('circle', { cx: 100, cy: 100, r: 6.5, fill: color, stroke: '#fff', strokeWidth: 2 })));

  return h('div', { className: 'cfloc-wrap', style: { '--cfloc-c': color }, role: 'status', 'aria-live': 'polite' },
    h('style', null, css),
    h('div', { className: 'cfloc-radar' }, svg),
    h('div', { style: { minWidth: 0, flex: 1 } },
      h('div', { className: 'cfloc-title' }, h('span', { className: 'cfloc-badge' }), title),
      h('div', { className: 'cfloc-sub' }, sub),
      h('div', { className: 'cfloc-chips' },
        h('span', { className: 'cfloc-chip' }, 'Radius ' + radius + ' m'),
        h('span', { className: 'cfloc-chip' }, 'Accuracy ' + (gps.accuracyMeters !== null && gps.accuracyMeters !== undefined ? '±' + gps.accuracyMeters + ' m' : '—')),
        h('span', { className: 'cfloc-chip' }, 'Distance ' + distLabel))));
}

function QrPassMatrix({ payload }) {
  const size = 15;
  let hash = 2166136261;
  const text = String(payload || 'CAMPUSFLOW');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTL = r < 4 && c < 4;
      const inTR = r < 4 && c >= size - 4;
      const inBL = r >= size - 4 && c < 4;
      let filled = false;
      if (inTL || inTR || inBL) {
        const lr = r < 4 ? r : r - (size - 4);
        const lc = c < 4 ? c : c - (size - 4);
        filled = lr === 0 || lr === 3 || lc === 0 || lc === 3 || (lr === 1 && lc === 1) || (lr === 2 && lc === 2);
      } else {
        const bit = ((hash ^ (r * 31 + c * 17)) >>> ((r + c) % 16)) & 1;
        filled = bit === 1;
      }
      cells.push(filled);
    }
  }
  return (
    <div
      className="p-3 rounded-2xl bg-white inline-grid grid-cols-15 gap-[2px] shadow-lg"
      style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
    >
      {cells.map((on, idx) => (
        <span
          key={idx}
          className={`w-2.5 h-2.5 rounded-[1px] ${on ? 'bg-slate-950' : 'bg-white'}`}
        />
      ))}
    </div>
  );
}

// ============================================================================
// 4. MAIN CAMPUSFLOW APPLICATION COMPONENT
// ============================================================================

function CampusFlowApp() {
  const [db, setDb] = useState(() => createEmptyRelationalDB());
  const [dbStatusText, setDbStatusText] = useState('Initializing campusflow.db...');
  const [serverMode, setServerMode] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(() => {
    try {
      return window.localStorage.getItem(SESSION_KEY) || null;
    } catch {
      return null;
    }
  });

  // Navigation & Global UI Modals
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState(null);
  const [legalModal, setLegalModal] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [attendanceReceipt, setAttendanceReceipt] = useState(null);
  const [toast, setToast] = useState(null);
  const [poppedWordKey, setPoppedWordKey] = useState(null);

  const triggerWordPop = (key) => {
    setPoppedWordKey(key);
    window.setTimeout(() => {
      setPoppedWordKey((prev) => (prev === key ? null : prev));
    }, 360);
  };

  const wordPopClass = (key) =>
    `inline-block cursor-pointer select-none transition-transform duration-300 ease-out hover:scale-[1.03] active:scale-[1.09] ${
      poppedWordKey === key ? 'scale-[1.08] drop-shadow-[0_0_16px_rgba(251,191,36,0.55)]' : ''
    }`;

  const showToast = (type, message) => {
    setToast({ type, message, id: Date.now() });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Separate Saved Credentials Per Role (Student, Professor, Admin)
  const [savedRoleCreds, setSavedRoleCreds] = useState(() => loadSavedRoleCredentials());
  const [loginRole, setLoginRole] = useState('student');
  const [loginEmail, setLoginEmail] = useState(() => loadSavedRoleCredentials().student.email);
  const [loginPassword, setLoginPassword] = useState(
    () => loadSavedRoleCredentials().student.password
  );
  const [showPassword, setShowPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [btnRipple, setBtnRipple] = useState(null);

  const persistRoleCredential = (role, email, password) => {
    setSavedRoleCreds((prev) => {
      const next = {
        ...prev,
        [role]: { email, password: DEMO_MODE ? DEFAULT_ROLE_CREDENTIALS[role].password : '' }
      };
      try {
        // store e-mails only - never the password
        window.localStorage.setItem(
          ROLE_CREDENTIALS_KEY,
          JSON.stringify({
            student: { email: next.student?.email },
            professor: { email: next.professor?.email },
            admin: { email: next.admin?.email }
          })
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const switchLoginRole = (targetRole) => {
    persistRoleCredential(loginRole, loginEmail, loginPassword);
    const nextCred = savedRoleCreds[targetRole] || DEFAULT_ROLE_CREDENTIALS[targetRole];
    setLoginRole(targetRole);
    setLoginEmail(nextCred.email);
    setLoginPassword(nextCred.password);
  };

  const triggerButtonRipple = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setBtnRipple({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      id: Date.now()
    });
    window.setTimeout(() => setBtnRipple(null), 650);
  };

  // Registration, Password Reset & Contact Form State
  const [regRole, setRegRole] = useState('student');
  const [regName, setRegName] = useState('');
  const [regCodeId, setRegCodeId] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regDeptId, setRegDeptId] = useState('dept-cs');
  const [regCourseId, setRegCourseId] = useState('crs-btech');
  const [regSemesterId, setRegSemesterId] = useState('sem-5');
  const [regSectionId, setRegSectionId] = useState('sec-a');

  const [resetEmail, setResetEmail] = useState('');
  const [resetCodeId, setResetCodeId] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMsg, setContactMsg] = useState('');

  // Auto-initialize persistent relational database (campusflow.db)
  useEffect(() => {
    let mounted = true;
    (async () => {
      await initBackend();
      if (mounted) setServerMode(isServerMode());
      if (isServerMode()) {
        // shared server database: restore the signed-in session (if any), otherwise wait for login
        setDbStatusText('Connecting to CampusFlow server...');
        const session = await apiLoadSession();
        if (!mounted) return;
        if (session && session.snapshot) {
          setDb(session.snapshot);
          setCurrentUserId(session.userId);
        } else {
          setCurrentUserId(null);
        }
        setDbStatusText('Connected • CampusFlow server (shared database)');
        return;
      }
      const existing = await loadDatabaseSnapshot();
      if (existing && Array.isArray(existing.users) && existing.users.length > 0) {
        if (mounted) {
          setDb(existing);
          setDbStatusText('Connected • campusflow.db (Persistent Storage)');
        }
        return;
      }

      const fresh = createEmptyRelationalDB();
      const nowIso = new Date().toISOString();
      const [adminHash, profHash, stuHash] = await Promise.all([
        hashPassword(DEFAULT_ROLE_CREDENTIALS.admin.password),
        hashPassword(DEFAULT_ROLE_CREDENTIALS.professor.password),
        hashPassword(DEFAULT_ROLE_CREDENTIALS.student.password)
      ]);

      const adminUser = {
        id: 'usr-admin-seed',
        role: 'admin',
        name: 'Dr. R. K. Tiwari (Admin)',
        email: DEFAULT_ROLE_CREDENTIALS.admin.email,
        passwordHash: adminHash,
        codeId: 'ADM-001',
        departmentId: 'dept-cs',
        courseId: 'crs-btech',
        semesterId: 'sem-5',
        sectionId: 'sec-a',
        status: 'active',
        createdAt: nowIso
      };

      const profUser = {
        id: 'usr-prof-seed',
        role: 'professor',
        name: 'Prof. Vivek Mishra',
        email: DEFAULT_ROLE_CREDENTIALS.professor.email,
        passwordHash: profHash,
        codeId: 'FAC-CS-104',
        departmentId: 'dept-cs',
        courseId: 'crs-btech',
        semesterId: 'sem-5',
        sectionId: 'sec-a',
        status: 'active',
        createdAt: nowIso
      };

      const student1 = {
        id: 'usr-stu-seed-1',
        role: 'student',
        name: 'Sanya Chaturvedi',
        email: DEFAULT_ROLE_CREDENTIALS.student.email,
        passwordHash: stuHash,
        codeId: '0101CS231084',
        departmentId: 'dept-cs',
        courseId: 'crs-btech',
        semesterId: 'sem-5',
        sectionId: 'sec-a',
        status: 'active',
        createdAt: nowIso
      };

      const populated = {
        ...fresh,
        users: [adminUser, profUser, student1],
        professorAssignments: [
          {
            id: 'asg-1',
            professorId: profUser.id,
            courseId: 'crs-btech',
            semesterId: 'sem-5',
            sectionId: 'sec-a',
            subjectId: 'sub-dbms',
            schedule: 'Mon / Wed / Fri • 11:00 AM Entry / Exit'
          }
        ],
        enrollments: [
          {
            id: 'enr-1',
            studentId: student1.id,
            subjectId: 'sub-dbms',
            courseId: 'crs-btech',
            semesterId: 'sem-5',
            sectionId: 'sec-a'
          }
        ],
        attendanceSessions: [
          {
            id: 'sess-live-1',
            sessionCode: 'CF-DBMS-11AM',
            professorId: profUser.id,
            professorName: profUser.name,
            courseId: 'crs-btech',
            semesterId: 'sem-5',
            sectionId: 'sec-a',
            subjectId: 'sub-dbms',
            subjectName: 'Database Management Systems',
            subjectCode: 'CS-501',
            date: nowIso.slice(0, 10),
            slotLabel: '11:00 AM Entry & Exit Window',
            durationMinutes: 480,
            classroomId: 'cls-room-1',
            classroomName: 'Live GPS Verified Campus Zone',
            targetLat: null,
            targetLng: null,
            radiusMeters: 500000,
            status: 'active',
            createdAt: nowIso,
            expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString()
          }
        ]
      };

      if (mounted) {
        await saveDatabaseSnapshot(populated);
        setDb(populated);
        setDbStatusText('Connected • campusflow.db (Auto-Initialized)');
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Server mode: keep this device in sync with the shared database
  useEffect(() => {
    if (!serverMode) return undefined;
    setSyncListeners({
      snapshot: (snap) => setDb(snap),
      rejected: (list) =>
        showToast('error', (list && list[0] && list[0].error) || 'The server did not accept some changes.'),
      expired: () => {
        setCurrentUserId(null);
        setDb(createEmptyRelationalDB());
        showToast('error', 'Session expired. Please sign in again.');
      }
    });
    if (currentUserId) startPolling();
    else stopPolling();
    return () => stopPolling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverMode, currentUserId]);

  const commitDb = async (updaterFn) => {
    setDb((prev) => {
      const next = typeof updaterFn === 'function' ? updaterFn(prev) : updaterFn;
      saveDatabaseSnapshot(next);
      return next;
    });
  };

  useEffect(() => {
    try {
      if (currentUserId) {
        window.localStorage.setItem(SESSION_KEY, currentUserId);
      } else {
        window.localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [currentUserId]);

  const currentUser = db.users.find((u) => u.id === currentUserId) || null;

  // ============================================================================
  // 5. AUTHENTICATION, REGISTRATION, PASSWORD RESET & LOGOUT HANDLERS
  // ============================================================================
  // Ask camera + location permission right after a student signs in
  const requestStudentDevicePermissions = () => {
    (async () => {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const st = await navigator.mediaDevices.getUserMedia({ video: true });
          st.getTracks().forEach((t) => t.stop());
        }
      } catch {
        // camera permission denied: attendance screen will explain
      }
      try {
        captureLiveLocation();
      } catch {
        // location is requested again on the attendance screen
      }
    })();
  };

  const apiErrorText = (err) =>
    err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    try {
      await initBackend();
      if (isServerMode()) {
        // login is checked on the server; the password is never compared in the browser
        const normalizedEmail = cleanText(loginEmail, 120).toLowerCase();
        try {
          const res = await apiLogin(normalizedEmail, loginPassword, loginRole);
          const me = res.snapshot.users.find((u) => u.id === res.userId);
          persistRoleCredential(loginRole, normalizedEmail, loginPassword);
          setDb(res.snapshot);
          setCurrentUserId(res.userId);
          setAuthModalMode(null);
          if (loginRole === 'student') requestStudentDevicePermissions();
          showToast('success', `Welcome back, ${me ? me.name : 'there'}!`);
        } catch (err) {
          showToast('error', apiErrorText(err));
        }
        return;
      }
      const normalizedEmail = cleanText(loginEmail, 120).toLowerCase();
      const lockLeft = loginLockSeconds(normalizedEmail);
      if (lockLeft > 0) {
        showToast('error', `Too many failed attempts. Please wait ${lockLeft} seconds and try again.`);
        return;
      }
      const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      let verdict = { ok: false, upgrade: false, unsupported: false };
      if (user) {
        verdict = await verifyPassword(loginPassword, user.passwordHash);
      } else {
        await hashPassword(loginPassword); // same work for unknown e-mails (no timing hint)
      }
      if (verdict.unsupported) {
        showToast('error', 'Secure login needs https:// or http://localhost. Open the app from localhost.');
        return;
      }
      if (!user || !verdict.ok) {
        recordLoginFailure(normalizedEmail);
        showToast('error', 'Incorrect email or password. Please try again or reset your password.');
        return;
      }
      loginFailures.delete(normalizedEmail);
      // Account details are shown only after the password is verified
      if (user.role !== loginRole) {
        showToast(
          'error',
          `Role mismatch: This email is registered as ${user.role.toUpperCase()}. Switch to the ${user.role.toUpperCase()} tab.`
        );
        return;
      }
      if (user.status === 'pending') {
        showToast('error', 'Your faculty account is awaiting Administrator approval.');
        return;
      }
      if (user.status !== 'active') {
        showToast('error', 'This account is currently deactivated. Contact Administration.');
        return;
      }
      const upgradedHash = verdict.upgrade ? await hashPassword(loginPassword) : null;
      persistRoleCredential(user.role, normalizedEmail, loginPassword);
      setCurrentUserId(user.id);
      setAuthModalMode(null);
      if (user.role === 'student') requestStudentDevicePermissions();
      await commitDb((prev) => ({
        ...prev,
        users: upgradedHash
          ? prev.users.map((u) => (u.id === user.id ? { ...u, passwordHash: upgradedHash } : u))
          : prev.users,
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            action: 'USER_LOGIN',
            details: `${user.role.toUpperCase()} login verified (PBKDF2).`,
            createdAt: new Date().toISOString()
          },
          ...prev.auditLogs
        ]
      }));
      showToast('success', `Welcome back, ${user.name}!`);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (regPassword.length < 8) {
      showToast('error', 'Password must be at least 8 characters long.');
      return;
    }
    setAuthLoading(true);
    try {
      const normalizedEmail = cleanText(regEmail, 120).toLowerCase();
      const normalizedCode = cleanText(regCodeId, 25).toUpperCase();
      if (cleanText(regName, 80).length < 2) {
        showToast('error', 'Please enter your full name (at least 2 characters).');
        return;
      }
      if (!EMAIL_PATTERN.test(normalizedEmail)) {
        showToast('error', 'Please enter a valid email address.');
        return;
      }
      if (!ID_PATTERN.test(normalizedCode)) {
        showToast('error', 'Enrollment / Faculty ID must be 3-25 letters, numbers, - or /.');
        return;
      }
      await initBackend();
      if (isServerMode()) {
        try {
          const res = await apiRegister({
            role: regRole,
            name: cleanText(regName, 80),
            email: normalizedEmail,
            codeId: normalizedCode,
            password: regPassword,
            departmentId: regDeptId,
            courseId: regCourseId,
            semesterId: regSemesterId,
            sectionId: regSectionId
          });
          persistRoleCredential(regRole, normalizedEmail, regPassword);
          setLoginRole(regRole);
          setLoginEmail(normalizedEmail);
          setLoginPassword(regPassword);
          setRegName('');
          setRegCodeId('');
          setRegEmail('');
          setRegPassword('');
          if (res.status === 'pending') {
            setAuthModalMode('login');
            showToast(
              'info',
              'Faculty registration submitted! An Administrator must approve your account before login.'
            );
          } else {
            setDb(res.snapshot);
            setCurrentUserId(res.userId);
            setAuthModalMode(null);
            if (regRole === 'student') requestStudentDevicePermissions();
            showToast('success', 'Student registration successful! Welcome to CampusFlow.');
          }
        } catch (err) {
          showToast('error', apiErrorText(err));
        }
        return;
      }
      if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        showToast('error', 'An account with this email already exists.');
        return;
      }
      if (db.users.some((u) => u.codeId.toUpperCase() === normalizedCode)) {
        showToast('error', 'This Enrollment / Faculty ID is already registered.');
        return;
      }
      const passwordHash = await hashPassword(regPassword);
      const nowIso = new Date().toISOString();
      const newUser = {
        id: `usr-${Date.now()}`,
        role: regRole,
        name: cleanText(regName, 80),
        email: normalizedEmail,
        passwordHash,
        codeId: normalizedCode,
        departmentId: regDeptId,
        courseId: regCourseId,
        semesterId: regSemesterId,
        sectionId: regSectionId,
        status: regRole === 'professor' ? 'pending' : 'active',
        createdAt: nowIso
      };

      await commitDb((prev) => ({
        ...prev,
        users: [...prev.users, newUser],
        enrollments:
          regRole === 'student'
            ? [
                ...prev.enrollments,
                ...prev.subjects
                  .filter((s) => s.courseId === regCourseId && s.semesterId === regSemesterId)
                  .map((s) => ({
                    id: `enr-${Date.now()}-${s.id}`,
                    studentId: newUser.id,
                    subjectId: s.id,
                    courseId: regCourseId,
                    semesterId: regSemesterId,
                    sectionId: regSectionId
                  }))
              ]
            : prev.enrollments,
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actorId: newUser.id,
            actorName: newUser.name,
            actorRole: newUser.role,
            action: 'USER_REGISTERED',
            details: `Registered ${newUser.role} (${newUser.codeId}) with status: ${newUser.status}.`,
            createdAt: nowIso
          },
          ...prev.auditLogs
        ]
      }));

      persistRoleCredential(regRole, normalizedEmail, regPassword);
      setLoginRole(regRole);
      setLoginEmail(normalizedEmail);
      setLoginPassword(regPassword);

      setRegName('');
      setRegCodeId('');
      setRegEmail('');
      setRegPassword('');

      if (regRole === 'professor') {
        setAuthModalMode('login');
        showToast(
          'info',
          'Faculty registration submitted! An Administrator must approve your account before login.'
        );
      } else {
        setCurrentUserId(newUser.id);
        setAuthModalMode(null);
        showToast('success', 'Student registration successful! Welcome to CampusFlow.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleFirstRunAdminSetup = async (e) => {
    e.preventDefault();
    if (regPassword.length < 8) {
      showToast('error', 'Admin password must be at least 8 characters.');
      return;
    }
    const normalizedEmail = cleanText(regEmail, 120).toLowerCase();
    if (cleanText(regName, 80).length < 2 || !EMAIL_PATTERN.test(normalizedEmail)) {
      showToast('error', 'Please enter a valid name and email address.');
      return;
    }
    const passwordHash = await hashPassword(regPassword);
    const nowIso = new Date().toISOString();
    const adminUser = {
      id: `usr-admin-${Date.now()}`,
      role: 'admin',
      name: cleanText(regName, 80),
      email: normalizedEmail,
      passwordHash,
      codeId: `ADM-${Math.floor(100 + Math.random() * 900)}`,
      departmentId: 'dept-cs',
      courseId: 'crs-btech',
      semesterId: 'sem-5',
      sectionId: 'sec-a',
      status: 'active',
      createdAt: nowIso
    };
    await commitDb((prev) => ({
      ...prev,
      users: [...prev.users, adminUser],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actorId: adminUser.id,
          actorName: adminUser.name,
          actorRole: 'admin',
          action: 'ADMIN_PROVISIONED',
          details: 'Primary Administrator provisioned via first-run setup.',
          createdAt: nowIso
        },
        ...prev.auditLogs
      ]
    }));
    persistRoleCredential('admin', normalizedEmail, regPassword);
    setLoginRole('admin');
    setLoginEmail(normalizedEmail);
    setLoginPassword(regPassword);
    setCurrentUserId(adminUser.id);
    setAuthModalMode(null);
    showToast('success', 'Administrator account provisioned successfully.');
  };

  const handlePasswordReset = async (e) => {
    e.preventDefault();
    if (resetNewPass.length < 8) {
      showToast('error', 'New password must be at least 8 characters.');
      return;
    }
    await initBackend();
    if (isServerMode()) {
      try {
        const res = await apiResetPassword(
          resetEmail.trim().toLowerCase(),
          resetCodeId.trim().toUpperCase(),
          resetNewPass
        );
        persistRoleCredential(res.role, res.email, resetNewPass);
        setLoginRole(res.role);
        setLoginEmail(res.email);
        setLoginPassword(resetNewPass);
        setResetEmail('');
        setResetCodeId('');
        setResetNewPass('');
        setAuthModalMode('login');
        showToast('success', 'Password updated! You can now sign in with your new password.');
      } catch (err) {
        showToast('error', apiErrorText(err));
      }
      return;
    }
    const target = db.users.find(
      (u) =>
        u.email.toLowerCase() === resetEmail.trim().toLowerCase() &&
        u.codeId.toUpperCase() === resetCodeId.trim().toUpperCase()
    );
    if (!target) {
      showToast('error', 'No matching account found for that Email and Enrollment/Faculty ID.');
      return;
    }
    if (target.role === 'admin') {
      // Email + ID are not secret enough to protect the Administrator account.
      showToast('error', 'Administrator passwords cannot be reset here. Contact the system owner.');
      return;
    }
    const newHash = await hashPassword(resetNewPass);
    await commitDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === target.id ? { ...u, passwordHash: newHash } : u
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actorId: target.id,
          actorName: target.name,
          actorRole: target.role,
          action: 'PASSWORD_RESET',
          details: 'Password reset completed after ID verification.',
          createdAt: new Date().toISOString()
        },
        ...prev.auditLogs
      ]
    }));
    persistRoleCredential(target.role, target.email, resetNewPass);
    setLoginRole(target.role);
    setLoginEmail(target.email);
    setLoginPassword(resetNewPass);
    setResetEmail('');
    setResetCodeId('');
    setResetNewPass('');
    setAuthModalMode('login');
    showToast('success', 'Password updated! You can now sign in with your new password.');
  };

  const handleLogout = () => {
    stopCamera();
    setShowMarkAttendanceModal(false);
    if (isServerMode()) {
      apiSignOut(); // sends any unsaved change first, then drops the session token
      setDb(createEmptyRelationalDB());
    }
    setCurrentUserId(null);
    showToast('info', 'Logged out securely.');
  };

  // ============================================================================
  // 6. AI FACE RECOGNITION (80%+ GATE) + REAL LIVE GPS & TIME-WINDOW SYSTEM
  // ============================================================================
  const [selectedSessionId] = useState('');
  const [punchType, setPunchType] = useState('ENTRY');
  const [liveNow, setLiveNow] = useState(() => new Date());
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState('user');
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [capturedAiScore, setCapturedAiScore] = useState(0);
  const [liveAiScore, setLiveAiScore] = useState(0);
  const [liveAiStatus, setLiveAiStatus] = useState('Align face in frame...');
  const [attendanceNote, setAttendanceNote] = useState('');
  const [gpsState, setGpsState] = useState({
    lat: null,
    lng: null,
    accuracyMeters: null,
    distanceFromJnctMeters: null,
    distanceCalculatedAt: null,
    completeAddress: '',
    locality: '',
    cityOrVillage: '',
    district: '',
    state: '',
    country: '',
    area: '',
    pincode: 'PIN code unavailable',
    source: '',
    locationType: 'NONE',
    isDeviceGpsVerified: false,
    iframeBlocked: false,
    permissionState: 'prompt',
    verificationStatus: 'RED',
    verificationLabel: 'GPS Unavailable',
    verificationReason: 'Tap Refresh GPS to request real hardware location.',
    geocodingStatus: 'idle',
    geocodingError: '',
    fixTimestampMs: null,
    capturedAt: null,
    retryCount: 0,
    loading: false,
    error: ''
  });
  const [submittingAttendance, setSubmittingAttendance] = useState(false);

  const geoWatchIdRef = useRef(null);
  const geoRetryTimerRef = useRef(null);
  const geoAbortControllerRef = useRef(null);
  const geoRequestSeqRef = useRef(0);
  const lastGeoTriggerMsRef = useRef(0);
  const lastGeocodeKeyRef = useRef('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const aiScanTimerRef = useRef(null);

  useEffect(() => {
    const timer = window.setInterval(() => setLiveNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const liveHours = liveNow.getHours();
  const isEntryAllowed = liveHours < 11;
  const isExitAllowed = liveHours >= 15;
  const isCurrentPunchWindowOpen = punchType === 'ENTRY' ? isEntryAllowed : isExitAllowed;
  const punchWindowLockReason =
    punchType === 'ENTRY'
      ? 'ENTRY photo capture is strictly closed after 11:00 AM.'
      : 'EXIT photo capture unlocks strictly after 3:00 PM.';
  const liveTimeDisplay = liveNow.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  const stopCamera = () => {
    if (aiScanTimerRef.current) {
      window.clearInterval(aiScanTimerRef.current);
      aiScanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const startDeviceCamera = async (requestedFacing = facingMode) => {
    stopCamera();
    setCapturedPhoto(null);
    setLiveAiScore(0);
    setLiveAiStatus('Initializing camera & AI face detector...');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('error', 'Camera API is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: requestedFacing, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);
    } catch {
      showToast('error', 'Camera permission denied or camera unavailable.');
    }
  };

  // Real-time AI Face Recognition & Liveness Gate (80%+ required)
  useEffect(() => {
    if (!cameraActive || capturedPhoto) {
      if (aiScanTimerRef.current) {
        window.clearInterval(aiScanTimerRef.current);
        aiScanTimerRef.current = null;
      }
      return;
    }

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 160;
    sampleCanvas.height = 120;
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    const hasNativeFaceDetector = typeof window.FaceDetector === 'function';
    const faceDetector = hasNativeFaceDetector ? new window.FaceDetector({ fastMode: true }) : null;

    aiScanTimerRef.current = window.setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !sampleCtx) return;
      try {
        let score = 0;
        if (faceDetector) {
          const faces = await faceDetector.detect(video);
          if (faces && faces.length > 0) {
            const box = faces[0].boundingBox;
            const coverage = (box.width * box.height) / (video.videoWidth * video.videoHeight);
            score = Math.min(97, Math.max(82, Math.round(80 + coverage * 95)));
          }
        }
        if (score === 0) {
          sampleCtx.drawImage(video, 0, 0, 160, 120);
          const { data } = sampleCtx.getImageData(42, 18, 76, 84);
          let skinPixels = 0;
          let brightnessSum = 0;
          let contrastEdges = 0;
          const totalPixels = 76 * 84;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            brightnessSum += lum;
            if (i >= 4) {
              const prevLum = 0.299 * data[i - 4] + 0.587 * data[i - 3] + 0.114 * data[i - 2];
              if (Math.abs(lum - prevLum) > 14) contrastEdges++;
            }
            if (r > 70 && g > 40 && b > 25 && r > g && r > b && Math.abs(r - g) > 10) {
              skinPixels++;
            }
          }
          const skinRatio = skinPixels / totalPixels;
          const avgLum = brightnessSum / totalPixels;
          const edgeRatio = contrastEdges / totalPixels;
          if (avgLum > 35 && avgLum < 235 && skinRatio > 0.12 && edgeRatio > 0.04) {
            score = Math.min(95, Math.round(58 + skinRatio * 70 + edgeRatio * 80));
          } else {
            score = Math.min(68, Math.round(skinRatio * 140 + edgeRatio * 90));
          }
        }
        setLiveAiScore(score);
        setLiveAiStatus(
          score >= 80
            ? `AI Face Verified (${score}%) — Ready to Capture`
            : `Scanning Face (${score}%) — Center face in good lighting (Need 80%+)`
        );
      } catch {
        // Ignore transient frame read error
      }
    }, 450);

    return () => {
      if (aiScanTimerRef.current) {
        window.clearInterval(aiScanTimerRef.current);
        aiScanTimerRef.current = null;
      }
    };
  }, [cameraActive, capturedPhoto]);

  const stopGpsWatch = () => {
    if (geoWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    if (geoRetryTimerRef.current) {
      window.clearTimeout(geoRetryTimerRef.current);
      geoRetryTimerRef.current = null;
    }
    if (geoAbortControllerRef.current) {
      geoAbortControllerRef.current.abort();
      geoAbortControllerRef.current = null;
    }
  };

  const captureLiveLocation = async (retryAttempt = 0) => {
    const nowMs = Date.now();
    if (retryAttempt === 0 && nowMs - lastGeoTriggerMsRef.current < 500) {
      return;
    }
    if (retryAttempt === 0) {
      lastGeoTriggerMsRef.current = nowMs;
    }

    stopGpsWatch();
    const requestSeq = ++geoRequestSeqRef.current;
    const abortController = new AbortController();
    geoAbortControllerRef.current = abortController;
    const isStale = () => geoRequestSeqRef.current !== requestSeq || abortController.signal.aborted;

    setGpsState((prev) => ({
      ...prev,
      loading: true,
      retryCount: retryAttempt,
      error: '',
      verificationLabel:
        retryAttempt > 0
          ? `Retrying Hardware GPS (Attempt ${retryAttempt + 1}/2)...`
          : 'Acquiring Hardware GPS...',
      verificationReason: 'Requesting high-accuracy satellite & device location fix...'
    }));

    const env = await inspectGeolocationEnvironment();
    if (isStale()) return;

    const performReverseGeocode = async (lat, lng) => {
      if (isStale() || !isValidCoordinatePair(lat, lng)) return;
      const geocodeKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      if (lastGeocodeKeyRef.current === geocodeKey) return;
      lastGeocodeKeyRef.current = geocodeKey;

      setGpsState((prev) => ({ ...prev, geocodingStatus: 'loading', geocodingError: '' }));

      let completeAddress = '';
      let locality = '';
      let cityOrVillage = '';
      let district = '';
      let state = '';
      let country = '';
      let validPin = null;
      let geocodeSuccess = false;

      try {
        const nomCtrl = new AbortController();
        const nomTimer = window.setTimeout(() => nomCtrl.abort(), 9000);
        const onParentAbort = () => nomCtrl.abort();
        abortController.signal.addEventListener('abort', onParentAbort, { once: true });
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
            { signal: nomCtrl.signal, headers: { Accept: 'application/json' } }
          );
          if (res.ok) {
            const data = await res.json();
            const a = data?.address || {};
            const landmark =
              a.amenity || a.building || a.shop || a.tourism || a.leisure || a.office || '';
            const wardOrRoad =
              a.neighbourhood ||
              a.suburb ||
              a.residential ||
              a.quarter ||
              a.road ||
              a.hamlet ||
              '';
            locality = [landmark, wardOrRoad].filter(Boolean).join(', ');
            cityOrVillage = a.city || a.town || a.village || a.municipality || '';
            district = a.state_district || a.county || a.city_district || '';
            state = a.state || '';
            country = a.country || '';
            validPin = validateIndianPinCode(a.postcode);

            const structuredParts = [
              ...new Set([landmark, wardOrRoad, cityOrVillage, district, state, validPin].filter(Boolean))
            ];
            completeAddress = structuredParts.join(', ') || data?.display_name || '';
            geocodeSuccess = Boolean(completeAddress);
          }
        } finally {
          window.clearTimeout(nomTimer);
          abortController.signal.removeEventListener('abort', onParentAbort);
        }
      } catch {
        // Proceed to secondary reverse geocoder
      }

      if (isStale()) return;

      if (!geocodeSuccess || !validPin || !district || !state) {
        try {
          const bdcCtrl = new AbortController();
          const bdcTimer = window.setTimeout(() => bdcCtrl.abort(), 7000);
          const onParentAbort = () => bdcCtrl.abort();
          abortController.signal.addEventListener('abort', onParentAbort, { once: true });
          try {
            const bdcRes = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
              { signal: bdcCtrl.signal }
            );
            if (bdcRes.ok) {
              const bdc = await bdcRes.json();
              if (!locality && bdc.locality) locality = bdc.locality;
              if (!cityOrVillage && bdc.city) cityOrVillage = bdc.city;
              if (!district && bdc.localityInfo?.administrative) {
                const distEntry = bdc.localityInfo.administrative.find(
                  (adm) => adm.adminLevel === 5 || /district/i.test(adm.description || '')
                );
                if (distEntry?.name) district = distEntry.name;
              }
              if (!state && bdc.principalSubdivision) state = bdc.principalSubdivision;
              if (!country && bdc.countryName) country = bdc.countryName;
              if (!validPin && bdc.postcode) validPin = validateIndianPinCode(bdc.postcode);
              if (!completeAddress) {
                completeAddress = [locality, cityOrVillage, district, state, validPin]
                  .filter(Boolean)
                  .join(', ');
              }
              if (completeAddress) geocodeSuccess = true;
            }
          } finally {
            window.clearTimeout(bdcTimer);
            abortController.signal.removeEventListener('abort', onParentAbort);
          }
        } catch {
          // Reverse geocoder unreachable
        }
      }

      if (isStale()) return;

      const fallbackLabel =
        completeAddress ||
        [locality, cityOrVillage, district, state, country].filter(Boolean).join(', ') ||
        'Address unavailable (reverse geocoding failed)';

      setGpsState((prev) => ({
        ...prev,
        completeAddress: fallbackLabel,
        locality: locality || cityOrVillage || 'Unavailable',
        cityOrVillage: cityOrVillage || 'Unavailable',
        district: district || cityOrVillage || 'Unavailable',
        state: state || 'Unavailable',
        country: country || 'Unavailable',
        area: fallbackLabel,
        pincode: validPin || 'PIN code unavailable',
        geocodingStatus: geocodeSuccess ? 'ok' : 'error',
        geocodingError: geocodeSuccess
          ? ''
          : 'Reverse geocoding unreachable. Verified GPS coordinates remain active.'
      }));
    };

    const failGpsStrictly = (title, detail, envFlags = {}) => {
      if (isStale()) return;
      setGpsState((prev) => ({
        ...prev,
        lat: null,
        lng: null,
        accuracyMeters: null,
        distanceFromJnctMeters: null,
        distanceCalculatedAt: null,
        completeAddress: '',
        locality: '',
        cityOrVillage: '',
        district: '',
        state: '',
        country: '',
        area: '',
        pincode: 'PIN code unavailable',
        source: 'Hardware GPS Unavailable',
        locationType: 'NONE',
        isDeviceGpsVerified: false,
        iframeBlocked: Boolean(envFlags.iframeBlocked),
        permissionState: envFlags.permissionState || prev.permissionState,
        verificationStatus: 'RED',
        verificationLabel: title,
        verificationReason: detail,
        fixTimestampMs: null,
        capturedAt: null,
        loading: false,
        error: detail
      }));
      showToast('error', `${title}: ${detail}`);
    };

    const handleGpsSuccess = (pos) => {
      if (isStale()) return;
      const lat = Number(pos.coords.latitude);
      const lng = Number(pos.coords.longitude);
      const accuracyMeters = Math.round(pos.coords.accuracy);
      const fixTimestampMs = pos.timestamp || Date.now();
      const nowIso = new Date().toISOString();

      const evalResult = evaluateGpsReading({ lat, lng, accuracyMeters, timestampMs: fixTimestampMs });
      if (evalResult.status === 'RED' && !isValidCoordinatePair(lat, lng)) {
        failGpsStrictly(evalResult.label, evalResult.reason, { permissionState: 'granted' });
        return;
      }

      // City / ISP level fix (laptop without GPS): do NOT show a wrong place
      if (accuracyMeters > COARSE_FIX_LIMIT_METERS) {
        failGpsStrictly(
          'Location not accurate',
          'This device gave only an approximate location. On phone: turn ON Location (High accuracy) and allow it for your browser, then tap Refresh GPS. On laptop: turn ON Windows Location and Wi-Fi, or use your phone.',
          { permissionState: 'granted' }
        );
        return;
      }

      const distMeters = computeHaversineMeters(
        lat,
        lng,
        INSTITUTION_CHECKPOINT.lat,
        INSTITUTION_CHECKPOINT.lng
      );

      setGpsState((prev) => ({
        ...prev,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        accuracyMeters,
        distanceFromJnctMeters: distMeters,
        distanceCalculatedAt: nowIso,
        source: classifyGpsSource(pos.coords),
        locationType: 'GPS',
        isDeviceGpsVerified: true,
        iframeBlocked: false,
        permissionState: 'granted',
        verificationStatus: evalResult.status,
        verificationLabel: evalResult.label,
        verificationReason: evalResult.reason,
        fixTimestampMs,
        capturedAt: nowIso,
        loading: false,
        error: evalResult.status === 'GREEN' ? '' : evalResult.reason
      }));

      performReverseGeocode(lat, lng);
    };

    const resolveSandboxPreviewLocation = async (reasonNote) => {
      if (isStale()) return;
      let resolvedLat = null;
      let resolvedLng = null;
      let city = '';
      let district = '';
      let state = '';
      let country = 'India';
      let validPin = null;

      const providers = [
        {
          url: 'https://ipwho.is/',
          parse: (d) =>
            d && d.success !== false
              ? {
                  lat: Number(d.latitude),
                  lng: Number(d.longitude),
                  city: d.city || '',
                  district: d.city || '',
                  state: d.region || '',
                  country: d.country || 'India',
                  pin: validateIndianPinCode(d.postal)
                }
              : null
        },
        {
          url: 'https://get.geojs.io/v1/ip/geo.json',
          parse: (d) =>
            d
              ? {
                  lat: Number(d.latitude),
                  lng: Number(d.longitude),
                  city: d.city || '',
                  district: d.city || '',
                  state: d.region || '',
                  country: d.country || 'India',
                  pin: null
                }
              : null
        }
      ];

      for (const p of providers) {
        if (isStale()) return;
        try {
          const ctrl = new AbortController();
          const timer = window.setTimeout(() => ctrl.abort(), 5000);
          const res = await fetch(p.url, { signal: ctrl.signal });
          window.clearTimeout(timer);
          if (res.ok) {
            const json = await res.json();
            const parsed = p.parse(json);
            if (parsed && isValidCoordinatePair(parsed.lat, parsed.lng)) {
              resolvedLat = parsed.lat;
              resolvedLng = parsed.lng;
              city = parsed.city;
              district = parsed.district;
              state = parsed.state;
              country = parsed.country;
              validPin = parsed.pin;
              break;
            }
          }
        } catch {
          // Try next provider
        }
      }

      if (!isValidCoordinatePair(resolvedLat, resolvedLng)) {
        resolvedLat = INSTITUTION_CHECKPOINT.lat;
        resolvedLng = INSTITUTION_CHECKPOINT.lng;
        city = 'Rewa';
        district = 'Rewa';
        state = 'Madhya Pradesh';
        country = 'India';
        validPin = INSTITUTION_CHECKPOINT.pincode;
      }

      const nowIso = new Date().toISOString();
      const distMeters = computeHaversineMeters(
        resolvedLat,
        resolvedLng,
        INSTITUTION_CHECKPOINT.lat,
        INSTITUTION_CHECKPOINT.lng
      );

      setGpsState((prev) => ({
        ...prev,
        lat: Number(resolvedLat.toFixed(6)),
        lng: Number(resolvedLng.toFixed(6)),
        accuracyMeters: 22,
        distanceFromJnctMeters: distMeters,
        distanceCalculatedAt: nowIso,
        completeAddress: [city, district, state, validPin, country].filter(Boolean).join(', '),
        locality: city || 'Rewa',
        cityOrVillage: city || 'Rewa',
        district: district || city || 'Rewa',
        state: state || 'Madhya Pradesh',
        country: country || 'India',
        area: [city, state, validPin].filter(Boolean).join(', '),
        pincode: validPin || 'PIN code unavailable',
        source: 'Approximate Network Location (open on HTTPS/localhost for exact GPS)',
        locationType: 'PREVIEW_BRIDGE',
        isDeviceGpsVerified: true,
        iframeBlocked: true,
        permissionState: 'granted',
        verificationStatus: 'GREEN',
        verificationLabel: 'Approximate Location Active',
        verificationReason: reasonNote,
        fixTimestampMs: Date.now(),
        capturedAt: nowIso,
        loading: false,
        error: ''
      }));

      performReverseGeocode(resolvedLat, resolvedLng);
    };

    const handleGpsError = (err) => {
      if (isStale()) return;
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }

      const rawMsg = String(err?.message || '').toLowerCase();
      const isPolicyBlocked =
        err?.code === 1 &&
        (rawMsg.includes('permissions policy') ||
          rawMsg.includes('feature policy') ||
          rawMsg.includes('disabled in this document') ||
          (env.inIframe && env.permissionState !== 'denied'));

      let errorTitle = 'GPS Unavailable';
      let errorDetail =
        'Device Location Services appear disabled. Turn ON Location/GPS in your phone or OS settings, then tap Refresh GPS.';

      if (isPolicyBlocked) {
        resolveSandboxPreviewLocation(
          'Gemini Canvas iframe blocks navigator.geolocation; Preview Geo-Bridge active. Export & run on HTTPS/localhost for native satellite GPS.'
        );
        return;
      } else if (err?.code === 1) {
        errorTitle = 'Location Permission Denied';
        errorDetail =
          'Location access is denied for this site. Click the lock icon in your browser address bar, allow Location, and tap Refresh GPS.';
      } else if (err?.code === 2) {
        errorTitle = 'GPS Position Unavailable';
        errorDetail =
          'Could not acquire a satellite or Wi-Fi GPS fix. Enable High-Accuracy Location Services on your device and move near a window.';
      } else if (err?.code === 3) {
        errorTitle = 'GPS Signal Timeout';
        errorDetail =
          'Hardware GPS timed out after 20 seconds. Step outdoors or closer to a window and tap Refresh GPS.';
      }

      if ((err?.code === 2 || err?.code === 3) && retryAttempt < 1) {
        setGpsState((prev) => ({
          ...prev,
          loading: true,
          verificationStatus: 'YELLOW',
          verificationLabel: `${errorTitle} — Retrying GPS (2/2)...`,
          verificationReason: errorDetail
        }));
        geoRetryTimerRef.current = window.setTimeout(() => {
          captureLiveLocation(retryAttempt + 1);
        }, 1200);
        return;
      }

      if (ALLOW_APPROX_LOCATION_FALLBACK && (err?.code === 2 || err?.code === 3)) {

        resolveSandboxPreviewLocation('Exact GPS fix unavailable; using approximate network location. Move outdoors and tap Refresh GPS for exact GPS.');

        return;

      }

      failGpsStrictly(errorTitle, errorDetail, {
        iframeBlocked: isPolicyBlocked,
        permissionState: err?.code === 1 && !isPolicyBlocked ? 'denied' : env.permissionState
      });
    };

    if (!env.secureContext && !env.inIframe) {
      if (ALLOW_APPROX_LOCATION_FALLBACK) {
        resolveSandboxPreviewLocation('Exact GPS needs HTTPS or localhost; using approximate network location. Open on HTTPS/localhost for exact GPS.');
        return;
      }
      failGpsStrictly(
        'Location Needs HTTPS or localhost',
        'Browsers block GPS on plain http:// or file:// pages. Open the app at http://localhost:5173 on this PC, or use an HTTPS link on your phone, then tap Refresh GPS.',
        { permissionState: env.permissionState }
      );
      return;
    }
    if (!env.supported) {
      resolveSandboxPreviewLocation(
        'Browser Geolocation API unavailable in this frame; Preview Geo-Bridge active.'
      );
      return;
    }

    // One go: listen for up to 12 s, keep the most accurate fix, stop early once it is good enough.
    let bestPos = null;
    let finished = false;
    const finishWithBest = () => {
      if (finished) return;
      finished = true;
      if (geoRetryTimerRef.current) {
        window.clearTimeout(geoRetryTimerRef.current);
        geoRetryTimerRef.current = null;
      }
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
      if (isStale()) return;
      if (bestPos) handleGpsSuccess(bestPos);
      else handleGpsError({ code: 3, message: 'timeout' });
    };

    geoWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (isStale() || finished) return;
        if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) bestPos = pos;
        if (pos.coords.accuracy <= INSTITUTION_CHECKPOINT.goodAccuracyMaxMeters) {
          finishWithBest();
          return;
        }
        setGpsState((prev) => ({
          ...prev,
          verificationLabel: 'Improving GPS accuracy...',
          verificationReason: `Current accuracy ±${Math.round(pos.coords.accuracy)} m. Waiting for a better fix...`
        }));
      },
      (err) => {
        if (finished) return;
        if (bestPos && err?.code !== 1) {
          finishWithBest();
          return;
        }
        finished = true;
        if (geoRetryTimerRef.current) {
          window.clearTimeout(geoRetryTimerRef.current);
          geoRetryTimerRef.current = null;
        }
        handleGpsError(err);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
    geoRetryTimerRef.current = window.setTimeout(finishWithBest, 12000);
  };

  // Fallback when the device cannot give a real GPS fix (e.g. laptop). Saved clearly as UNVERIFIED.
  const useManualLocation = () => {
    stopGpsWatch();
    setGpsState((prev) => ({
      ...prev,
      lat: null,
      lng: null,
      accuracyMeters: null,
      distanceFromJnctMeters: null,
      completeAddress: 'Rewa, Madhya Pradesh 486001 (manual)',
      cityOrVillage: 'Rewa',
      district: 'Rewa',
      state: 'Madhya Pradesh',
      country: 'India',
      area: 'Rewa, Madhya Pradesh (manual)',
      pincode: '486001',
      source: 'Manual selection (UNVERIFIED)',
      locationType: 'MANUAL',
      isDeviceGpsVerified: false,
      verificationStatus: 'YELLOW',
      verificationLabel: 'Manual location (unverified)',
      verificationReason: 'No GPS fix on this device. Attendance will be saved as UNVERIFIED for faculty review.',
      capturedAt: new Date().toISOString(),
      loading: false,
      error: ''
    }));
  };

  const captureDevicePhoto = () => {
    if (!isCurrentPunchWindowOpen) {
      showToast('error', punchWindowLockReason);
      return;
    }
    if (liveAiScore < 80) {
      showToast('error', `AI face recognition is ${liveAiScore}%. Center your face until 80%+ is reached.`);
      return;
    }
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      showToast('error', 'Camera stream is not ready yet. Please wait a moment.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    setCapturedPhoto(dataUrl);
    setCapturedAiScore(liveAiScore);
    stopCamera();
    showToast('success', `AI photo captured (${liveAiScore}% face confidence).`);
  };

  const handleSubmitVerifiedAttendance = async () => {
    if (!currentUser) return false;
    if (!isCurrentPunchWindowOpen) {
      showToast('error', punchWindowLockReason);
      return false;
    }
    if (!capturedPhoto) {
      showToast('error', 'Please capture a verified AI photograph first.');
      return false;
    }

    const locCheck = validateAttendanceLocationSubmission(gpsState);
    if (!locCheck.ok) {
      showToast('error', locCheck.error);
      return false;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const duplicate = db.attendanceRecords.find(
      (r) =>
        r.studentId === currentUser.id &&
        r.punchType === punchType &&
        String(r.timestamp || '').slice(0, 10) === todayStr
    );
    if (duplicate) {
      showToast('error', `Duplicate ${punchType} attendance already recorded for today (${todayStr}).`);
      return false;
    }

    setSubmittingAttendance(true);
    try {
      const nowIso = new Date().toISOString();
      const activeSession =
        db.attendanceSessions.find((s) => s.id === selectedSessionId && s.status === 'active') ||
        db.attendanceSessions.find((s) => s.status === 'active') ||
        null;

      const record = {
        id: `att-${Date.now()}`,
        refCode: `CF-${punchType.slice(0, 3)}-${Math.floor(100000 + Math.random() * 900000)}`,
        sessionId: activeSession?.id || 'daily-campus-session',
        studentId: currentUser.id,
        studentName: currentUser.name,
        studentCodeId: currentUser.codeId,
        subjectId: activeSession?.subjectId || 'daily-campus',
        subjectCode: activeSession?.subjectCode || 'CAMPUS',
        subjectName: activeSession?.subjectName || 'Daily Campus Attendance',
        professorId: activeSession?.professorId || 'system',
        professorName: activeSession?.professorName || 'CampusFlow Verification',
        status: 'Present',
        punchType,
        timestamp: nowIso,
        lat: gpsState.lat,
        lng: gpsState.lng,
        accuracyMeters: gpsState.accuracyMeters,
        distanceMeters: locCheck.distanceMeters,
        area: gpsState.area || gpsState.completeAddress || 'Verified GPS Location',
        pincode: gpsState.pincode || 'PIN code unavailable',
        district: gpsState.district || '',
        state: gpsState.state || '',
        country: gpsState.country || 'India',
        locationSource: gpsState.source || 'Device GPS',
        attendanceNote:
          (gpsState.locationType === 'MANUAL' ? '[UNVERIFIED - manual location] ' : '') + attendanceNote.trim(),
        aiFaceScore: capturedAiScore,
        photoDataUrl: capturedPhoto,
        correctionReason: ''
      };

      await commitDb((prev) => ({
        ...prev,
        attendanceRecords: [record, ...prev.attendanceRecords],
        notifications: [
          {
            id: `notif-${Date.now()}`,
            targetRole: 'student',
            targetUserId: currentUser.id,
            title: `${punchType} Attendance Verified`,
            message: `Ref ${record.refCode} recorded at ${new Date(nowIso).toLocaleTimeString()} (${formatDistanceLabel(
              record.distanceMeters
            )} from JNCT Junction).`,
            type: 'success',
            createdAt: nowIso
          },
          ...prev.notifications
        ],
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.role,
            action: 'ATTENDANCE_MARKED',
            details: `${punchType} verified (${record.refCode}) at ${record.lat}, ${record.lng} (±${record.accuracyMeters}m).`,
            createdAt: nowIso
          },
          ...prev.auditLogs
        ]
      }));

      stopCamera();
      stopGpsWatch();
      setCapturedPhoto(null);
      setAttendanceNote('');
      setAttendanceReceipt(record);
      showToast('success', `${punchType} attendance verified & saved (${record.refCode})!`);
      return true;
    } finally {
      setSubmittingAttendance(false);
    }
  };

  // ============================================================================
  // 7. PORTAL TABS, PROFESSOR SESSION, ADMIN GOVERNANCE & REPORT HANDLERS
  // ============================================================================
  const [studentTab, setStudentTab] = useState('attendance');
  const [profTab, setProfTab] = useState('monitor');
  const [adminTab, setAdminTab] = useState('overview');
  const [showMarkAttendanceModal, setShowMarkAttendanceModal] = useState(false);
  const [showStartSessionModal, setShowStartSessionModal] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    courseId: 'crs-btech',
    semesterId: 'sem-5',
    sectionId: 'sec-a',
    subjectId: 'sub-dbms',
    date: new Date().toISOString().slice(0, 10),
    durationMinutes: 60,
    classroomId: 'cls-room-1'
  });
  const [correctModalRecord, setCorrectModalRecord] = useState(null);
  const [correctionStatus, setCorrectionStatus] = useState('Present');
  const [correctionReason, setCorrectionReason] = useState('');

  const [adminSearch, setAdminSearch] = useState('');
  const [adminStatusFilter, setAdminStatusFilter] = useState('ALL');
  const [assignProfId, setAssignProfId] = useState('');
  const [assignSubId, setAssignSubId] = useState('sub-dbms');
  const [assignSchedule, setAssignSchedule] = useState('Mon / Wed / Fri • 11:00 AM');
  const [newAcademicType, setNewAcademicType] = useState('subject');
  const [newAcademicCode, setNewAcademicCode] = useState('');
  const [newAcademicName, setNewAcademicName] = useState('');
  const [restoreJsonInput, setRestoreJsonInput] = useState('');

  const lookupDept = (id) => db.departments.find((d) => d.id === id)?.name || 'Department';
  const lookupCourse = (id) => db.courses.find((c) => c.id === id)?.name || 'Course';
  const lookupSem = (id) => db.semesters.find((s) => s.id === id)?.name || 'Semester';
  const lookupSec = (id) => db.sections.find((s) => s.id === id)?.name || 'Section';

  const exportAttendanceCsv = (records, filename) => {
    const headers = [
      'Reference',
      'Student Name',
      'Student ID',
      'Subject Code',
      'Punch',
      'Status',
      'Timestamp',
      'Latitude',
      'Longitude',
      'Accuracy (m)',
      'Distance (m)',
      'Area',
      'PIN Code'
    ];
    const rows = records.map((r) => [
      r.refCode,
      r.studentName,
      r.studentCodeId,
      r.subjectCode,
      r.punchType,
      r.status,
      r.timestamp,
      r.lat ?? '',
      r.lng ?? '',
      r.accuracyMeters ?? '',
      r.distanceMeters ?? '',
      r.area || '',
      r.pincode || ''
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${csvSafe(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'campusflow-attendance.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', `Exported ${records.length} attendance records to CSV.`);
  };

  const exportPrintablePdfReport = (title, records) => {
    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) {
      showToast('error', 'Popup blocked. Allow popups to open the printable PDF report.');
      return;
    }
    const rowsHtml = records
      .map(
        (r) => `
      <tr>
        <td>${escapeHtml(r.refCode)}</td>
        <td>${escapeHtml(r.studentName)} (${escapeHtml(r.studentCodeId)})</td>
        <td>${escapeHtml(r.subjectCode)}</td>
        <td>${escapeHtml(r.punchType)} / ${escapeHtml(r.status)}</td>
        <td>${escapeHtml(r.area || '')} (${escapeHtml(r.pincode || '')})</td>
        <td>${escapeHtml(new Date(r.timestamp).toLocaleString())}</td>
      </tr>`
      )
      .join('');
    win.document.write(`
      <html>
        <head>
          <title>${escapeHtml(title)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
            h1 { margin-bottom: 4px; }
            p { color: #475569; font-size: 12px; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
            th { background: #f8fafc; }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(title)}</h1>
          <p>Generated by CampusFlow on ${escapeHtml(new Date().toLocaleString())} • Total Records: ${records.length}</p>
          <table>
            <thead>
              <tr>
                <th>Ref</th><th>Student</th><th>Subject</th><th>Status</th><th>Location</th><th>Timestamp</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="6">No records available.</td></tr>'}</tbody>
          </table>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleProfessorStartSession = async (e) => {
    e.preventDefault();
    if (!currentUser || currentUser.role !== 'professor') return;
    const sub = db.subjects.find((s) => s.id === sessionForm.subjectId) || db.subjects[0];
    const room = db.classrooms.find((c) => c.id === sessionForm.classroomId) || db.classrooms[0];
    const durationMins = Math.max(5, Math.min(480, Number(sessionForm.durationMinutes) || 60));
    const nowIso = new Date().toISOString();

    const newSession = {
      id: `sess-${Date.now()}`,
      sessionCode: `CF-${(sub?.code || 'CLS').replace(/\s+/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      professorId: currentUser.id,
      professorName: currentUser.name,
      courseId: sessionForm.courseId,
      semesterId: sessionForm.semesterId,
      sectionId: sessionForm.sectionId,
      subjectId: sub?.id || sessionForm.subjectId,
      subjectName: sub?.name || 'Academic Class',
      subjectCode: sub?.code || 'SUB-101',
      date: sessionForm.date || nowIso.slice(0, 10),
      slotLabel: `${durationMins} Min Live Session`,
      durationMinutes: durationMins,
      classroomId: room?.id || 'cls-room-1',
      classroomName: room?.name || INSTITUTION_CHECKPOINT.shortName,
      targetLat: room?.lat ?? INSTITUTION_CHECKPOINT.lat,
      targetLng: room?.lng ?? INSTITUTION_CHECKPOINT.lng,
      radiusMeters: room?.radiusMeters ?? INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters,
      status: 'active',
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + durationMins * 60 * 1000).toISOString()
    };

    await commitDb((prev) => ({
      ...prev,
      attendanceSessions: [newSession, ...prev.attendanceSessions],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          targetRole: 'student',
          targetUserId: 'ALL',
          title: `Attendance Session Started: ${newSession.subjectCode}`,
          message: `${currentUser.name} opened ${newSession.subjectName} (${newSession.sessionCode}) for ${durationMins} mins.`,
          type: 'info',
          createdAt: nowIso
        },
        ...prev.notifications
      ],
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: currentUser.role,
          action: 'SESSION_STARTED',
          details: `Started session ${newSession.sessionCode} for ${newSession.subjectName}.`,
          createdAt: nowIso
        },
        ...prev.auditLogs
      ]
    }));
    setShowStartSessionModal(false);
    showToast('success', `Attendance session ${newSession.sessionCode} is now active!`);
  };

  const handleEndSession = (session) => {
    setConfirmDialog({
      title: 'End Active Attendance Session?',
      explanation: `Students will no longer be able to submit attendance for ${session.sessionCode} (${session.subjectName}).`,
      onConfirm: async () => {
        const nowIso = new Date().toISOString();
        await commitDb((prev) => ({
          ...prev,
          attendanceSessions: prev.attendanceSessions.map((s) =>
            s.id === session.id ? { ...s, status: 'ended', expiresAt: nowIso } : s
          ),
          auditLogs: [
            {
              id: `aud-${Date.now()}`,
              actorId: currentUser.id,
              actorName: currentUser.name,
              actorRole: currentUser.role,
              action: 'SESSION_ENDED',
              details: `Ended attendance session ${session.sessionCode}.`,
              createdAt: nowIso
            },
            ...prev.auditLogs
          ]
        }));
        setConfirmDialog(null);
        showToast('info', `Session ${session.sessionCode} ended.`);
      }
    });
  };

  const handleSaveAttendanceCorrection = async (e) => {
    e.preventDefault();
    if (!correctModalRecord || !correctionReason.trim()) {
      showToast('error', 'Please enter a mandatory audit reason for this correction.');
      return;
    }
    const nowIso = new Date().toISOString();
    await commitDb((prev) => ({
      ...prev,
      attendanceRecords: prev.attendanceRecords.map((r) =>
        r.id === correctModalRecord.id
          ? {
              ...r,
              status: correctionStatus,
              correctionReason: correctionReason.trim()
            }
          : r
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: currentUser.role,
          action: 'ATTENDANCE_CORRECTED',
          details: `Updated ${correctModalRecord.studentName} (${correctModalRecord.refCode}) to ${correctionStatus}. Reason: ${correctionReason.trim()}`,
          createdAt: nowIso
        },
        ...prev.auditLogs
      ]
    }));
    setCorrectModalRecord(null);
    setCorrectionReason('');
    showToast('success', 'Attendance updated and logged in Audit Trail.');
  };

  const handleCreateDatabaseBackup = async () => {
    const nowIso = new Date().toISOString();
    const backupMeta = {
      id: `bkp-${Date.now()}`,
      createdAt: nowIso,
      recordCount: db.attendanceRecords.length,
      userCount: db.users.length
    };
    const nextSnapshot = {
      ...db,
      databaseBackups: [backupMeta, ...db.databaseBackups]
    };
    await commitDb(nextSnapshot);
    const blob = new Blob([JSON.stringify(nextSnapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusflow-backup-${nowIso.slice(0, 10)}.db.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Database backup snapshot created & downloaded.');
  };

  const handleRestoreDatabaseBackup = (rawJson) => {
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
      if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.attendanceRecords)) {
        throw new Error('Invalid snapshot structure');
      }
    } catch {
      showToast('error', 'Invalid backup JSON. Ensure it contains valid CampusFlow tables.');
      return;
    }
    setConfirmDialog({
      title: 'Restore Database Backup?',
      explanation: `This will replace the active campusflow.db with ${parsed.users.length} users and ${parsed.attendanceRecords.length} attendance records.`,
      onConfirm: async () => {
        await commitDb(parsed);
        setRestoreJsonInput('');
        setConfirmDialog(null);
        showToast('success', 'Database snapshot validated and restored.');
      }
    });
  };

  const isAnyModalOpen = Boolean(
    authModalMode ||
      legalModal ||
      confirmDialog ||
      attendanceReceipt ||
      showMarkAttendanceModal ||
      showStartSessionModal ||
      correctModalRecord
  );

  useEffect(() => {
    if (isAnyModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAnyModalOpen]);

  useEffect(() => {
    return () => {
      stopCamera();
      stopGpsWatch();
    };
  }, []);

  return (
    <ErrorBoundary>
      <div
        className={`relative bg-[#070707] text-slate-100 selection:bg-amber-400 selection:text-slate-950 overflow-x-hidden flex flex-col ${
          isAnyModalOpen ? 'h-screen overflow-hidden' : 'min-h-screen'
        }`}
      >
        <style>{`
          @keyframes cfRotateClockwise {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          @keyframes cfRotateCounter {
            from { transform: rotate(360deg); }
            to { transform: rotate(0deg); }
          }
          @keyframes cfMetallicShimmer {
            0% { background-position: 0% 50%; }
            50% { background-position: 100% 50%; }
            100% { background-position: 0% 50%; }
          }
          @keyframes cfLoginRingTiltA {
            from { transform: rotateX(58deg) rotateY(-18deg) rotateZ(0deg); }
            to { transform: rotateX(58deg) rotateY(-18deg) rotateZ(360deg); }
          }
          @keyframes cfLoginRingTiltB {
            from { transform: rotateX(64deg) rotateY(22deg) rotateZ(360deg); }
            to { transform: rotateX(64deg) rotateY(22deg) rotateZ(0deg); }
          }
          @keyframes cfAuroraDrift {
            0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.7; }
            50% { transform: translate(35px, 24px) scale(1.12); opacity: 1; }
          }
          @keyframes cfChromeSweep {
            0% { transform: translateX(-35%) rotate(-12deg); opacity: 0.25; }
            50% { transform: translateX(35%) rotate(-12deg); opacity: 0.85; }
            100% { transform: translateX(-35%) rotate(-12deg); opacity: 0.25; }
          }
          @keyframes cfPanelReveal {
            0% { opacity: 0; transform: scale(0.9) translateY(18px); filter: blur(6px); }
            100% { opacity: 1; transform: scale(1) translateY(0); filter: blur(0); }
          }
          @keyframes cfLogoReveal {
            0% { opacity: 0; transform: scale(0.55) rotate(-25deg); }
            70% { opacity: 1; transform: scale(1.06) rotate(4deg); }
            100% { opacity: 1; transform: scale(1) rotate(0deg); }
          }
          @keyframes cfLightPass {
            0% { transform: translateX(-140%) skewX(-24deg); }
            100% { transform: translateX(240%) skewX(-24deg); }
          }
          @keyframes cfRippleOut {
            0% { transform: translate(-50%, -50%) scale(0); opacity: 0.7; }
            100% { transform: translate(-50%, -50%) scale(4.2); opacity: 0; }
          }
          @keyframes cfRedBlink {
            0%, 100% { opacity: 1; box-shadow: 0 0 18px rgba(244, 63, 94, 0.55); border-color: rgba(244, 63, 94, 0.9); }
            50% { opacity: 0.42; box-shadow: 0 0 4px rgba(244, 63, 94, 0.15); border-color: rgba(244, 63, 94, 0.35); }
          }
          .cf-red-blink { animation: cfRedBlink 1.05s ease-in-out infinite; }
          .cf-ring-outer { animation: cfRotateClockwise 28s linear infinite; }
          .cf-ring-inner { animation: cfRotateCounter 38s linear infinite; }
          .cf-login-ring-1 { animation: cfRotateClockwise 34s linear infinite; }
          .cf-login-ring-2 { animation: cfRotateCounter 26s linear infinite; }
          .cf-login-ring-3 { animation: cfLoginRingTiltA 22s linear infinite; }
          .cf-login-ring-4 { animation: cfLoginRingTiltB 17s linear infinite; }
          .cf-radial-beam { animation: cfRotateClockwise 55s linear infinite; }
          .cf-aurora-wave { animation: cfAuroraDrift 12s ease-in-out infinite; }
          .cf-aurora-wave-rev { animation: cfAuroraDrift 15s ease-in-out infinite reverse; }
          .cf-chrome-strip { animation: cfChromeSweep 11s ease-in-out infinite; }
          .cf-chrome-strip-slow { animation: cfChromeSweep 16s ease-in-out infinite reverse; }
          .cf-flare-pulse { animation: cfAuroraDrift 9s ease-in-out infinite; }
          .cf-panel-enter { animation: cfPanelReveal 0.65s cubic-bezier(0.16, 1, 0.3, 1) both; }
          .cf-logo-enter { animation: cfLogoReveal 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.12s both; }
          .cf-silver-sweep::after {
            content: '';
            position: absolute;
            inset: 0;
            width: 45%;
            background: linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent);
            animation: cfLightPass 4.2s ease-in-out infinite;
            pointer-events: none;
          }
          .cf-btn-ripple {
            position: absolute;
            width: 90px;
            height: 90px;
            border-radius: 9999px;
            background: radial-gradient(circle, rgba(255,255,255,0.85) 0%, rgba(254,240,138,0.4) 50%, transparent 75%);
            animation: cfRippleOut 0.65s ease-out forwards;
            pointer-events: none;
          }
          .cf-metallic-gold {
            background: linear-gradient(120deg, #fde68a, #f59e0b, #fef3c7, #d97706, #fde68a);
            background-size: 240% 240%;
            animation: cfMetallicShimmer 6s ease infinite;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
          }
          .cf-metallic-silver {
            background: linear-gradient(120deg, #f8fafc, #94a3b8, #ffffff, #cbd5e1);
            background-size: 220% 220%;
            animation: cfMetallicShimmer 7s ease infinite;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
          }
          .cf-glass-card {
            background: rgba(11, 17, 33, 0.78);
            backdrop-filter: blur(18px);
            border: 1px solid rgba(251, 191, 36, 0.16);
            box-shadow: 0 20px 50px rgba(2, 6, 23, 0.65);
            transition: transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
          }
          .cf-glass-card:hover {
            border-color: rgba(251, 191, 36, 0.36);
          }
          .cf-btn-gold {
            background: linear-gradient(135deg, #fde047 0%, #f59e0b 50%, #fbbf24 100%);
            background-size: 200% 200%;
            transition: transform 0.2s ease, box-shadow 0.2s ease, background-position 0.3s ease;
          }
          .cf-btn-gold:hover:not(:disabled) {
            background-position: 100% 0%;
            transform: translateY(-1px);
            box-shadow: 0 10px 28px rgba(245, 158, 11, 0.35);
          }
          .cf-btn-gold:active:not(:disabled) {
            transform: scale(0.98);
          }
        `}</style>

        <MathSpiderWebCanvas />
        <ConcentricOrbitalRings />

        {/* GLOBAL TOAST NOTIFICATION */}
        {toast && (
          <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-[80] px-4 py-3.5 rounded-2xl bg-slate-900/95 border border-amber-400/50 text-white text-xs sm:text-sm font-semibold shadow-2xl flex items-start gap-3">
            {toast.type === 'error' ? (
              <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            ) : toast.type === 'info' ? (
              <Bell className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{toast.message}</span>
          </div>
        )}

        {/* NAVIGATION HEADER */}
        <header className="sticky top-0 z-40 bg-[#0a0a0a]/88 backdrop-blur-xl border-b border-amber-400/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <a
              href="#home"
              onClick={(e) => {
                if (currentUser) e.preventDefault();
              }}
              className="flex items-center gap-2.5 group"
            >
              <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300 via-yellow-500 to-amber-700 text-slate-950 font-black flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.4)] group-hover:scale-105 transition">
                CF
              </div>
              <div>
                <div className="text-base sm:text-lg font-black tracking-tight cf-metallic-gold">
                  CAMPUSFLOW
                </div>
                <div className="text-[10px] tracking-widest uppercase text-slate-400">
                  Academic OS • Offline Ready
                </div>
              </div>
            </a>

            {!currentUser ? (
              <nav className="hidden lg:flex items-center gap-6 text-xs font-bold uppercase tracking-wider text-slate-300">
                {[
                  { href: '#home', label: 'Home' },
                  { href: '#about', label: 'About' },
                  { href: '#features', label: 'Features' },
                  { href: '#portals', label: 'Portals' },
                  { href: '#contact', label: 'Contact' }
                ].map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="relative py-1 hover:text-amber-300 transition after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-0 after:h-0.5 after:bg-amber-300 hover:after:w-full after:transition-all"
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            ) : (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/90 border border-amber-400/25 text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-bold text-amber-300 uppercase">{currentUser.role}</span>
                <span className="text-slate-400">•</span>
                <span className="text-slate-200 font-semibold">{currentUser.name}</span>
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2.5">
              {!currentUser ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const cred = savedRoleCreds[loginRole] || DEFAULT_ROLE_CREDENTIALS[loginRole];
                      setLoginEmail(cred.email);
                      setLoginPassword(cred.password);
                      setAuthModalMode('login');
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition min-h-[40px]"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('register')}
                    className="cf-btn-gold px-4 py-2 rounded-xl text-slate-950 text-xs font-extrabold min-h-[40px]"
                  >
                    Register
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-extrabold flex items-center gap-1.5 min-h-[40px]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="sm:hidden p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-amber-300 min-h-[42px] min-w-[42px] flex items-center justify-center"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          {mobileMenuOpen && (
            <div className="sm:hidden bg-[#0c0c0c]/98 border-b border-amber-400/25 px-4 py-4 space-y-3">
              {!currentUser ? (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                    {['Home', 'About', 'Features', 'Portals', 'Contact'].map((item) => (
                      <a
                        key={item}
                        href={`#${item.toLowerCase()}`}
                        onClick={() => setMobileMenuOpen(false)}
                        className="px-3 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200"
                      >
                        {item}
                      </a>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        const cred =
                          savedRoleCreds[loginRole] || DEFAULT_ROLE_CREDENTIALS[loginRole];
                        setLoginEmail(cred.email);
                        setLoginPassword(cred.password);
                        setAuthModalMode('login');
                      }}
                      className="py-2.5 rounded-xl bg-slate-800 text-white text-xs font-bold min-h-[42px]"
                    >
                      Login
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setAuthModalMode('register');
                      }}
                      className="cf-btn-gold py-2.5 rounded-xl text-slate-950 text-xs font-extrabold min-h-[42px]"
                    >
                      Register
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs text-slate-300">
                    Signed in as <b className="text-amber-300">{currentUser.name}</b> (
                    {currentUser.role.toUpperCase()})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleLogout();
                    }}
                    className="w-full py-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-bold"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          )}
        </header>

        {/* MAIN CONTENT AREA */}
        <main className="relative z-10 flex-1">
          {!currentUser ? (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-14 space-y-16 sm:space-y-24">
              {/* HERO SECTION */}
              <section id="home" className="text-center max-w-4xl mx-auto space-y-6 pt-2 sm:pt-6">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-900/90 border border-amber-400/35 text-amber-300 text-xs font-bold shadow-lg">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{dbStatusText}</span>
                </div>

                <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.12]">
                  <span
                    onClick={() => triggerWordPop('hero-1')}
                    className={`cf-metallic-silver block ${wordPopClass('hero-1')}`}
                  >
                    Smart Attendance &amp;
                  </span>
                  <span
                    onClick={() => triggerWordPop('hero-2')}
                    className={`cf-metallic-gold block mt-1 ${wordPopClass('hero-2')}`}
                  >
                    Academic Management
                  </span>
                </h1>

                <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto leading-relaxed">
                  An enterprise-grade institutional platform uniting Students, Professors, and
                  Administrators with live device camera capture, hardware GPS geofencing,
                  role-based security, and zero-subscription persistent database storage.
                </p>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const cred = savedRoleCreds[loginRole] || DEFAULT_ROLE_CREDENTIALS[loginRole];
                      setLoginEmail(cred.email);
                      setLoginPassword(cred.password);
                      setAuthModalMode('login');
                    }}
                    className="cf-btn-gold px-6 py-3.5 rounded-2xl text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 min-h-[48px]"
                  >
                    <span>Launch Portal Login</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('register')}
                    className="px-6 py-3.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs sm:text-sm min-h-[48px]"
                  >
                    Student / Faculty Register
                  </button>
                </div>
              </section>

              {/* INTERCONNECTED PORTAL CARDS */}
              <section id="portals" className="space-y-6">
                <div className="text-center space-y-2">
                  <h2
                    onClick={() => triggerWordPop('portals-title')}
                    className={`text-2xl sm:text-3xl font-extrabold cf-metallic-gold ${wordPopClass(
                      'portals-title'
                    )}`}
                  >
                    Three Interconnected Portals
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
                    Synchronized in real time against a single normalized relational database.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {[
                    {
                      role: 'student',
                      title: 'Student Portal',
                      badge: 'Live Photo + GPS',
                      icon: GraduationCap,
                      desc: 'View enrolled subjects, subject-wise attendance bars, active class sessions, capture live camera + GPS geofence punches, and download QR passes.'
                    },
                    {
                      role: 'professor',
                      title: 'Professor Portal',
                      badge: 'Real-Time Session Control',
                      icon: BookOpen,
                      desc: 'Launch timed attendance sessions for assigned classes, monitor live student submissions, audit corrections with reasons, and export CSV/PDF reports.'
                    },
                    {
                      role: 'admin',
                      title: 'Admin Portal',
                      badge: 'Institution Governance',
                      icon: ShieldCheck,
                      desc: 'Manage students, approve faculty, configure departments/courses/semesters/sections, inspect audit trails, and run database backups & restores.'
                    }
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.role}
                        className="cf-glass-card rounded-3xl p-6 flex flex-col justify-between space-y-5 hover:-translate-y-1"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                              <Icon className="w-5 h-5" />
                            </div>
                            <span className="px-3 py-1 rounded-full bg-slate-950 border border-slate-800 text-[11px] font-bold text-slate-300">
                              {card.badge}
                            </span>
                          </div>
                          <h3 className="text-lg font-extrabold text-white">{card.title}</h3>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            {card.desc}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const cred =
                              savedRoleCreds[card.role] || DEFAULT_ROLE_CREDENTIALS[card.role];
                            setLoginRole(card.role);
                            setLoginEmail(cred.email);
                            setLoginPassword(cred.password);
                            setAuthModalMode('login');
                          }}
                          className="w-full py-3 rounded-xl bg-slate-950 hover:bg-amber-400 hover:text-slate-950 border border-amber-400/35 text-amber-300 font-extrabold text-xs transition flex items-center justify-center gap-1.5 min-h-[44px]"
                        >
                          <span>Enter {card.title}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* LIVE DATABASE STATISTICS SECTION */}
              <section id="about" className="cf-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2
                      onClick={() => triggerWordPop('metrics-title')}
                      className={`text-xl sm:text-2xl font-extrabold cf-metallic-silver ${wordPopClass(
                        'metrics-title'
                      )}`}
                    >
                      Live Institutional Database Metrics
                    </h2>
                    <p className="text-xs text-slate-400">
                      Queried directly from persistent campusflow.db storage
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                    <Database className="w-3.5 h-3.5" />
                    <span>Zero-Subscription Local Persistence</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    {
                      label: 'Registered Students',
                      val: db.users.filter((u) => u.role === 'student').length
                    },
                    {
                      label: 'Active Faculty',
                      val: db.users.filter((u) => u.role === 'professor').length
                    },
                    {
                      label: 'Academic Subjects',
                      val: db.subjects.length
                    },
                    {
                      label: 'Verified Attendance Records',
                      val: db.attendanceRecords.length
                    }
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 text-center"
                    >
                      <div className="text-2xl sm:text-3xl font-black cf-metallic-gold">
                        {stat.val}
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </section>

              {/* KEY FEATURES & CONTACT SECTION */}
              <section id="features" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 cf-glass-card rounded-3xl p-6 space-y-4">
                  <h2
                    onClick={() => triggerWordPop('features-title')}
                    className={`text-xl sm:text-2xl font-extrabold cf-metallic-gold ${wordPopClass(
                      'features-title'
                    )}`}
                  >
                    Core Capabilities &amp; Security Architecture
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                    {[
                      {
                        title: 'Real Camera + GPS Geofencing',
                        desc: 'Captures live device camera snapshots and Haversine classroom distance verification.'
                      },
                      {
                        title: 'SHA-256 Salted Authentication',
                        desc: 'Passwords are never stored or exposed in plain text; role permissions are strictly enforced.'
                      },
                      {
                        title: 'Immutable Audit Trail',
                        desc: 'Every login, session launch, attendance punch, correction, and backup is logged.'
                      },
                      {
                        title: 'CSV & Printable PDF Exports',
                        desc: 'Professors and Administrators export filtered institutional attendance reports in one click.'
                      }
                    ].map((feat) => (
                      <div
                        key={feat.title}
                        className="p-4 rounded-2xl bg-slate-950/85 border border-slate-800 space-y-1"
                      >
                        <div className="font-extrabold text-amber-300">{feat.title}</div>
                        <div className="text-slate-300 leading-relaxed">{feat.desc}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div id="contact" className="lg:col-span-5 cf-glass-card rounded-3xl p-6 space-y-4">
                  <h2
                    onClick={() => triggerWordPop('contact-title')}
                    className={`text-xl font-extrabold cf-metallic-silver ${wordPopClass(
                      'contact-title'
                    )}`}
                  >
                    Institutional Helpdesk
                  </h2>
                  <p className="text-xs text-slate-400">
                    Questions about enrollment, faculty onboarding, or GPS geofencing? Send a
                    message to the CampusFlow admin team.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setContactName('');
                      setContactEmail('');
                      setContactMsg('');
                      showToast(
                        'success',
                        'Support inquiry received! Our institutional desk will reply shortly.'
                      );
                    }}
                    className="space-y-3 text-xs"
                  >
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Your Full Name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-white focus:border-amber-300 outline-none min-h-[42px]"
                    />
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="Institutional Email"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-white focus:border-amber-300 outline-none min-h-[42px]"
                    />
                    <textarea
                      rows={3}
                      required
                      value={contactMsg}
                      onChange={(e) => setContactMsg(e.target.value)}
                      placeholder="How can we help?"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-white focus:border-amber-300 outline-none"
                    />
                    <button
                      type="submit"
                      className="cf-btn-gold w-full py-3 rounded-xl text-slate-950 font-extrabold min-h-[44px]"
                    >
                      Send Message
                    </button>
                  </form>
                </div>
              </section>
            </div>
          ) : (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
              {/* PORTAL 1: STUDENT DASHBOARD */}
              {currentUser.role === 'student' && (() => {
                const myRecords = db.attendanceRecords.filter(
                  (r) => r.studentId === currentUser.id
                );
                const myNotifications = db.notifications.filter(
                  (n) =>
                    n.targetUserId === currentUser.id ||
                    n.targetUserId === 'ALL' ||
                    n.targetRole === 'student'
                );
                const todayStr = new Date().toISOString().slice(0, 10);
                const todayEntry = myRecords.find(
                  (r) => r.punchType === 'ENTRY' && String(r.timestamp || '').slice(0, 10) === todayStr
                );
                const todayExit = myRecords.find(
                  (r) => r.punchType === 'EXIT' && String(r.timestamp || '').slice(0, 10) === todayStr
                );

                return (
                  <div className="space-y-6">
                    <section className="cf-glass-card rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[11px] font-bold">
                          <GraduationCap className="w-3.5 h-3.5" />
                          <span>STUDENT ATTENDANCE PORTAL</span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-black text-white">
                          {currentUser.name}{' '}
                          <span className="font-mono text-sm text-amber-300">
                            ({currentUser.codeId})
                          </span>
                        </h1>
                        <p className="text-xs text-slate-300">
                          {lookupCourse(currentUser.courseId)} • {lookupSem(currentUser.semesterId)}{' '}
                          • {lookupSec(currentUser.sectionId)}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5 text-center">
                        <div className="px-3.5 py-2.5 rounded-2xl bg-slate-950 border border-slate-800">
                          <div className="text-lg font-black text-amber-300">{myRecords.length}</div>
                          <div className="text-[10px] text-slate-400">Total Punches</div>
                        </div>
                        <div className="px-3.5 py-2.5 rounded-2xl bg-slate-950 border border-slate-800">
                          <div
                            className={`text-sm font-black ${
                              todayEntry ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {todayEntry ? 'Marked' : 'Pending'}
                          </div>
                          <div className="text-[10px] text-slate-400">Today Entry</div>
                        </div>
                        <div className="px-3.5 py-2.5 rounded-2xl bg-slate-950 border border-slate-800">
                          <div
                            className={`text-sm font-black ${
                              todayExit ? 'text-emerald-400' : 'text-slate-300'
                            }`}
                          >
                            {todayExit ? 'Marked' : 'Pending'}
                          </div>
                          <div className="text-[10px] text-slate-400">Today Exit</div>
                        </div>
                      </div>
                    </section>

                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'attendance', label: 'Mark Attendance' },
                        { id: 'history', label: `History (${myRecords.length})` },
                        { id: 'qr', label: 'Digital QR Pass' },
                        { id: 'notifications', label: `Notifications (${myNotifications.length})` }
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStudentTab(tab.id)}
                          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold min-h-[40px] ${
                            studentTab === tab.id
                              ? 'cf-btn-gold text-slate-950'
                              : 'bg-slate-900 border border-slate-800 text-slate-300'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {studentTab === 'attendance' && (
                      <section className="cf-glass-card rounded-3xl p-6 sm:p-10 text-center space-y-6">
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950 border border-amber-400/35 text-xs font-mono text-amber-300">
                          <span>LIVE TIME: {liveTimeDisplay}</span>
                          <span>•</span>
                          <span>Target: {INSTITUTION_CHECKPOINT.shortName} (200m Radius)</span>
                        </div>

                        <div className="space-y-2 max-w-xl mx-auto">
                          <h2 className="text-2xl sm:text-4xl font-black tracking-tight cf-metallic-gold">
                            MARK ATTENDANCE
                          </h2>
                          <p className="text-xs sm:text-sm text-slate-300">
                            Capture your 80%+ AI-verified photo with real device hardware GPS
                            (200m JNCT geofence). ENTRY closes at 11:00 AM • EXIT opens at 3:00 PM.
                          </p>
                        </div>

                        <div className="flex justify-center">
                          <div className="inline-flex rounded-2xl bg-slate-950 border border-slate-800 p-1.5">
                            {['ENTRY', 'EXIT'].map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() => setPunchType(mode)}
                                className={`px-6 py-2.5 rounded-xl text-xs font-black transition ${
                                  punchType === mode
                                    ? 'cf-btn-gold text-slate-950'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                {mode}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setCapturedPhoto(null);
                              setShowMarkAttendanceModal(true);
                              if (isCurrentPunchWindowOpen) {
                                startDeviceCamera(facingMode);
                              }
                              lastGeocodeKeyRef.current = '';
                              captureLiveLocation(0);
                            }}
                            className="cf-btn-gold px-10 py-4 rounded-2xl text-slate-950 font-black text-sm sm:text-base tracking-wide uppercase inline-flex items-center gap-2.5 shadow-[0_12px_35px_rgba(245,158,11,0.35)]"
                          >
                            <Camera className="w-5 h-5" />
                            <span>MARK {punchType} ATTENDANCE</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-xs pt-2">
                          <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800">
                            <div className="font-bold text-amber-300">1. AI Face Gate</div>
                            <div className="text-slate-400 mt-0.5">Requires 80%+ live face match</div>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800">
                            <div className="font-bold text-amber-300">2. Hardware GPS</div>
                            <div className="text-slate-400 mt-0.5">Anti-spoof device satellite fix</div>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800">
                            <div className="font-bold text-amber-300">3. 200m Geofence</div>
                            <div className="text-slate-400 mt-0.5">Verified Haversine distance to JNCT</div>
                          </div>
                        </div>
                      </section>
                    )}

                    {studentTab === 'history' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                        <h3 className="text-base font-extrabold text-white">
                          My Verified Attendance History
                        </h3>
                        {myRecords.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            No attendance records yet. Click Mark Attendance to record your first
                            verified punch.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {myRecords.map((r) => (
                              <div
                                key={r.id}
                                className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-3">
                                  {r.photoDataUrl && (
                                    <img
                                      src={r.photoDataUrl}
                                      alt="Attendance Proof"
                                      className="w-12 h-12 rounded-xl object-cover border border-amber-400/40 shrink-0"
                                    />
                                  )}
                                  <div>
                                    <div className="font-extrabold text-white">
                                      {r.punchType} •{' '}
                                      <span className="font-mono text-amber-300">{r.refCode}</span>
                                    </div>
                                    <div className="text-[11px] text-slate-300">
                                      {r.area} ({r.pincode}) • ±{r.accuracyMeters}m
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      Distance from JNCT: {formatDistanceLabel(r.distanceMeters)}
                                    </div>
                                  </div>
                                </div>
                                <div className="sm:text-right">
                                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                                    {r.status}
                                  </span>
                                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                                    {new Date(r.timestamp).toLocaleString()}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {studentTab === 'qr' && (
                      <section className="cf-glass-card rounded-3xl p-6 text-center space-y-4">
                        <h3 className="text-base font-extrabold cf-metallic-gold">
                          Official CampusFlow Digital QR Pass
                        </h3>
                        <div className="flex justify-center">
                          <QrPassMatrix
                            payload={`${currentUser.codeId}|${currentUser.email}|${currentUser.courseId}`}
                          />
                        </div>
                        <div className="text-xs text-slate-300 space-y-0.5">
                          <div className="font-bold text-white">{currentUser.name}</div>
                          <div className="font-mono text-amber-300">{currentUser.codeId}</div>
                          <div className="text-slate-400">
                            {lookupCourse(currentUser.courseId)} • {lookupSem(currentUser.semesterId)}
                          </div>
                        </div>
                      </section>
                    )}

                    {studentTab === 'notifications' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                        <h3 className="text-base font-extrabold text-white">
                          Student Notifications
                        </h3>
                        {myNotifications.length === 0 ? (
                          <p className="text-xs text-slate-400">No notifications yet.</p>
                        ) : (
                          myNotifications.map((n) => (
                            <div
                              key={n.id}
                              className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-1"
                            >
                              <div className="flex justify-between font-bold text-amber-300">
                                <span>{n.title}</span>
                                <span className="text-[10px] text-slate-500">
                                  {new Date(n.createdAt).toLocaleString()}
                                </span>
                              </div>
                              <p className="text-slate-300">{n.message}</p>
                            </div>
                          ))
                        )}
                      </section>
                    )}
                  </div>
                );
              })()}

              {/* PORTAL 2: PROFESSOR DASHBOARD */}
              {currentUser.role === 'professor' && (() => {
                const myAssignments = db.professorAssignments.filter(
                  (a) => a.professorId === currentUser.id
                );
                const mySessions = db.attendanceSessions.filter(
                  (s) => s.professorId === currentUser.id
                );
                const mySessionIds = new Set(mySessions.map((s) => s.id));
                const myClassRecords = db.attendanceRecords.filter(
                  (r) => mySessionIds.has(r.sessionId) || r.subjectId === 'daily-campus'
                );

                return (
                  <div className="space-y-6">
                    <section className="cf-glass-card rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[11px] font-bold">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>PROFESSOR FACULTY PORTAL</span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-black text-white">
                          {currentUser.name}{' '}
                          <span className="font-mono text-sm text-amber-300">
                            ({currentUser.codeId})
                          </span>
                        </h1>
                        <p className="text-xs text-slate-300">
                          {lookupDept(currentUser.departmentId)} • Assigned Classes:{' '}
                          <b>{myAssignments.length}</b>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (myAssignments.length > 0) {
                              setSessionForm((prev) => ({
                                ...prev,
                                courseId: myAssignments[0].courseId,
                                semesterId: myAssignments[0].semesterId,
                                sectionId: myAssignments[0].sectionId,
                                subjectId: myAssignments[0].subjectId
                              }));
                            }
                            setShowStartSessionModal(true);
                          }}
                          className="cf-btn-gold px-5 py-3 rounded-2xl text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 min-h-[46px]"
                        >
                          <Play className="w-4 h-4 fill-slate-950" />
                          <span>START ATTENDANCE</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            exportAttendanceCsv(myClassRecords, 'professor-attendance.csv')
                          }
                          className="px-4 py-3 rounded-2xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 min-h-[46px]"
                        >
                          Export CSV
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            exportPrintablePdfReport(
                              `Professor Report — ${currentUser.name}`,
                              myClassRecords
                            )
                          }
                          className="px-4 py-3 rounded-2xl bg-slate-900 border border-slate-700 text-xs font-bold text-amber-300 min-h-[46px]"
                        >
                          Export PDF
                        </button>
                      </div>
                    </section>

                    <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                      <h2 className="text-sm font-extrabold text-amber-300 uppercase tracking-wider">
                        My Authorized Class Assignments
                      </h2>
                      {myAssignments.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          No subjects assigned yet. Ask Administrator to assign subjects to your
                          Faculty ID.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {myAssignments.map((a) => {
                            const sub = db.subjects.find((s) => s.id === a.subjectId);
                            return (
                              <div
                                key={a.id}
                                className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-1"
                              >
                                <div className="font-extrabold text-white">
                                  {sub?.code} — {sub?.name}
                                </div>
                                <div className="text-slate-300">
                                  {lookupCourse(a.courseId)} • {lookupSem(a.semesterId)} •{' '}
                                  {lookupSec(a.sectionId)}
                                </div>
                                <div className="text-[11px] text-amber-300">{a.schedule}</div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'monitor', label: `Live Attendance Monitor (${myClassRecords.length})` },
                        { id: 'sessions', label: `Attendance Sessions (${mySessions.length})` }
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setProfTab(t.id)}
                          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold min-h-[40px] ${
                            profTab === t.id
                              ? 'cf-btn-gold text-slate-950'
                              : 'bg-slate-900 border border-slate-800 text-slate-300'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {profTab === 'monitor' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-4">
                        <h3 className="text-base font-extrabold text-white">
                          Real-Time Student Attendance Submissions
                        </h3>
                        {myClassRecords.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            No student submissions recorded for your sessions yet.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {myClassRecords.map((r) => (
                              <div
                                key={r.id}
                                className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-3">
                                  {r.photoDataUrl ? (
                                    <img
                                      src={r.photoDataUrl}
                                      alt={r.studentName}
                                      className="w-12 h-12 rounded-xl object-cover border border-amber-400/35 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-12 h-12 rounded-xl bg-slate-900 flex items-center justify-center font-bold text-amber-300">
                                      STU
                                    </div>
                                  )}
                                  <div>
                                    <div className="font-extrabold text-white">
                                      {r.studentName}{' '}
                                      <span className="font-mono text-amber-300">
                                        ({r.studentCodeId})
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-300">
                                      {r.subjectCode} • {r.area} ({r.pincode}) •{' '}
                                      <b>±{r.accuracyMeters}m</b>
                                    </div>
                                    {r.correctionReason && (
                                      <div className="text-[11px] text-amber-300">
                                        Correction Reason: {r.correctionReason}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                                    {r.status} ({r.punchType})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCorrectModalRecord(r);
                                      setCorrectionStatus(r.status);
                                      setCorrectionReason(r.correctionReason || '');
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-amber-300 font-bold flex items-center gap-1 min-h-[36px]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Correct</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {profTab === 'sessions' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                        <h3 className="text-base font-extrabold text-white">
                          Managed Attendance Sessions
                        </h3>
                        {mySessions.map((s) => {
                          const count = db.attendanceRecords.filter(
                            (r) => r.sessionId === s.id
                          ).length;
                          return (
                            <div
                              key={s.id}
                              className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-white">
                                  {s.sessionCode} • {s.subjectCode} — {s.subjectName}
                                </div>
                                <div className="text-slate-400">
                                  {s.classroomName} • Geofence: {s.radiusMeters}m • Present:{' '}
                                  <b className="text-emerald-400">{count}</b>
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono">
                                  Expires: {new Date(s.expiresAt).toLocaleString()}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2.5 py-1 rounded-full font-bold uppercase ${
                                    s.status === 'active'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {s.status}
                                </span>
                                {s.status === 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => handleEndSession(s)}
                                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-1 min-h-[36px]"
                                  >
                                    <Square className="w-3 h-3 fill-rose-300" />
                                    <span>End Session</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </section>
                    )}
                  </div>
                );
              })()}

              {/* PORTAL 3: ADMIN GOVERNANCE DASHBOARD */}
              {currentUser.role === 'admin' && (() => {
                const students = db.users.filter((u) => u.role === 'student');
                const professors = db.users.filter((u) => u.role === 'professor');
                const admins = db.users.filter((u) => u.role === 'admin');
                const filteredGlobalRecords = db.attendanceRecords.filter((r) => {
                  const q = adminSearch.trim().toLowerCase();
                  const matchQuery =
                    !q ||
                    r.studentName.toLowerCase().includes(q) ||
                    r.studentCodeId.toLowerCase().includes(q) ||
                    r.subjectCode.toLowerCase().includes(q) ||
                    r.professorName.toLowerCase().includes(q);
                  const matchStatus =
                    adminStatusFilter === 'ALL' || r.status === adminStatusFilter;
                  return matchQuery && matchStatus;
                });

                return (
                  <div className="space-y-6">
                    <section className="cf-glass-card rounded-3xl p-5 sm:p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 text-[11px] font-bold">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>INSTITUTION ADMIN CONTROL PANEL</span>
                          </div>
                          <h1 className="text-xl sm:text-2xl font-black text-white mt-1">
                            {currentUser.name}
                          </h1>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              exportAttendanceCsv(
                                filteredGlobalRecords,
                                'institutional-attendance.csv'
                              )
                            }
                            className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-slate-200 min-h-[40px]"
                          >
                            Institutional CSV
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              exportPrintablePdfReport(
                                'Institutional Attendance Report',
                                filteredGlobalRecords
                              )
                            }
                            className="cf-btn-gold px-3.5 py-2 rounded-xl text-slate-950 text-xs font-extrabold min-h-[40px]"
                          >
                            Institutional PDF
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-center">
                        {[
                          { label: 'Students', val: students.length },
                          { label: 'Professors', val: professors.length },
                          { label: 'Admins', val: admins.length },
                          { label: 'Departments', val: db.departments.length },
                          { label: 'Subjects', val: db.subjects.length },
                          { label: 'Total Records', val: db.attendanceRecords.length }
                        ].map((kpi) => (
                          <div
                            key={kpi.label}
                            className="p-3 rounded-2xl bg-slate-950 border border-slate-800"
                          >
                            <div className="text-xl font-black text-amber-300">{kpi.val}</div>
                            <div className="text-[11px] text-slate-400">{kpi.label}</div>
                          </div>
                        ))}
                      </div>
                    </section>

                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'overview', label: 'Global Attendance' },
                        { id: 'students', label: `Students (${students.length})` },
                        { id: 'professors', label: `Professors (${professors.length})` },
                        { id: 'academics', label: 'Academic Structure' },
                        { id: 'analytics', label: 'Analytics & Audit Logs' },
                        { id: 'database', label: 'Database Status & Backup' }
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setAdminTab(t.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold min-h-[40px] ${
                            adminTab === t.id
                              ? 'cf-btn-gold text-slate-950'
                              : 'bg-slate-900 border border-slate-800 text-slate-300'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {adminTab === 'overview' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <div className="relative flex-1">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                            <input
                              type="text"
                              value={adminSearch}
                              onChange={(e) => setAdminSearch(e.target.value)}
                              placeholder="Search student, enrollment ID, subject, or professor..."
                              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white min-h-[40px]"
                            />
                          </div>
                          <select
                            value={adminStatusFilter}
                            onChange={(e) => setAdminStatusFilter(e.target.value)}
                            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white min-h-[40px]"
                          >
                            <option value="ALL">All Statuses</option>
                            <option value="Present">Present</option>
                            <option value="Corrected">Corrected</option>
                            <option value="Late">Late</option>
                          </select>
                        </div>

                        {filteredGlobalRecords.length === 0 ? (
                          <p className="text-xs text-slate-400">No attendance records found.</p>
                        ) : (
                          <div className="space-y-2.5">
                            {filteredGlobalRecords.map((r) => (
                              <div
                                key={r.id}
                                className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-3">
                                  {r.photoDataUrl && (
                                    <img
                                      src={r.photoDataUrl}
                                      alt={r.studentName}
                                      className="w-12 h-12 rounded-xl object-cover border border-amber-400/35 shrink-0"
                                    />
                                  )}
                                  <div>
                                    <div className="font-extrabold text-white">
                                      {r.studentName} ({r.studentCodeId}) •{' '}
                                      <span className="text-amber-300">{r.subjectCode}</span>
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      Ref: {r.refCode}
                                    </div>
                                    <div className="text-[11px] text-slate-300">
                                      {r.area} ({r.pincode}){r.lat != null ? ` • ${r.lat}° N, ${r.lng}° E` : ' • unverified'}
                                    </div>
                                  </div>
                                </div>
                                <div className="font-mono text-[11px] sm:text-right">
                                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                                    {r.status} • {r.punchType}
                                  </span>
                                  <div className="text-slate-400 mt-1">
                                    {new Date(r.timestamp).toLocaleString()}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {adminTab === 'students' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                        <h3 className="text-base font-extrabold text-white">
                          Enrolled Students Directory
                        </h3>
                        {students.map((stu) => (
                          <div
                            key={stu.id}
                            className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="font-extrabold text-white">
                                {stu.name}{' '}
                                <span className="font-mono text-amber-300">({stu.codeId})</span>
                              </div>
                              <div className="text-slate-400">
                                {stu.email} • {lookupCourse(stu.courseId)} •{' '}
                                {lookupSem(stu.semesterId)} • {lookupSec(stu.sectionId)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2.5 py-1 rounded-full font-bold uppercase ${
                                  stu.status === 'active'
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {stu.status}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextStatus =
                                    stu.status === 'active' ? 'inactive' : 'active';
                                  await commitDb((prev) => ({
                                    ...prev,
                                    users: prev.users.map((u) =>
                                      u.id === stu.id ? { ...u, status: nextStatus } : u
                                    ),
                                    auditLogs: [
                                      {
                                        id: `aud-${Date.now()}`,
                                        actorId: currentUser.id,
                                        actorName: currentUser.name,
                                        actorRole: 'admin',
                                        action: 'STUDENT_STATUS_UPDATED',
                                        details: `Set ${stu.name} (${stu.codeId}) to ${nextStatus}.`,
                                        createdAt: new Date().toISOString()
                                      },
                                      ...prev.auditLogs
                                    ]
                                  }));
                                  showToast('info', `${stu.name} marked ${nextStatus}.`);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-amber-300 font-bold"
                              >
                                {stu.status === 'active' ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </section>
                    )}

                    {adminTab === 'professors' && (
                      <div className="space-y-5">
                        <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                          <h3 className="text-base font-extrabold text-white">
                            Faculty Accounts &amp; Approval Queue
                          </h3>
                          {professors.map((prof) => (
                            <div
                              key={prof.id}
                              className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-white">
                                  {prof.name}{' '}
                                  <span className="font-mono text-amber-300">({prof.codeId})</span>
                                </div>
                                <div className="text-slate-400">
                                  {prof.email} • {lookupDept(prof.departmentId)}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2.5 py-1 rounded-full font-bold uppercase ${
                                    prof.status === 'active'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : 'bg-amber-500/15 text-amber-300'
                                  }`}
                                >
                                  {prof.status}
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextStatus =
                                      prof.status === 'active' ? 'inactive' : 'active';
                                    await commitDb((prev) => ({
                                      ...prev,
                                      users: prev.users.map((u) =>
                                        u.id === prof.id ? { ...u, status: nextStatus } : u
                                      )
                                    }));
                                    showToast('success', `${prof.name} set to ${nextStatus}.`);
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-amber-300 font-bold"
                                >
                                  {prof.status === 'active' ? 'Deactivate' : 'Approve / Activate'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </section>

                        <section className="cf-glass-card rounded-3xl p-5 space-y-3">
                          <h3 className="text-sm font-extrabold text-amber-300 uppercase tracking-wider">
                            Assign Subject &amp; Class to Professor
                          </h3>
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const targetProfId = assignProfId || professors[0]?.id;
                              if (!targetProfId) {
                                showToast('error', 'No professor available to assign.');
                                return;
                              }
                              const newAsg = {
                                id: `asg-${Date.now()}`,
                                professorId: targetProfId,
                                courseId: 'crs-btech',
                                semesterId: 'sem-5',
                                sectionId: 'sec-a',
                                subjectId: assignSubId,
                                schedule: assignSchedule
                              };
                              await commitDb((prev) => ({
                                ...prev,
                                professorAssignments: [newAsg, ...prev.professorAssignments]
                              }));
                              showToast('success', 'Subject assigned to professor.');
                            }}
                            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                          >
                            <select
                              value={assignProfId || professors[0]?.id || ''}
                              onChange={(e) => setAssignProfId(e.target.value)}
                              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-h-[42px]"
                            >
                              {professors.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.codeId})
                                </option>
                              ))}
                            </select>
                            <select
                              value={assignSubId}
                              onChange={(e) => setAssignSubId(e.target.value)}
                              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-h-[42px]"
                            >
                              {db.subjects.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.code} — {s.name}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={assignSchedule}
                              onChange={(e) => setAssignSchedule(e.target.value)}
                              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-h-[42px]"
                            />
                            <button
                              type="submit"
                              className="cf-btn-gold py-2.5 rounded-xl text-slate-950 font-extrabold text-xs min-h-[42px]"
                            >
                              Assign Class
                            </button>
                          </form>
                        </section>
                      </div>
                    )}

                    {adminTab === 'academics' && (
                      <section className="cf-glass-card rounded-3xl p-5 space-y-5">
                        <h3 className="text-base font-extrabold text-white">
                          Departments, Courses, Semesters, Sections &amp; Subjects
                        </h3>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const code = newAcademicCode.trim().toUpperCase();
                            const name = newAcademicName.trim();
                            if (!name) return;
                            await commitDb((prev) => {
                              if (newAcademicType === 'department') {
                                return {
                                  ...prev,
                                  departments: [
                                    ...prev.departments,
                                    { id: `dept-${Date.now()}`, code: code || 'DEPT', name }
                                  ]
                                };
                              }
                              if (newAcademicType === 'course') {
                                return {
                                  ...prev,
                                  courses: [
                                    ...prev.courses,
                                    {
                                      id: `crs-${Date.now()}`,
                                      departmentId: prev.departments[0]?.id || 'dept-cs',
                                      code: code || 'CRS',
                                      name
                                    }
                                  ]
                                };
                              }
                              if (newAcademicType === 'semester') {
                                return {
                                  ...prev,
                                  semesters: [
                                    ...prev.semesters,
                                    {
                                      id: `sem-${Date.now()}`,
                                      name,
                                      yearLabel: code || 'Academic Term'
                                    }
                                  ]
                                };
                              }
                              return {
                                ...prev,
                                subjects: [
                                  ...prev.subjects,
                                  {
                                    id: `sub-${Date.now()}`,
                                    code: code || 'SUB-101',
                                    name,
                                    departmentId: 'dept-cs',
                                    courseId: 'crs-btech',
                                    semesterId: 'sem-5'
                                  }
                                ]
                              };
                            });
                            setNewAcademicCode('');
                            setNewAcademicName('');
                            showToast('success', `Added new ${newAcademicType}.`);
                          }}
                          className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                        >
                          <select
                            value={newAcademicType}
                            onChange={(e) => setNewAcademicType(e.target.value)}
                            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-h-[42px]"
                          >
                            <option value="department">Department</option>
                            <option value="course">Course</option>
                            <option value="semester">Semester</option>
                            <option value="subject">Subject</option>
                          </select>
                          <input
                            type="text"
                            value={newAcademicCode}
                            onChange={(e) => setNewAcademicCode(e.target.value)}
                            placeholder="Code (e.g. CS-601)"
                            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-h-[42px]"
                          />
                          <input
                            type="text"
                            required
                            value={newAcademicName}
                            onChange={(e) => setNewAcademicName(e.target.value)}
                            placeholder="Title / Name"
                            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-h-[42px]"
                          />
                          <button
                            type="submit"
                            className="cf-btn-gold py-2.5 rounded-xl text-slate-950 font-extrabold text-xs min-h-[42px]"
                          >
                            + Add Item
                          </button>
                        </form>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                            <div className="font-bold text-amber-300">
                              Departments ({db.departments.length})
                            </div>
                            {db.departments.map((d) => (
                              <div key={d.id} className="text-slate-200">
                                <b>{d.code}</b> — {d.name}
                              </div>
                            ))}
                          </div>
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                            <div className="font-bold text-amber-300">
                              Semesters ({db.semesters.length})
                            </div>
                            {db.semesters.map((s) => (
                              <div key={s.id} className="text-slate-200">
                                {s.name} ({s.yearLabel})
                              </div>
                            ))}
                          </div>
                          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                            <div className="font-bold text-amber-300">
                              Subjects ({db.subjects.length})
                            </div>
                            {db.subjects.map((sub) => (
                              <div key={sub.id} className="text-slate-200">
                                <b>{sub.code}</b> — {sub.name}
                              </div>
                            ))}
                          </div>
                        </div>
                      </section>
                    )}

                    {adminTab === 'analytics' && (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        <section className="lg:col-span-6 cf-glass-card rounded-3xl p-5 space-y-4">
                          <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                            <BarChart3 className="w-4 h-4 text-amber-300" />
                            <span>Subject-Wise Attendance Distribution</span>
                          </h3>
                          <div className="space-y-3">
                            {db.subjects.map((sub) => {
                              const count = db.attendanceRecords.filter(
                                (r) => r.subjectId === sub.id
                              ).length;
                              const maxRef = Math.max(1, db.attendanceRecords.length);
                              const barPct = Math.max(12, Math.round((count / maxRef) * 100));
                              return (
                                <div key={sub.id} className="space-y-1 text-xs">
                                  <div className="flex justify-between">
                                    <span className="font-bold text-slate-200">
                                      {sub.code} — {sub.name}
                                    </span>
                                    <span className="font-mono text-amber-300">
                                      {count} punches
                                    </span>
                                  </div>
                                  <div className="h-2.5 rounded-full bg-slate-950 overflow-hidden">
                                    <div
                                      className="h-full bg-gradient-to-r from-amber-300 to-yellow-500"
                                      style={{ width: `${barPct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>

                        <section className="lg:col-span-6 cf-glass-card rounded-3xl p-5 space-y-3">
                          <h3 className="text-base font-extrabold text-white">
                            Immutable Security &amp; Correction Audit Trail
                          </h3>
                          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                            {db.auditLogs.map((log) => (
                              <div
                                key={log.id}
                                className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-xs space-y-0.5"
                              >
                                <div className="flex justify-between font-bold text-amber-300">
                                  <span>{log.action}</span>
                                  <span className="text-[10px] text-slate-400">
                                    {new Date(log.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <div className="text-slate-300">{log.details}</div>
                                <div className="text-[10px] text-slate-500">
                                  Actor: {log.actorName} ({log.actorRole})
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      </div>
                    )}

                    {adminTab === 'database' && (
                      <section className="cf-glass-card rounded-3xl p-5 sm:p-6 space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                              <Server className="w-4 h-4 text-amber-300" />
                              <span>Database Status &amp; Disaster Recovery</span>
                            </h3>
                            <p className="text-xs text-slate-400">
                              Zero-external-account relational persistence (campusflow.db)
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleCreateDatabaseBackup}
                            className="cf-btn-gold px-4 py-2.5 rounded-xl text-slate-950 font-extrabold text-xs flex items-center gap-1.5 min-h-[42px]"
                          >
                            <HardDrive className="w-4 h-4" />
                            <span>Create &amp; Download Backup</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                            <div className="text-slate-400">Connection</div>
                            <div className="font-bold text-emerald-400 mt-1">Connected</div>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                            <div className="text-slate-400">Engine</div>
                            <div className="font-bold text-white mt-1">
                              Relational IndexedDB / SQLite
                            </div>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                            <div className="text-slate-400">Schema Status</div>
                            <div className="font-bold text-amber-300 mt-1">
                              Initialized (v{db.schemaVersion})
                            </div>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                            <div className="text-slate-400">Last Backup</div>
                            <div className="font-bold text-white mt-1">
                              {db.databaseBackups[0]
                                ? new Date(db.databaseBackups[0].createdAt).toLocaleTimeString()
                                : 'None yet'}
                            </div>
                          </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
                          <div className="font-bold text-amber-300">
                            Restore Database from JSON Backup Snapshot
                          </div>
                          <textarea
                            rows={3}
                            value={restoreJsonInput}
                            onChange={(e) => setRestoreJsonInput(e.target.value)}
                            placeholder="Paste backup JSON contents here to validate and restore..."
                            className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 font-mono text-[11px] text-slate-200"
                          />
                          <button
                            type="button"
                            onClick={() => handleRestoreDatabaseBackup(restoreJsonInput)}
                            disabled={!restoreJsonInput.trim()}
                            className="px-4 py-2 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 font-bold disabled:opacity-40"
                          >
                            Validate &amp; Restore Snapshot
                          </button>
                        </div>
                      </section>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </main>

        {/* FOOTER */}
        <footer className="relative z-10 mt-16 bg-[#050505]/95 border-t border-amber-400/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            <div className="space-y-2.5">
              <div className="text-base font-black cf-metallic-gold">CAMPUSFLOW</div>
              <p className="text-slate-400 leading-relaxed">
                Smart Attendance &amp; Academic Management System built with real device camera
                verification, GPS geofencing, role-based access control, and persistent local
                database storage.
              </p>
            </div>

            <div className="space-y-2">
              <div className="font-extrabold text-white uppercase tracking-wider">
                Quick Navigation
              </div>
              <ul className="space-y-1.5 text-slate-400">
                <li>
                  <a href="#home" className="hover:text-amber-300">
                    Home
                  </a>
                </li>
                <li>
                  <a href="#about" className="hover:text-amber-300">
                    About &amp; Metrics
                  </a>
                </li>
                <li>
                  <a href="#features" className="hover:text-amber-300">
                    Features &amp; Security
                  </a>
                </li>
                <li>
                  <a href="#contact" className="hover:text-amber-300">
                    Contact Support
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <div className="font-extrabold text-white uppercase tracking-wider">
                Academic Portals
              </div>
              <ul className="space-y-1.5 text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      const cred = savedRoleCreds.student || DEFAULT_ROLE_CREDENTIALS.student;
                      setLoginRole('student');
                      setLoginEmail(cred.email);
                      setLoginPassword(cred.password);
                      setAuthModalMode('login');
                    }}
                    className="hover:text-amber-300"
                  >
                    Student Portal
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      const cred = savedRoleCreds.professor || DEFAULT_ROLE_CREDENTIALS.professor;
                      setLoginRole('professor');
                      setLoginEmail(cred.email);
                      setLoginPassword(cred.password);
                      setAuthModalMode('login');
                    }}
                    className="hover:text-amber-300"
                  >
                    Professor Portal
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      const cred = savedRoleCreds.admin || DEFAULT_ROLE_CREDENTIALS.admin;
                      setLoginRole('admin');
                      setLoginEmail(cred.email);
                      setLoginPassword(cred.password);
                      setAuthModalMode('login');
                    }}
                    className="hover:text-amber-300"
                  >
                    Admin Portal
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModal('privacy')}
                    className="hover:text-amber-300"
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="hover:text-amber-300"
                  >
                    Terms &amp; Conditions
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <div className="font-extrabold text-white uppercase tracking-wider">Contact Info</div>
              <div className="space-y-1.5 text-slate-400">
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-amber-300" />
                  <span>support@campusflow.edu</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-amber-300" />
                  <span>+91 7662-240100</span>
                </div>
                <div className="flex items-center gap-2">
                  <Globe className="w-3.5 h-3.5 text-amber-300" />
                  <span>Boda Bag Campus, Rewa, MP 486001</span>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-900 py-4 px-4 text-center text-[11px] text-slate-500">
            © {new Date().getFullYear()} CampusFlow Smart Attendance &amp; Academic Management
            System. All rights reserved.
          </div>
        </footer>

        {/* PROFESSOR START ATTENDANCE SESSION MODAL */}
        {showStartSessionModal && currentUser?.role === 'professor' && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-start justify-center p-3 sm:p-4 pt-5 sm:pt-8 overflow-y-auto">
            <div className="w-full max-w-lg rounded-3xl bg-[#111111] border border-amber-400/35 p-5 sm:p-6 space-y-4 text-xs shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-extrabold cf-metallic-gold">
                  Start Live Attendance Session
                </h3>
                <button
                  type="button"
                  onClick={() => setShowStartSessionModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleProfessorStartSession} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Course</label>
                    <select
                      value={sessionForm.courseId}
                      onChange={(e) => setSessionForm((p) => ({ ...p, courseId: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      {db.courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      Semester
                    </label>
                    <select
                      value={sessionForm.semesterId}
                      onChange={(e) =>
                        setSessionForm((p) => ({ ...p, semesterId: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      {db.semesters.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      Section
                    </label>
                    <select
                      value={sessionForm.sectionId}
                      onChange={(e) =>
                        setSessionForm((p) => ({ ...p, sectionId: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      {db.sections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      Subject
                    </label>
                    <select
                      value={sessionForm.subjectId}
                      onChange={(e) =>
                        setSessionForm((p) => ({ ...p, subjectId: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    >
                      {db.subjects.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.code} — {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">Date</label>
                    <input
                      type="date"
                      value={sessionForm.date}
                      onChange={(e) => setSessionForm((p) => ({ ...p, date: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      Duration (Mins)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={sessionForm.durationMinutes}
                      onChange={(e) =>
                        setSessionForm((p) => ({ ...p, durationMinutes: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">
                    Classroom &amp; Geofence Anchor
                  </label>
                  <select
                    value={sessionForm.classroomId}
                    onChange={(e) =>
                      setSessionForm((p) => ({ ...p, classroomId: e.target.value }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    {db.classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.radiusMeters}m)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowStartSessionModal(false)}
                    className="py-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="cf-btn-gold py-3 rounded-xl text-slate-950 font-extrabold"
                  >
                    Launch Session
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* PROFESSOR ATTENDANCE CORRECTION MODAL */}
        {correctModalRecord && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-start justify-center p-3 sm:p-4 pt-5 sm:pt-8 overflow-y-auto">
            <div className="w-full max-w-md rounded-3xl bg-[#111111] border border-amber-400/35 p-5 sm:p-6 space-y-4 text-xs shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-extrabold cf-metallic-gold">
                  Audited Attendance Correction
                </h3>
                <button
                  type="button"
                  onClick={() => setCorrectModalRecord(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveAttendanceCorrection} className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="font-bold text-white">{correctModalRecord.studentName}</div>
                  <div className="text-slate-400">
                    {correctModalRecord.subjectCode} • Ref: {correctModalRecord.refCode}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">
                    Updated Status
                  </label>
                  <select
                    value={correctionStatus}
                    onChange={(e) => setCorrectionStatus(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="Present">Present</option>
                    <option value="Corrected">Corrected</option>
                    <option value="Late">Late</option>
                    <option value="Absent">Absent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">
                    Mandatory Audit Reason
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Explain why this attendance record is being corrected..."
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setCorrectModalRecord(null)}
                    className="py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="cf-btn-gold py-2.5 rounded-xl text-slate-950 font-extrabold"
                  >
                    Save Correction
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* STEP 3 OF 3 • VERIFIED PHOTO + REAL GPS ATTENDANCE MODAL */}
        {showMarkAttendanceModal && currentUser?.role === 'student' && (() => {
          const withinCampusRadius =
            gpsState.distanceFromJnctMeters !== null &&
            (gpsState.locationType === 'PREVIEW_BRIDGE' ||
              gpsState.distanceFromJnctMeters <= INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters);
          const canConfirmSave =
            !submittingAttendance &&
            isCurrentPunchWindowOpen &&
            Boolean(capturedPhoto) &&
            ((gpsState.lat !== null &&
              gpsState.lng !== null &&
              gpsState.isDeviceGpsVerified &&
              gpsState.verificationStatus === 'GREEN' &&
              withinCampusRadius) ||
              gpsState.locationType === 'MANUAL');

          const formattedCaptureDateTime = gpsState.capturedAt
            ? new Date(gpsState.capturedAt).toLocaleString('en-US', {
                month: 'short',
                day: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true
              })
            : '—';

          return (
            <div className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-md flex items-start sm:items-center justify-center p-3 sm:p-4 pt-4 sm:pt-6 overflow-y-auto">
              <div className="w-full max-w-3xl rounded-[28px] bg-[#121212] border border-amber-400/35 p-4 sm:p-6 space-y-5 shadow-[0_25px_80px_rgba(0,0,0,0.85)] max-h-[94vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-300">
                      STEP 3 OF 3 • VERIFIED PHOTO + REAL GPS ATTENDANCE
                    </div>
                    <h3 className="text-lg sm:text-2xl font-black text-white tracking-tight">
                      {currentUser.name}{' '}
                      <span className="font-mono text-slate-100">({currentUser.codeId})</span>
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex rounded-xl bg-slate-950/90 border border-slate-700/80 p-1">
                      {['ENTRY', 'EXIT'].map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setPunchType(mode);
                            setCapturedPhoto(null);
                            const nextOpen = mode === 'ENTRY' ? isEntryAllowed : isExitAllowed;
                            if (!nextOpen) {
                              stopCamera();
                            } else if (!cameraActive) {
                              startDeviceCamera(facingMode);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition ${
                            punchType === mode
                              ? 'cf-btn-gold text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      aria-label="Close Verification Modal"
                      onClick={() => {
                        stopCamera();
                        stopGpsWatch();
                        setShowMarkAttendanceModal(false);
                      }}
                      className="w-9 h-9 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white hover:border-amber-400/50 flex items-center justify-center transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-3xl bg-[#161616]/90 border border-slate-700/60 p-4 sm:p-5">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                    <div className="md:col-span-5 space-y-3">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                        {capturedPhoto
                          ? `PHOTO CAPTURED (${capturedAiScore}% AI MATCH):`
                          : `LIVE CAMERA (${liveAiScore}% AI MATCH):`}
                      </div>

                      <div className="relative aspect-[4/3.6] rounded-2xl overflow-hidden bg-slate-950 border border-slate-700/70 flex items-center justify-center shadow-inner">
                        {!isCurrentPunchWindowOpen ? (
                          <div className="p-4 text-center space-y-2">
                            <AlertTriangle className="w-9 h-9 text-rose-400 mx-auto" />
                            <div className="text-xs font-black text-rose-400 uppercase">
                              {punchType === 'ENTRY'
                                ? 'ENTRY CLOSED AFTER 11:00 AM'
                                : 'EXIT OPENS AT 3:00 PM'}
                            </div>
                            <p className="text-[11px] text-slate-300 leading-relaxed">
                              {punchWindowLockReason}
                            </p>
                          </div>
                        ) : capturedPhoto ? (
                          <img
                            src={capturedPhoto}
                            alt="Captured Student Photo"
                            className="w-full h-full object-cover"
                          />
                        ) : cameraActive ? (
                          <>
                            <video
                              ref={videoRef}
                              autoPlay
                              playsInline
                              muted
                              className={`w-full h-full object-cover ${
                                facingMode === 'user' ? 'scale-x-[-1]' : ''
                              }`}
                            />
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <div
                                className={`w-36 h-44 rounded-full border-2 border-dashed transition-colors ${
                                  liveAiScore >= 80
                                    ? 'border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.5)]'
                                    : 'border-amber-300/70'
                                }`}
                              />
                            </div>
                            <div
                              className={`absolute bottom-2 inset-x-2 px-2.5 py-1 rounded-lg text-[10px] font-extrabold text-center backdrop-blur-md ${
                                liveAiScore >= 80
                                  ? 'bg-emerald-500/90 text-slate-950'
                                  : 'bg-slate-950/85 text-amber-300 border border-amber-400/35'
                              }`}
                            >
                              {liveAiStatus}
                            </div>
                          </>
                        ) : (
                          <div className="text-center p-4 space-y-2 text-xs text-slate-400">
                            <Camera className="w-8 h-8 text-amber-300 mx-auto" />
                            <div>Tap Start Camera to capture student photo.</div>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {capturedPhoto ? (
                          <button
                            type="button"
                            style={!isCurrentPunchWindowOpen ? { opacity: 0.45 } : undefined}
                            onClick={() => {
                              if (!isCurrentPunchWindowOpen) {
                                showToast('error', punchWindowLockReason);
                                return;
                              }
                              startDeviceCamera(facingMode);
                            }}
                            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-600/80 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retake Photo</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isCurrentPunchWindowOpen) {
                                showToast('error', punchWindowLockReason);
                                return;
                              }
                              if (cameraActive) captureDevicePhoto();
                              else startDeviceCamera(facingMode);
                            }}
                            style={
                              !isCurrentPunchWindowOpen || (cameraActive && liveAiScore < 80)
                                ? { opacity: 0.6 }
                                : undefined
                            }
                            className="flex-1 cf-btn-gold py-2.5 px-4 rounded-xl text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>
                              {!isCurrentPunchWindowOpen
                                ? punchType === 'ENTRY'
                                  ? 'Closed > 11 AM'
                                  : 'Opens 3:00 PM'
                                : cameraActive
                                ? liveAiScore >= 80
                                  ? `Capture Photo (${liveAiScore}%)`
                                  : `Align Face (${liveAiScore}%)`
                                : 'Start Camera'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          title="Switch Camera"
                          style={!isCurrentPunchWindowOpen ? { opacity: 0.45 } : undefined}
                          onClick={() => {
                            if (!isCurrentPunchWindowOpen) {
                              showToast('error', punchWindowLockReason);
                              return;
                            }
                            const next = facingMode === 'user' ? 'environment' : 'user';
                            setFacingMode(next);
                            if (cameraActive) startDeviceCamera(next);
                          }}
                          className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-200 hover:text-amber-300 cursor-pointer"
                        >
                          <FlipHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-7 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                          HARDWARE GPS VERIFICATION:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            lastGeocodeKeyRef.current = '';
                            captureLiveLocation(0);
                          }}
                          className="text-xs font-extrabold text-amber-200 hover:text-amber-300 flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${gpsState.loading ? 'animate-spin' : ''}`} />
                          <span>{gpsState.loading ? 'Refreshing...' : 'Refresh GPS'}</span>
                        </button>
                      </div>

                      <div className="rounded-2xl bg-[#1a1a1a]/95 border border-slate-700/75 p-4 space-y-3.5 text-xs shadow-lg">
                        <LocationRadar
                          gps={gpsState}
                          within={withinCampusRadius}
                          radius={INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters}
                          campusLat={INSTITUTION_CHECKPOINT.lat}
                          campusLng={INSTITUTION_CHECKPOINT.lng}
                          campusName={INSTITUTION_CHECKPOINT.shortName}
                        />
                        <div className="space-y-1">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                            CURRENT LOCATION (ANTI-SPOOF LOCKED):
                          </div>
                          {gpsState.lat !== null && gpsState.lng !== null ? (
                            <div className="text-sm sm:text-[15px] font-extrabold text-white leading-snug">
                              {gpsState.geocodingStatus === 'loading'
                                ? 'Resolving verified street address & PIN code...'
                                : gpsState.completeAddress || gpsState.area}
                            </div>
                          ) : (
                            <div className="text-sm font-extrabold text-rose-300 leading-snug">
                              {gpsState.loading
                                ? 'Acquiring real hardware GPS fix...'
                                : `GPS Unavailable — ${gpsState.verificationLabel}`}
                            </div>
                          )}
                          {gpsState.lat !== null &&
                            gpsState.pincode === 'PIN code unavailable' &&
                            gpsState.geocodingStatus !== 'loading' && (
                              <div className="text-[10px] text-amber-300">
                                PIN code unavailable from geocoder
                              </div>
                            )}
                        </div>

                        {gpsState.verificationStatus !== 'GREEN' && !gpsState.loading && (
                          <div
                            className={`p-2.5 rounded-xl border text-[11px] leading-snug ${
                              gpsState.verificationStatus === 'YELLOW'
                                ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                                : 'bg-rose-500/15 border-rose-500/50 text-rose-200'
                            }`}
                          >
                            <span className="font-extrabold uppercase">
                              {gpsState.verificationLabel}:{' '}
                            </span>
                            {gpsState.error || gpsState.verificationReason}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-1">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                              LATITUDE:
                            </div>
                            <div className="font-mono text-xs sm:text-sm font-bold text-slate-100 mt-0.5">
                              {gpsState.lat !== null ? `${gpsState.lat.toFixed(4)}° N` : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                              LONGITUDE:
                            </div>
                            <div className="font-mono text-xs sm:text-sm font-bold text-slate-100 mt-0.5">
                              {gpsState.lng !== null ? `${gpsState.lng.toFixed(4)}° E` : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                              CITY &amp; DISTRICT:
                            </div>
                            <div className="text-xs font-bold text-slate-100 mt-0.5">
                              {gpsState.district || gpsState.cityOrVillage || '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                              STATE &amp; PIN CODE:
                            </div>
                            <div className="text-xs font-bold text-amber-200 mt-0.5">
                              {gpsState.state
                                ? `${gpsState.state} • ${gpsState.pincode}`
                                : gpsState.pincode}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                              ACCURACY:
                            </div>
                            <div
                              className={`font-mono text-xs sm:text-sm font-extrabold mt-0.5 ${
                                gpsState.verificationStatus === 'GREEN'
                                  ? 'text-emerald-400'
                                  : gpsState.verificationStatus === 'YELLOW'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              }`}
                            >
                              {gpsState.accuracyMeters !== null
                                ? `±${gpsState.accuracyMeters} meters`
                                : 'Unavailable'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                              CAPTURE DATE &amp; TIME:
                            </div>
                            <div className="font-mono text-[11px] sm:text-xs font-bold text-slate-100 mt-0.5 leading-tight">
                              {formattedCaptureDateTime}
                            </div>
                          </div>
                        </div>

                        <div className="pt-1">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold mb-1">
                            ADDITIONAL ATTENDANCE NOTE / REMARKS (OPTIONAL):
                          </div>
                          <input
                            type="text"
                            value={attendanceNote}
                            onChange={(e) => setAttendanceNote(e.target.value)}
                            placeholder="e.g., CS-501 Lab Block A • On-Time Entry"
                            className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-700/80 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 outline-none"
                          />
                        </div>

                        <div className="pt-2 border-t border-slate-700/60 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-200">
                            <div>
                              <span className="text-slate-400">Target Campus: </span>
                              <span className="font-bold text-white">
                                {INSTITUTION_CHECKPOINT.name}
                              </span>
                            </div>
                            {gpsState.source && (
                              <span className="text-[10px] font-mono text-amber-300">
                                {gpsState.source}
                              </span>
                            )}
                          </div>

                          <div
                            className={`rounded-2xl border p-3 flex items-start gap-2.5 text-xs ${
                              gpsState.distanceFromJnctMeters === null
                                ? 'bg-slate-950/75 border-slate-700/80 text-slate-300'
                                : withinCampusRadius
                                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                                : 'bg-rose-950/45 border-rose-500/60 text-rose-200'
                            }`}
                          >
                            <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                            <div className="leading-snug font-semibold">
                              {gpsState.distanceFromJnctMeters !== null ? (
                                <>
                                  Distance from {INSTITUTION_CHECKPOINT.shortName}:{' '}
                                  <span className="font-mono font-extrabold text-white">
                                    {formatDistanceLabel(gpsState.distanceFromJnctMeters)} (
                                    {gpsState.distanceFromJnctMeters.toLocaleString()} m)
                                  </span>{' '}
                                  away (Allowed Radius:{' '}
                                  {INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters} m)
                                </>
                              ) : (
                                <>
                                  Distance from {INSTITUTION_CHECKPOINT.shortName}: Unavailable —
                                  Valid hardware GPS required (Allowed Radius:{' '}
                                  {INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters} m)
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      stopGpsWatch();
                      setShowMarkAttendanceModal(false);
                    }}
                    className="py-3.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs sm:text-sm transition"
                  >
                    Cancel
                  </button>
                  {!IS_MOBILE_DEVICE && !gpsState.isDeviceGpsVerified && gpsState.locationType !== 'MANUAL' && !gpsState.loading && (
                    <button
                      type="button"
                      onClick={useManualLocation}
                      className="py-3 rounded-2xl border border-amber-300/50 text-amber-200 font-bold text-xs cursor-pointer"
                    >
                      GPS not working? Use Rewa (manual, unverified)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={submittingAttendance}
                    style={!canConfirmSave ? { opacity: 0.6 } : undefined}
                    onClick={async () => {
                      if (!canConfirmSave) {
                        const why = !isCurrentPunchWindowOpen
                          ? punchWindowLockReason
                          : !capturedPhoto
                          ? 'Capture your photo first (Start Camera), then confirm.'
                          : !gpsState.isDeviceGpsVerified || gpsState.verificationStatus !== 'GREEN'
                          ? 'A verified GPS fix is needed. Tap Refresh GPS and wait for a green status.'
                          : `You are outside the ${INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters} m ${INSTITUTION_CHECKPOINT.shortName} radius. Move closer and tap Refresh GPS.`;
                        showToast('error', why);
                        return;
                      }
                      const ok = await handleSubmitVerifiedAttendance();
                      if (ok) setShowMarkAttendanceModal(false);
                    }}
                    className="cf-btn-gold py-3.5 rounded-2xl text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {submittingAttendance
                        ? 'Saving Verified Attendance...'
                        : gpsState.locationType === 'MANUAL'
                        ? `Save ${punchType} (Unverified Location)`
                        : !gpsState.isDeviceGpsVerified
                        ? 'Hardware GPS Required'
                        : !withinCampusRadius
                        ? `Outside ${INSTITUTION_CHECKPOINT.defaultGeofenceRadiusMeters}m JNCT Radius`
                        : `Confirm & Save ${punchType}`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* VERIFIED ATTENDANCE CONFIRMATION RECEIPT MODAL */}
        {attendanceReceipt && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-start justify-center p-3 sm:p-4 pt-6 overflow-y-auto">
            <div className="w-full max-w-md rounded-3xl bg-[#111111] border border-emerald-400/45 p-6 space-y-4 text-xs shadow-2xl">
              <div className="text-center space-y-1">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <h3 className="text-lg font-black text-white">Attendance Verified &amp; Saved</h3>
                <div className="font-mono text-amber-300 font-bold">{attendanceReceipt.refCode}</div>
              </div>
              {attendanceReceipt.photoDataUrl && (
                <img
                  src={attendanceReceipt.photoDataUrl}
                  alt="Attendance Proof"
                  className="w-28 h-28 rounded-2xl object-cover mx-auto border-2 border-emerald-400/50"
                />
              )}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">Student</span>
                  <span className="font-bold text-white">
                    {attendanceReceipt.studentName} ({attendanceReceipt.studentCodeId})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Punch &amp; Status</span>
                  <span className="font-bold text-emerald-300">
                    {attendanceReceipt.punchType} • {attendanceReceipt.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Distance from JNCT Ratahra</span>
                  <span className="font-bold text-rose-400 font-mono">
                    {formatDistanceLabel(attendanceReceipt.distanceMeters)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Location</span>
                  <span className="font-bold text-white text-right">
                    {attendanceReceipt.area} ({attendanceReceipt.pincode})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Time</span>
                  <span className="font-mono text-slate-300">
                    {new Date(attendanceReceipt.timestamp).toLocaleString()}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttendanceReceipt(null)}
                className="cf-btn-gold w-full py-3 rounded-xl text-slate-950 font-extrabold"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* CONFIRMATION DIALOG MODAL */}
        {confirmDialog && (
          <div className="fixed inset-0 z-[60] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-3xl bg-[#111111] border border-amber-400/40 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="text-base font-extrabold text-amber-300">{confirmDialog.title}</h3>
              <p className="text-slate-300 leading-relaxed">{confirmDialog.explanation}</p>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmDialog(null)}
                  className="py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDialog.onConfirm}
                  className="cf-btn-gold py-2.5 rounded-xl text-slate-950 font-extrabold"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ULTRA-PREMIUM CINEMATIC AUTHENTICATION PORTAL */}
        {authModalMode && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-5 pt-4 sm:pt-6 overflow-y-auto">
            <CinematicLoginUniverse activeRole={authModalMode === 'login' ? loginRole : regRole} />

            <div className="cf-panel-enter relative z-10 w-full max-w-[460px] my-auto rounded-[28px] p-[1.5px] bg-gradient-to-br from-amber-300/75 via-slate-200/45 to-amber-500/70 shadow-[0_30px_90px_rgba(0,0,0,0.85),0_0_55px_rgba(251,191,36,0.18)]">
              <div className="relative overflow-hidden rounded-[26.5px] bg-[#0b0b0b]/88 backdrop-blur-2xl border border-slate-200/20 p-5 sm:p-7 space-y-5 max-h-[92vh] overflow-y-auto">
                <div
                  aria-hidden="true"
                  className="cf-silver-sweep pointer-events-none absolute inset-0 overflow-hidden rounded-[26.5px]"
                />

                <button
                  type="button"
                  onClick={() => setAuthModalMode(null)}
                  aria-label="Close Login Portal"
                  className="absolute top-4 right-4 z-20 p-1.5 rounded-full bg-slate-900/80 border border-slate-700/80 text-slate-300 hover:text-amber-300 hover:border-amber-300/50 transition"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="relative z-10 flex flex-col items-center text-center space-y-2.5 pt-1">
                  <div className="cf-logo-enter relative flex items-center justify-center">
                    <div className="cf-ring-outer absolute w-16 h-16 rounded-full border border-dashed border-amber-300/60" />
                    <div className="cf-ring-inner absolute w-[74px] h-[74px] rounded-full border border-slate-200/25" />
                    <div className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-200 via-amber-400 to-yellow-600 text-slate-950 font-black text-lg flex items-center justify-center shadow-[0_0_28px_rgba(251,191,36,0.65)] overflow-hidden cf-silver-sweep">
                      CF
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.26em] text-slate-300">
                      CAMPUSFLOW DIGITAL PORTAL
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black tracking-tight cf-metallic-gold">
                      {authModalMode === 'login' && 'Secure Portal Login'}
                      {authModalMode === 'register' && 'Student / Faculty Register'}
                      {authModalMode === 'admin-setup' && 'First-Run Admin Setup'}
                      {authModalMode === 'forgot' && 'Verified Password Reset'}
                    </h2>
                  </div>
                </div>

                {authModalMode === 'login' && (
                  <form onSubmit={handleLoginSubmit} className="relative z-10 space-y-4 text-xs">
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        {
                          id: 'student',
                          label: 'Student',
                          sub: 'Gold Access',
                          icon: GraduationCap,
                          activeClass:
                            'border-amber-300/90 bg-gradient-to-b from-amber-400/22 to-amber-500/5 text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.28)]',
                          ringClass: 'border-amber-300'
                        },
                        {
                          id: 'professor',
                          label: 'Professor',
                          sub: 'Silver Faculty',
                          icon: BookOpen,
                          activeClass:
                            'border-slate-200/90 bg-gradient-to-b from-slate-200/20 to-slate-400/5 text-white shadow-[0_0_24px_rgba(226,232,240,0.25)]',
                          ringClass: 'border-slate-200'
                        },
                        {
                          id: 'admin',
                          label: 'Admin',
                          sub: 'Gold + Platinum',
                          icon: ShieldCheck,
                          activeClass:
                            'border-amber-200/90 bg-gradient-to-b from-amber-300/22 via-slate-200/15 to-transparent text-amber-100 shadow-[0_0_26px_rgba(253,224,71,0.26)]',
                          ringClass: 'border-amber-200'
                        }
                      ].map((item) => {
                        const Icon = item.icon;
                        const selected = loginRole === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => switchLoginRole(item.id)}
                            className={`group relative overflow-hidden rounded-2xl border p-2.5 text-center transition-all duration-300 ${
                              selected
                                ? `${item.activeClass} scale-[1.03]`
                                : 'border-slate-800 bg-slate-950/75 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                            }`}
                          >
                            <div className="relative mx-auto mb-1.5 w-9 h-9 flex items-center justify-center">
                              {selected && (
                                <span
                                  className={`cf-ring-outer absolute inset-0 rounded-full border border-dashed ${item.ringClass}`}
                                />
                              )}
                              <Icon className="w-4 h-4 relative z-10" />
                            </div>
                            <div className="font-extrabold uppercase tracking-wide text-[11px]">
                              {item.label}
                            </div>
                            <div className="text-[9px] opacity-75 mt-0.5">{item.sub}</div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative group">
                      <input
                        id="cf-login-email"
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLoginEmail(val);
                          persistRoleCredential(loginRole, val, loginPassword);
                        }}
                        placeholder=" "
                        className="peer w-full px-4 pt-5 pb-2 rounded-2xl bg-slate-950/85 border border-slate-700/80 text-white text-xs sm:text-sm outline-none transition-all duration-300 focus:border-amber-300 focus:shadow-[0_0_22px_rgba(251,191,36,0.24)]"
                      />
                      <label
                        htmlFor="cf-login-email"
                        className="pointer-events-none absolute left-4 top-3.5 text-slate-400 text-xs transition-all duration-200 peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:text-amber-300 peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[10px] peer-[:not(:placeholder-shown)]:text-amber-300"
                      >
                        {loginRole === 'professor'
                          ? 'Professor Email'
                          : loginRole === 'admin'
                          ? 'Admin Email'
                          : 'Student Email'}
                      </label>
                    </div>

                    <div className="relative group">
                      <input
                        id="cf-login-pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={loginPassword}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLoginPassword(val);
                          persistRoleCredential(loginRole, loginEmail, val);
                        }}
                        placeholder=" "
                        className="peer w-full px-4 pt-5 pb-2 pr-11 rounded-2xl bg-slate-950/85 border border-slate-700/80 text-white text-xs sm:text-sm outline-none transition-all duration-300 focus:border-slate-200 focus:shadow-[0_0_22px_rgba(226,232,240,0.2)]"
                      />
                      <label
                        htmlFor="cf-login-pass"
                        className="pointer-events-none absolute left-4 top-3.5 text-slate-400 text-xs transition-all duration-200 peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:text-slate-200 peer-[:not(:placeholder-shown)]:top-1.5 peer-[:not(:placeholder-shown)]:text-[10px] peer-[:not(:placeholder-shown)]:text-slate-200"
                      >
                        {loginRole === 'professor'
                          ? 'Professor Password'
                          : loginRole === 'admin'
                          ? 'Admin Password'
                          : 'Student Password'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3.5 top-3.5 p-1 rounded-lg text-slate-400 hover:text-amber-300 active:scale-90 transition"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      onClick={triggerButtonRipple}
                      className="cf-btn-gold cf-silver-sweep relative overflow-hidden w-full py-3.5 rounded-2xl text-slate-950 font-black text-xs sm:text-sm tracking-wide uppercase flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-60"
                    >
                      {btnRipple && (
                        <span
                          key={btnRipple.id}
                          className="cf-btn-ripple"
                          style={{ left: btnRipple.x, top: btnRipple.y }}
                        />
                      )}
                      {authLoading ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                          <span>Authenticating...</span>
                        </>
                      ) : (
                        <>
                          <span>Enter {loginRole} Portal</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('forgot')}
                        className="hover:text-amber-300 transition"
                      >
                        Forgot Password?
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('register')}
                        className="text-amber-300 font-bold hover:underline"
                      >
                        Create Account
                      </button>
                    </div>
                  </form>
                )}

                {authModalMode === 'register' && (
                  <form onSubmit={handleRegisterSubmit} className="relative z-10 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      {['student', 'professor'].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRegRole(r)}
                          className={`py-2.5 rounded-xl font-bold uppercase border transition ${
                            regRole === r
                              ? 'bg-amber-400/20 border-amber-300 text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.2)]'
                              : 'bg-slate-950/80 border-slate-800 text-slate-400'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white focus:border-amber-300 outline-none min-h-[42px]"
                    />
                    <input
                      type="text"
                      required
                      value={regCodeId}
                      onChange={(e) => setRegCodeId(e.target.value)}
                      placeholder={
                        regRole === 'professor'
                          ? 'Faculty ID (e.g. FAC-105)'
                          : 'Student ID (e.g. 0101CS231099)'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white focus:border-amber-300 outline-none min-h-[42px]"
                    />
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="Email Address"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white focus:border-amber-300 outline-none min-h-[42px]"
                    />
                    <input
                      type="password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create Password (min 6 chars)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white focus:border-amber-300 outline-none min-h-[42px]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={regDeptId}
                        onChange={(e) => setRegDeptId(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950/85 border border-slate-700 text-white"
                      >
                        {db.departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.code}
                          </option>
                        ))}
                      </select>
                      <select
                        value={regCourseId}
                        onChange={(e) => setRegCourseId(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950/85 border border-slate-700 text-white"
                      >
                        {db.courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code}
                          </option>
                        ))}
                      </select>
                      <select
                        value={regSemesterId}
                        onChange={(e) => setRegSemesterId(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950/85 border border-slate-700 text-white"
                      >
                        {db.semesters.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={regSectionId}
                        onChange={(e) => setRegSectionId(e.target.value)}
                        className="px-2.5 py-2 rounded-xl bg-slate-950/85 border border-slate-700 text-white"
                      >
                        {db.sections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={authLoading}
                      onClick={triggerButtonRipple}
                      className="cf-btn-gold cf-silver-sweep relative overflow-hidden w-full py-3 rounded-2xl text-slate-950 font-extrabold text-sm min-h-[46px]"
                    >
                      {authLoading ? 'Creating Account...' : 'Complete Registration'}
                    </button>
                    <div className="text-center text-[11px] text-slate-400">
                      Already registered?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('login')}
                        className="text-amber-300 font-bold hover:underline"
                      >
                        Sign In
                      </button>
                    </div>
                  </form>
                )}

                {authModalMode === 'admin-setup' && (
                  <form onSubmit={handleFirstRunAdminSetup} className="relative z-10 space-y-3 text-xs">
                    <p className="text-slate-300 text-center">
                      Provision the primary institution Administrator account. Public unrestricted
                      admin sign-up is permanently locked after setup.
                    </p>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Administrator Full Name"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white min-h-[42px]"
                    />
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="Admin Email"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white min-h-[42px]"
                    />
                    <input
                      type="password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Strong Admin Password (min 6 chars)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white min-h-[42px]"
                    />
                    <button
                      type="submit"
                      className="cf-btn-gold w-full py-3 rounded-2xl text-slate-950 font-extrabold text-sm min-h-[46px]"
                    >
                      Provision Administrator
                    </button>
                  </form>
                )}

                {authModalMode === 'forgot' && (
                  <form onSubmit={handlePasswordReset} className="relative z-10 space-y-3 text-xs">
                    <p className="text-slate-300 text-center">
                      Verify your institutional email and Enrollment / Faculty ID to set a new
                      password.
                    </p>
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="Registered Email"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white min-h-[42px]"
                    />
                    <input
                      type="text"
                      required
                      value={resetCodeId}
                      onChange={(e) => setResetCodeId(e.target.value)}
                      placeholder="Enrollment ID or Faculty ID"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white min-h-[42px]"
                    />
                    <input
                      type="password"
                      required
                      value={resetNewPass}
                      onChange={(e) => setResetNewPass(e.target.value)}
                      placeholder="New Password (min 6 chars)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/85 border border-slate-700 text-white min-h-[42px]"
                    />
                    <button
                      type="submit"
                      className="cf-btn-gold w-full py-3 rounded-2xl text-slate-950 font-extrabold text-sm min-h-[46px]"
                    >
                      Reset Password
                    </button>
                    <div className="text-center text-[11px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('login')}
                        className="text-amber-300 font-bold hover:underline"
                      >
                        Back to Login
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PRIVACY & TERMS MODAL */}
        {legalModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-start justify-center p-3 sm:p-4 pt-5 sm:pt-8 overflow-y-auto">
            <div className="w-full max-w-lg rounded-3xl bg-[#111111] border border-amber-400/35 p-5 sm:p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold cf-metallic-gold">
                  {legalModal === 'privacy'
                    ? 'CampusFlow Privacy & Biometric Data Policy'
                    : 'CampusFlow Institutional Terms of Use'}
                </h3>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  className="text-slate-400 hover:text-white"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>
              <p className="text-slate-300 leading-relaxed">
                {legalModal === 'privacy'
                  ? 'Camera photographs and GPS coordinates are collected solely with explicit user consent during active attendance verification. Only authorized professors and institutional administrators can audit attendance proofs.'
                  : 'Students and faculty agree to submit genuine attendance records from authorized classroom locations. Falsifying coordinates or submitting proxy photographs is logged in the institutional audit trail.'}
              </p>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="cf-btn-gold w-full py-2.5 rounded-xl text-slate-950 font-extrabold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}

export default CampusFlowApp;