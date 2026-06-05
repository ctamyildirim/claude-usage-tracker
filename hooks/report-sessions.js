#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOG = path.join(os.homedir(), '.claude', 'usage-log.jsonl');

const lines = fs.readFileSync(LOG, 'utf8')
  .split('\n').filter(Boolean)
  .map(l => { try { return JSON.parse(l); } catch { return null; } })
  .filter(Boolean);

// session_id:stage başına en yüksek output_tokens'ı tut
const byKey = new Map();
for (const e of lines) {
  const key = e.session_id + ':' + e.stage;
  const ex = byKey.get(key);
  if (!ex || e.output_tokens > ex.output_tokens) byKey.set(key, e);
}
const entries = Array.from(byKey.values()).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

// session_id başına topla
const bySess = new Map();
for (const e of entries) {
  if (!bySess.has(e.session_id)) {
    bySess.set(e.session_id, { ts: e.timestamp, date: e.date, project: e.project, stages: [], total: 0 });
  }
  const s = bySess.get(e.session_id);
  s.stages.push(e.stage + '(' + e.total_tokens.toLocaleString('tr-TR') + ')');
  s.total += e.total_tokens;
  if (new Date(e.timestamp) > new Date(s.ts)) s.ts = e.timestamp;
}

const rows = Array.from(bySess.entries()).sort((a, b) => new Date(a[1].ts) - new Date(b[1].ts));
const H = ['Session (kısa)', 'Tarih', 'Proje', 'Stage(ler)', 'Toplam'];
const data = rows.map(([id, s]) => [
  id.slice(-8),
  s.date,
  s.project,
  s.stages.join(', '),
  s.total.toLocaleString('tr-TR')
]);

const widths = H.map((h, i) => Math.max(h.length, ...data.map(r => r[i].length)));
const sep = (l, m, r) => l + widths.map(w => '─'.repeat(w + 2)).join(m) + r;
const row = cells => '│ ' + cells.map((c, i) => {
  return (i === widths.length - 1) ? String(c).padStart(widths[i]) : String(c).padEnd(widths[i]);
}).join(' │ ') + ' │';

console.log('\n=== SESSION BAZLI DETAY ===\n');
console.log(sep('┌', '┬', '┐'));
console.log(row(H));
console.log(sep('├', '┼', '┤'));
data.forEach(r => console.log(row(r)));
console.log(sep('└', '┴', '┘'));

const grand = data.reduce((s, r) => s + parseInt(r[4].replace(/\./g, ''), 10), 0);
console.log('\nToplam: ' + grand.toLocaleString('tr-TR') + ' token, ' + rows.length + ' session\n');
