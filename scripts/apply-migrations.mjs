import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(rootDir, 'backend', '.env'), quiet: true });

const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
const supabaseUrl = process.env.SUPABASE_URL?.trim();

if (!token) {
  console.error('SUPABASE_ACCESS_TOKEN belum diisi. Buat Personal Access Token di https://supabase.com/dashboard/account/tokens lalu isi di backend/.env.');
  process.exit(1);
}
if (!supabaseUrl) {
  console.error('SUPABASE_URL belum diisi di backend/.env.');
  process.exit(1);
}

let projectRef;
try {
  projectRef = new URL(supabaseUrl).hostname.split('.')[0];
} catch {
  console.error('SUPABASE_URL tidak valid.');
  process.exit(1);
}

const sql = await fs.readFile(path.join(rootDir, 'supabase', 'setup.sql'), 'utf8');

const response = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ query: sql }),
});

const bodyText = await response.text();
if (!response.ok) {
  console.error(`Gagal menerapkan migrasi (HTTP ${response.status}):`, bodyText.slice(0, 1000));
  process.exit(1);
}

console.log(`Migrasi berhasil diterapkan ke proyek Supabase ${projectRef}.`);
