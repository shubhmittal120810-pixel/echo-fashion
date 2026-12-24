'use strict';

/**
 * Export the Chapter 01 waitlist to CSV.
 * Usage: npm run export:waitlist
 * Output: data/waitlist.csv
 */

const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
const source = path.resolve(process.env.ECHO_WAITLIST_FILE || path.join(dataDir, 'waitlist.json'));
const target = path.join(path.dirname(source), 'waitlist.csv');

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function main() {
  if (!fs.existsSync(source)) {
    console.log('No waitlist yet — nothing to export.');
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(source, 'utf8'));
  } catch (err) {
    console.error('Could not read waitlist.json:', err.message);
    process.exitCode = 1;
    return;
  }
  const entries = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.entries) ? parsed.entries : []);
  const rows = [['email', 'joined_at', 'source']].concat(
    entries.map((entry) => [entry.email || '', entry.created_at || '', entry.source || 'website'])
  );
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, csv, 'utf8');
  console.log(`Exported ${entries.length} ${entries.length === 1 ? 'signup' : 'signups'} to ${target}`);
}

main();
