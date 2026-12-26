'use strict';

const crypto = require('crypto');
const { promisify } = require('util');
const { ApiError } = require('./errors');

const scryptAsync = promisify(crypto.scrypt);

/* --------------------------------------------------------------------------
   Password hashing (scrypt, per-user random salt)
   -------------------------------------------------------------------------- */
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptOptions() {
  return { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 };
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(String(password), salt, SCRYPT_KEYLEN, scryptOptions());
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function hashPasswordSync(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN, scryptOptions());
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number.parseInt(parts[1], 10);
    const r = Number.parseInt(parts[2], 10);
    const p = Number.parseInt(parts[3], 10);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt.length || !expected.length) return false;
    const derived = await scryptAsync(String(password), salt, expected.length, {
      N,
      r,
      p,
      maxmem: 128 * 1024 * 1024
    });
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (err) {
    return false;
  }
}

// Used for unknown employee IDs so a failed login costs the same time as a real check.
const DUMMY_HASH = hashPasswordSync('echo-fashion-timing-equaliser');

/* --------------------------------------------------------------------------
   Password / reset-code / session token generation
   -------------------------------------------------------------------------- */
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

function passwordProblem(password) {
  const value = typeof password === 'string' ? password : '';
  if (value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) {
    return `Password must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters long.`;
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

function validatePassword(password, label) {
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, 'WEAK_PASSWORD', label ? problem.replace('Password', label) : problem);
  return password;
}

const TEMP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomFromAlphabet(alphabet, length) {
  const bytes = crypto.randomBytes(length * 2);
  let out = '';
  let i = 0;
  while (out.length < length) {
    const byte = bytes[i % bytes.length];
    i += 1;
    // Rejection sampling keeps the distribution uniform.
    if (byte < Math.floor(256 / alphabet.length) * alphabet.length) {
      out += alphabet[byte % alphabet.length];
    }
    if (i > length * 16) {
      // Extremely unlikely fallback.
      out += alphabet[crypto.randomInt(alphabet.length)];
    }
  }
  return out;
}

function generateTemporaryPassword() {
  const core = randomFromAlphabet(TEMP_ALPHABET, 10);
  // Guarantee the policy (letter + number) is always met.
  return `${core.slice(0, 4)}${crypto.randomInt(2, 10)}${core.slice(4)}${crypto.randomInt(2, 10)}`;
}

function generateResetCode() {
  return randomFromAlphabet(CODE_ALPHABET, 10);
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function hashResetCode(employeeId, code) {
  return sha256Hex(`echo-reset:${String(employeeId).toUpperCase()}:${String(code).trim().toUpperCase()}`);
}

function safeEqualHex(a, b) {
  const bufA = Buffer.from(String(a || ''), 'hex');
  const bufB = Buffer.from(String(b || ''), 'hex');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/* --------------------------------------------------------------------------
   Input validation
   -------------------------------------------------------------------------- */
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function bad(message) {
  throw new ApiError(400, 'VALIDATION_ERROR', message);
}

function str(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null) {
    if (opts.optional) return null;
    bad(`${label} is required.`);
  }
  if (typeof value !== 'string' && typeof value !== 'number') bad(`${label} must be text.`);
  let out = String(value);
  if (opts.trim !== false) out = out.trim();
  if (!out) {
    if (opts.optional) return null;
    if (opts.allowEmpty) return '';
    bad(`${label} is required.`);
  }
  const min = opts.min === undefined ? 1 : opts.min;
  const max = opts.max === undefined ? 255 : opts.max;
  if (out.length < min) bad(`${label} must be at least ${min} character${min === 1 ? '' : 's'}.`);
  if (out.length > max) bad(`${label} must be at most ${max} characters.`);
  if (opts.pattern && !opts.pattern.test(out)) bad(opts.message || `${label} is not valid.`);
  return out;
}

function oneOf(value, label, allowed, options) {
  const opts = options || {};
  if ((value === undefined || value === null || value === '') && opts.optional) return null;
  const out = typeof value === 'string' ? value.trim() : value;
  if (!allowed.includes(out)) bad(opts.message || `${label} must be one of: ${allowed.join(', ')}.`);
  return out;
}

function int(value, label, options) {
  const opts = options || {};
  if ((value === undefined || value === null || value === '') && opts.optional) return null;
  let n;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) n = Number(value.trim());
  else bad(`${label} must be a whole number.`);
  if (!Number.isInteger(n)) bad(`${label} must be a whole number.`);
  if (opts.min !== undefined && n < opts.min) bad(`${label} must be at least ${opts.min}.`);
  if (opts.max !== undefined && n > opts.max) bad(`${label} must be at most ${opts.max}.`);
  return n;
}

function num(value, label, options) {
  const opts = options || {};
  if ((value === undefined || value === null || value === '') && opts.optional) return null;
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : NaN;
  if (!Number.isFinite(n)) bad(`${label} must be a number.`);
  if (opts.min !== undefined && n < opts.min) bad(`${label} must be at least ${opts.min}.`);
  if (opts.max !== undefined && n > opts.max) bad(`${label} must be at most ${opts.max}.`);
  if (opts.decimals !== undefined) {
    const factor = 10 ** opts.decimals;
    return Math.round(n * factor) / factor;
  }
  return n;
}

function bool(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null) {
    if (opts.optional) return null;
    bad(`${label} is required.`);
  }
  if (typeof value !== 'boolean') bad(`${label} must be true or false.`);
  return value;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function uuid(value, label) {
  const out = str(value, label, { min: 36, max: 36, pattern: UUID_RE, message: `${label} is not valid.` });
  return out.toLowerCase();
}

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function email(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    if (opts.optional) return null;
    bad(`${label} is required.`);
  }
  const out = str(value, label, { max: 254, optional: opts.optional });
  if (!out) return null;
  if (out.includes('..') || !EMAIL_RE.test(out)) bad(`${label} is not a valid email address.`);
  return out.toLowerCase();
}

const PHONE_RE = /^\+?[0-9][0-9\s-]{6,18}$/;

function phone(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    if (opts.optional) return null;
    bad(`${label} is required.`);
  }
  const out = str(value, label, { max: 20, optional: opts.optional });
  if (!out) return null;
  if (!PHONE_RE.test(out) || out.replace(/\D/g, '').length < 7 || out.replace(/\D/g, '').length > 15) {
    bad(`${label} must be a valid phone number (7–15 digits).`);
  }
  return out;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidDateString(value) {
  const match = DATE_RE.exec(String(value || ''));
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isoDate(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null || value === '') {
    if (opts.optional) return null;
    bad(`${label} is required.`);
  }
  const out = String(value).trim();
  if (!isValidDateString(out)) bad(`${label} must be a valid date (YYYY-MM-DD).`);
  return out;
}

function monthString(value, label) {
  const out = String(value || '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(out)) bad(`${label || 'Month'} must use the YYYY-MM format.`);
  return out;
}

function isoDateTime(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null || value === '') {
    if (opts.optional) return null;
    bad(`${label} is required.`);
  }
  const dt = new Date(String(value));
  if (Number.isNaN(dt.getTime())) bad(`${label} must be a valid date/time.`);
  return dt.toISOString();
}

/* --------------------------------------------------------------------------
   Date / time helpers — business day is Asia/Kolkata (UTC+05:30, no DST)
   -------------------------------------------------------------------------- */
const IST_OFFSET_MS = 330 * 60 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function istDateStr(date) {
  const d = new Date(new Date(date || Date.now()).getTime() + IST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function istClockMinutes(date) {
  const d = new Date(new Date(date || Date.now()).getTime() + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function addDaysStr(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function daysInclusive(startStr, endStr) {
  const [y1, m1, d1] = String(startStr).split('-').map(Number);
  const [y2, m2, d2] = String(endStr).split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86400000) + 1;
}

function monthRange(month) {
  const [y, m] = String(month).split('-').map(Number);
  const start = `${y}-${pad2(m)}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad2(m + 1)}-01`;
  return { start, end: addDaysStr(next, -1) };
}

function computeLateness(clockInAt, shiftStart, graceMinutes) {
  const [sh, sm] = String(shiftStart).split(':').map(Number);
  const startMinutes = sh * 60 + sm;
  const minutes = istClockMinutes(clockInAt);
  const diff = Math.max(0, minutes - startMinutes);
  const isLate = diff > graceMinutes;
  return { isLate, lateMinutes: isLate ? diff : 0 };
}

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const dt = new Date(value);
  return Number.isNaN(dt.getTime()) ? String(value) : dt.toISOString();
}

function dateOnly(value) {
  if (!value) return null;
  // The Neon driver hydrates Postgres `date` columns as a JS Date at *local* midnight,
  // so reading it back must use local getters (toISOString would shift the day in
  // positive-offset time zones such as IST).
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

function minutesBetween(startIso, endIso) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 60000);
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/* --------------------------------------------------------------------------
   Masking helpers (least-privilege display of customer information)
   -------------------------------------------------------------------------- */
function maskName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '••••';
  return parts.map((p) => `${p[0]}${'•'.repeat(Math.max(3, Math.min(6, p.length - 1)))}`).join(' ');
}

function maskPhone(phoneValue) {
  const digits = String(phoneValue || '').replace(/\D/g, '');
  if (digits.length <= 4) return '•'.repeat(Math.max(0, digits.length));
  const tail = digits.slice(-4);
  return `••••••${tail}`;
}

function maskEmail(emailValue) {
  const value = String(emailValue || '').trim();
  const at = value.indexOf('@');
  if (at <= 0) return '••••';
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  return `${local[0]}${'•'.repeat(Math.max(3, Math.min(6, local.length - 1)))}@${domain}`;
}

function maskPincode(pin) {
  const value = String(pin || '').trim();
  if (!value) return null;
  if (value.length <= 2) return '••';
  return `${'•'.repeat(value.length - 2)}${value.slice(-2)}`;
}

module.exports = {
  PASSWORD_MIN,
  PASSWORD_MAX,
  hashPassword,
  verifyPassword,
  passwordProblem,
  validatePassword,
  generateTemporaryPassword,
  generateResetCode,
  sha256Hex,
  hashResetCode,
  safeEqualHex,
  generateSessionToken,
  DUMMY_HASH,
  isPlainObject,
  str,
  oneOf,
  int,
  num,
  bool,
  uuid,
  email,
  phone,
  isoDate,
  monthString,
  isoDateTime,
  isValidDateString,
  IST_OFFSET_MS,
  istDateStr,
  istClockMinutes,
  addDaysStr,
  daysInclusive,
  monthRange,
  computeLateness,
  toIso,
  dateOnly,
  minutesBetween,
  round2,
  maskName,
  maskPhone,
  maskEmail,
  maskPincode
};
