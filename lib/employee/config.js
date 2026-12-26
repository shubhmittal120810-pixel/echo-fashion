'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_APK_URL =
  'https://github.com/shubhmittal120810-pixel/echo-fashion/releases/latest/download/echo-employee.apk';

function clampInt(raw, fallback, min, max) {
  const n = Number.parseInt(String(raw == null ? '' : raw), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function validShiftStart(raw, fallback) {
  const value = String(raw || '').trim();
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? value : fallback;
}

function httpsUrl(raw, fallback) {
  const value = String(raw || '').trim();
  if (!value) return fallback;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return fallback;
    return parsed.toString();
  } catch (err) {
    return fallback;
  }
}

function readMobileVersion(env, mobileDir) {
  const explicit = String(env.ECHO_APP_VERSION || '').trim();
  if (explicit) return explicit;
  if (!mobileDir) return '1.0.0';
  try {
    const appJson = JSON.parse(fs.readFileSync(path.join(mobileDir, 'app.json'), 'utf8'));
    const version = appJson && appJson.expo && appJson.expo.version;
    if (typeof version === 'string' && version.trim()) return version.trim();
  } catch (err) {
    // app.json is not shipped in every deployment target (e.g. Docker image).
  }
  return '1.0.0';
}

function loadConfig(env, options) {
  const source = env || {};
  const opts = options || {};
  const schemaRaw = String(source.ECHO_DB_SCHEMA || '').trim();
  const schema = /^[a-z_][a-z0-9_]{0,40}$/.test(schemaRaw) ? schemaRaw : 'public';
  const sizeRaw = Number.parseInt(String(source.ECHO_APK_SIZE_BYTES || ''), 10);

  return {
    schema,
    tablePrefix: 'echo_',
    sessionHours: clampInt(source.ECHO_SESSION_HOURS, 12, 1, 24 * 30),
    shiftStart: validShiftStart(source.ECHO_SHIFT_START, '10:00'),
    lateGraceMinutes: clampInt(source.ECHO_LATE_GRACE_MINUTES, 10, 0, 120),
    timezoneLabel: 'Asia/Kolkata',
    tzOffsetMinutes: 330,
    ownerId: (String(source.ECHO_OWNER_ID || 'ECHO-0001').trim() || 'ECHO-0001').toUpperCase(),
    ownerName: String(source.ECHO_OWNER_NAME || 'ÉCHO Owner').trim() || 'ÉCHO Owner',
    ownerPassword: String(source.ECHO_OWNER_PASSWORD || ''),
    appVersion: readMobileVersion(source, opts.mobileDir),
    apkUrl: httpsUrl(source.ECHO_APK_URL, DEFAULT_APK_URL),
    apkSha256: String(source.ECHO_APK_SHA256 || '').trim().toLowerCase(),
    apkSizeBytes: Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : null,
    apkUpdatedAt: String(source.ECHO_APK_UPDATED_AT || '').trim() || null,
    publicUrl: String(source.PUBLIC_URL || '').trim().replace(/\/+$/, ''),
    androidMinimum: 'Android 7.0 (API 24) or newer'
  };
}

module.exports = { loadConfig, DEFAULT_APK_URL };
