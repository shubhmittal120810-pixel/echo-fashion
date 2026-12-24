'use strict';

/**
 * Export the Chapter 01 waitlist to CSV.
 * Usage: npm run export:waitlist
 * Output: data/waitlist.csv
 *
 * Uses Neon Postgres when DATABASE_URL is set, otherwise data/waitlist.json.
 */

const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
const source = path.resolve(process.env.ECHO_WAITLIST_FILE || path.join(dataDir, 'waitlist.json'));
const target = path.join(path.dirname(source), 'waitlist.csv');
const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();

function csvCell(value) {
  const text = String(value == null ? '' : value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function readFileEntries() {
  if (!fs.existsSync(source)) return [];
  const parsed = JSON.parse(fs.readFileSync(source, 'utf8'));
  return Array.isArray(parsed) ? parsed : (Array.isArray(parsed.entries) ? parsed.entries : []);
}

async function readDbEntries() {
  const { neon } = require('@neondatabase/serverless');
  const sql = neon(DATABASE_URL);
  await sql`
    CREATE TABLE IF NOT EXISTS waitlist (
      id UUID PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      source TEXT NOT NULL DEFAULT 'website'
    )
  `;
  return sql`SELECT id, email, created_at, source FROM waitlist ORDER BY created_at ASC`;
}

async function main() {
  let entries;
  try {
    entries = DATABASE_URL ? await readDbEntries() : readFileEntries();
  } catch (err) {
    console.error('Could not read waitlist:', err.message);
    process.exitCode = 1;
    return;
  }

  const rows = [['email', 'joined_at', 'source']].concat(
    entries.map((entry) => [
      entry.email || '',
      entry.created_at instanceof Date ? entry.created_at.toISOString() : (entry.created_at || ''),
      entry.source || 'website'
    ])
  );
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, csv, 'utf8');
  console.log(`Exported ${entries.length} ${entries.length === 1 ? 'signup' : 'signups'} to ${target}`);
}

main();
