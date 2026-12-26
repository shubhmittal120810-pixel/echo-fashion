const IST_OFFSET_MS = 330 * 60 * 1000;

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Date parts as seen in Asia/Kolkata (UTC+05:30, no DST). */
function istParts(date: Date) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds()
  };
}

export function istDateStr(offsetDays = 0, from: Date = new Date()): string {
  const p = istParts(from);
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day + offsetDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function istMonthStr(): string {
  return istDateStr(0).slice(0, 7);
}

export function istGreeting(date: Date = new Date()): string {
  const h = istParts(date).hours;
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function isValidDateKey(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function addDaysKey(key: string, days: number): string {
  const dt = parseKey(key);
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function addMonthsKey(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
}

export function daysBetweenKeys(startKey: string, endKey: string): number {
  const a = parseKey(startKey).getTime();
  const b = parseKey(endKey).getTime();
  return Math.round((b - a) / 86400000) + 1;
}

export function formatDateKey(key: string | null | undefined, opts?: { weekday?: boolean; year?: boolean }): string {
  if (!key) return '—';
  const dt = parseKey(key.slice(0, 10));
  const o = opts || {};
  const parts: string[] = [];
  if (o.weekday !== false) parts.push(WEEKDAYS_SHORT[dt.getUTCDay()]);
  parts.push(`${dt.getUTCDate()} ${MONTHS_SHORT[dt.getUTCMonth()]}`);
  if (o.year !== false) parts.push(String(dt.getUTCFullYear()));
  return parts.join(' ');
}

export function formatDateLong(key: string): string {
  const dt = parseKey(key.slice(0, 10));
  return `${WEEKDAYS_LONG[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MONTHS_LONG[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS_LONG[(m || 1) - 1]} ${y}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = istParts(d);
  const suffix = p.hours >= 12 ? 'pm' : 'am';
  const h12 = p.hours % 12 === 0 ? 12 : p.hours % 12;
  return `${h12}:${pad2(p.minutes)} ${suffix}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = istParts(d);
  const suffix = p.hours >= 12 ? 'pm' : 'am';
  const h12 = p.hours % 12 === 0 ? 12 : p.hours % 12;
  return `${p.day} ${MONTHS_SHORT[p.month - 1]} ${p.year}, ${h12}:${pad2(p.minutes)} ${suffix}`;
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diff = Date.now() - then;
  if (diff < 45 * 1000) return 'Just now';
  if (diff < 60 * 60 * 1000) return `${Math.max(1, Math.round(diff / 60000))}m ago`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.max(1, Math.round(diff / 3600000))}h ago`;
  if (diff < 48 * 60 * 60 * 1000) return 'Yesterday';
  if (diff < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / 86400000)}d ago`;
  const d = new Date(then);
  const p = istParts(d);
  return `${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

export function formatMinutes(totalMinutes: number | null | undefined): string {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${pad2(m)}m`;
}

export function formatCurrency(amount: number | null | undefined): string {
  const value = Number(amount) || 0;
  const negative = value < 0;
  const abs = Math.abs(value);
  const fixed = Number.isInteger(abs) ? String(abs) : abs.toFixed(2);
  const [whole, frac] = fixed.split('.');
  let grouped: string;
  if (whole.length <= 3) {
    grouped = whole;
  } else {
    const last3 = whole.slice(-3);
    const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${last3}`;
  }
  return `${negative ? '-' : ''}₹${grouped}${frac ? `.${frac}` : ''}`;
}

export function formatCompactCurrency(amount: number | null | undefined): string {
  const value = Number(amount) || 0;
  if (Math.abs(value) >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (Math.abs(value) >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return formatCurrency(value);
}

export function initials(name: string | null | undefined): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'É';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function titleCase(value: string | null | undefined): string {
  return String(value || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export function humanizeAction(action: string): string {
  const [entity, ...rest] = String(action || '').split('.');
  const verb = rest.join('.').replace(/[._]+/g, ' ');
  const text = `${entity} ${verb}`.replace(/\b\w/g, (c) => c.toUpperCase());
  return text.trim() || 'Activity';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function expiryLabel(hours: number): string {
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}
