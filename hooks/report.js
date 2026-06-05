#!/usr/bin/env node
// Kullanım: node ~/.claude/hooks/report.js [--days N] [--stage X] [--project Y]

const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = os.homedir();
const LOG_FILE = path.join(HOME, '.claude', 'usage-log.jsonl');

// --- CLI arg parse ---
const args = process.argv.slice(2);
let filterDays = 30;
let filterStage = null;
let filterProject = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--days' && args[i + 1]) filterDays = parseInt(args[++i], 10);
  else if (args[i] === '--stage' && args[i + 1]) filterStage = args[++i];
  else if (args[i] === '--project' && args[i + 1]) filterProject = args[++i];
}

// --- Log oku (session_id başına en son kayıt) ---
function readEntries() {
  try {
    const content = fs.readFileSync(LOG_FILE, 'utf8');
    const all = content
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try { return JSON.parse(line); } catch { return null; }
      })
      .filter(Boolean);

    // session_id:stage başına en yüksek output_tokens'ı olan kaydı tut
    const bySession = new Map();
    for (const e of all) {
      const key = `${e.session_id}:${e.stage}`;
      const existing = bySession.get(key);
      if (!existing || e.output_tokens > existing.output_tokens) {
        bySession.set(key, e);
      }
    }
    return Array.from(bySession.values());
  } catch {
    return [];
  }
}

// --- Filtrele ---
function filterEntries(entries) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - filterDays);

  return entries.filter((e) => {
    const date = new Date(e.timestamp);
    if (date < cutoff) return false;
    if (filterStage && e.stage !== filterStage) return false;
    if (filterProject && e.project.toLowerCase() !== filterProject.toLowerCase()) return false;
    return true;
  });
}

// --- Format yardımcıları ---
function fmt(n) {
  return n.toLocaleString('tr-TR');
}

function printTable(headers, rows, rightAlign = []) {
  // Kolon genişliklerini hesapla
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i]).length))
  );

  const pad = (s, i) =>
    rightAlign.includes(i) ? String(s).padStart(widths[i]) : String(s).padEnd(widths[i]);

  const top    = '┌' + widths.map((w) => '─'.repeat(w + 2)).join('┬') + '┐';
  const mid    = '├' + widths.map((w) => '─'.repeat(w + 2)).join('┼') + '┤';
  const bottom = '└' + widths.map((w) => '─'.repeat(w + 2)).join('┴') + '┘';
  const row = (cells) => '│ ' + cells.map((c, i) => pad(c, i)).join(' │ ') + ' │';

  console.log(top);
  console.log(row(headers));
  console.log(mid);
  for (const r of rows) console.log(row(r));
  console.log(bottom);
}

// --- Rapor ---
function main() {
  const all = readEntries();

  if (all.length === 0) {
    console.log('Henüz kayıt yok. Bir session tamamlandığında log-usage.js otomatik kayıt yapar.');
    return;
  }

  const entries = filterEntries(all);

  const filterDesc = [
    `Son ${filterDays} gün`,
    filterStage ? `stage: ${filterStage}` : null,
    filterProject ? `proje: ${filterProject}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  console.log(`\n=== Claude Code Kullanım Raporu (${filterDesc}) ===\n`);

  if (entries.length === 0) {
    console.log('Filtre kriterlerine uyan kayıt bulunamadı.');
    return;
  }

  // --- Stage bazlı ---
  const byStage = {};
  for (const e of entries) {
    if (!byStage[e.stage]) byStage[e.stage] = { input: 0, output: 0, total: 0, sessions: 0 };
    byStage[e.stage].input += e.input_tokens;
    byStage[e.stage].output += e.output_tokens;
    byStage[e.stage].total += e.total_tokens;
    byStage[e.stage].sessions += 1;
  }

  console.log('STAGE BAZLI:');
  const stageRows = Object.entries(byStage)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([stage, d]) => [stage, fmt(d.input), fmt(d.output), fmt(d.total)]);
  printTable(['Stage', 'Input', 'Output', 'Toplam'], stageRows, [1, 2, 3]);

  // --- Proje bazlı ---
  const byProject = {};
  for (const e of entries) {
    if (!byProject[e.project]) byProject[e.project] = { total: 0, sessions: 0 };
    byProject[e.project].total += e.total_tokens;
    byProject[e.project].sessions += 1;
  }

  console.log('\nPROJE BAZLI:');
  const projRows = Object.entries(byProject)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([proj, d]) => [proj, fmt(d.total), String(d.sessions)]);
  printTable(['Proje', 'Toplam Token', 'Session'], projRows, [1, 2]);

  // --- Son 7 günlük trend ---
  console.log('\nSON 7 GÜNLÜK TREND:');
  const last7 = new Date();
  last7.setDate(last7.getDate() - 7);
  const trendEntries = all.filter((e) => new Date(e.timestamp) >= last7);

  const byDate = {};
  for (const e of trendEntries) {
    if (!byDate[e.date]) byDate[e.date] = 0;
    byDate[e.date] += e.total_tokens;
  }

  const trendRows = Object.entries(byDate)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, total]) => [date, fmt(total)]);

  if (trendRows.length === 0) {
    console.log('Son 7 günde kayıt yok.');
  } else {
    printTable(['Tarih', 'Toplam Token'], trendRows, [1]);
  }

  // --- Session bazlı detay ---
  const bySess = new Map();
  for (const e of entries) {
    if (!bySess.has(e.session_id)) {
      bySess.set(e.session_id, { ts: e.timestamp, date: e.date, project: e.project, stages: [], total: 0 });
    }
    const s = bySess.get(e.session_id);
    s.stages.push(e.stage + '(' + fmt(e.total_tokens) + ')');
    s.total += e.total_tokens;
    if (new Date(e.timestamp) > new Date(s.ts)) s.ts = e.timestamp;
  }

  console.log('\nSESSION BAZLI DETAY:');
  const sessRows = Array.from(bySess.entries())
    .sort((a, b) => new Date(a[1].ts) - new Date(b[1].ts))
    .map(([id, s]) => [id.slice(-8), s.date, s.project, s.stages.join(', '), fmt(s.total)]);
  printTable(['Session', 'Tarih', 'Proje', 'Stage(ler)', 'Toplam'], sessRows, [4]);

  // --- Model bazlı ---
  const byModel = {};
  for (const e of entries) {
    const m = e.model || 'unknown';
    if (!byModel[m]) byModel[m] = { total: 0, sessions: 0 };
    byModel[m].total += e.total_tokens;
    byModel[m].sessions += 1;
  }

  console.log('\nMODEL BAZLI:');
  const modelRows = Object.entries(byModel)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([m, d]) => [m, fmt(d.total), String(d.sessions)]);
  printTable(['Model', 'Toplam Token', 'Session'], modelRows, [1, 2]);

  // --- Genel özet ---
  const grandTotal = entries.reduce((s, e) => s + e.total_tokens, 0);
  const grandInput = entries.reduce((s, e) => s + e.input_tokens, 0);
  const grandOutput = entries.reduce((s, e) => s + e.output_tokens, 0);
  const grandCacheRead = entries.reduce((s, e) => s + e.cache_read_tokens, 0);
  const grandCacheWrite = entries.reduce((s, e) => s + (e.cache_write_tokens || 0), 0);

  console.log(`\nGENEL ÖZET (${bySess.size} session, ${entries.length} kayıt):`);
  console.log(`  Input:         ${fmt(grandInput)}`);
  console.log(`  Output:        ${fmt(grandOutput)}`);
  console.log(`  Cache Read:    ${fmt(grandCacheRead)}`);
  console.log(`  Cache Write:   ${fmt(grandCacheWrite)}`);
  console.log(`  Toplam:        ${fmt(grandTotal)}`);
  console.log('');
}

main();
