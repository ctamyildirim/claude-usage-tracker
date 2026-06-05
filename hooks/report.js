#!/usr/bin/env node
// Kullanım: node ~/.claude/hooks/report.js [--days N] [--stage X] [--project Y]

const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = os.homedir();
const LOG_FILE = path.join(HOME, '.claude', 'usage-log.jsonl');

// --- ANSI renk kodları ---
const C = {
  reset:   '\x1b[0m',
  bold:    '\x1b[1m',
  dim:     '\x1b[2m',
  cyan:    '\x1b[36m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  red:     '\x1b[31m',
  blue:    '\x1b[34m',
  magenta: '\x1b[35m',
  gray:    '\x1b[90m',
  white:   '\x1b[97m',
};
const b = (s) => `${C.bold}${s}${C.reset}`;
const dim = (s) => `${C.dim}${s}${C.reset}`;
const c = (color, s) => `${C[color]}${s}${C.reset}`;

// --- Fiyat tablosu ($ / 1M token) ---
const PRICING = {
  'claude-opus-4-6':           { input: 15.00, output: 75.00, cacheRead: 1.50,  cacheWrite: 18.75 },
  'claude-sonnet-4-6':         { input:  3.00, output: 15.00, cacheRead: 0.30,  cacheWrite:  3.75 },
  'claude-sonnet-4-5':         { input:  3.00, output: 15.00, cacheRead: 0.30,  cacheWrite:  3.75 },
  'claude-haiku-4-5':          { input:  0.80, output:  4.00, cacheRead: 0.08,  cacheWrite:  1.00 },
  'claude-haiku-4-5-20251001': { input:  0.80, output:  4.00, cacheRead: 0.08,  cacheWrite:  1.00 },
};
const DEFAULT_PRICE = { input: 3.00, output: 15.00, cacheRead: 0.30, cacheWrite: 3.75 };

function calcCost(entry) {
  const p = PRICING[entry.model] || DEFAULT_PRICE;
  const M = 1_000_000;
  return (
    (entry.input_tokens       || 0) / M * p.input +
    (entry.output_tokens      || 0) / M * p.output +
    (entry.cache_read_tokens  || 0) / M * p.cacheRead +
    (entry.cache_write_tokens || 0) / M * p.cacheWrite
  );
}

function fmtCost(usd) {
  if (usd < 0.001) return '$0.00';
  const str = '$' + usd.toFixed(usd < 0.01 ? 4 : 2);
  if (usd >= 20)  return c('red', str);
  if (usd >= 5)   return c('yellow', str);
  return c('green', str);
}

function fmtNum(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'k';
  return String(n);
}

function fmt(n) {
  return n.toLocaleString('tr-TR');
}

// --- Bar chart (▓ karakterleri) ---
function bar(value, max, width = 20) {
  const filled = max > 0 ? Math.round((value / max) * width) : 0;
  return c('cyan', '▓'.repeat(filled)) + c('gray', '░'.repeat(width - filled));
}

function ctxBar(pct, width = 10) {
  const filled = Math.round((pct / 100) * width);
  const color = pct >= 80 ? 'red' : pct >= 50 ? 'yellow' : 'green';
  return c(color, '█'.repeat(filled)) + c('gray', '░'.repeat(width - filled));
}

// --- Section başlığı ---
function section(title) {
  console.log(`\n${b(c('cyan', '●'))} ${b(title)}`);
}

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

// --- Log oku ---
function readEntries() {
  try {
    const content = fs.readFileSync(LOG_FILE, 'utf8');
    const all = content
      .split('\n').filter(Boolean)
      .map((line) => { try { return JSON.parse(line); } catch { return null; } })
      .filter(Boolean);

    const bySession = new Map();
    for (const e of all) {
      const key = `${e.session_id}:${e.stage}`;
      const existing = bySession.get(key);
      if (!existing || e.output_tokens > existing.output_tokens) bySession.set(key, e);
    }
    return Array.from(bySession.values());
  } catch { return []; }
}

// --- Filtrele ---
function filterEntries(entries) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - filterDays);
  return entries.filter((e) => {
    if (new Date(e.timestamp) < cutoff) return false;
    if (filterStage && e.stage !== filterStage) return false;
    if (filterProject && e.project.toLowerCase() !== filterProject.toLowerCase()) return false;
    return true;
  });
}

// --- Tablo ---
function printTable(headers, rows, rightAlign = []) {
  // ANSI kodlarını sayım dışı bırak
  const visLen = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').length;

  const widths = headers.map((h, i) =>
    Math.max(visLen(h), ...rows.map((r) => visLen(String(r[i]))))
  );

  const pad = (s, i) => {
    const vl = visLen(String(s));
    const padding = ' '.repeat(widths[i] - vl);
    return rightAlign.includes(i) ? padding + s : s + padding;
  };

  const line = (l, m, r) => c('gray', l + widths.map((w) => '─'.repeat(w + 2)).join(m) + r);

  console.log(line('┌', '┬', '┐'));
  console.log(c('gray', '│') + ' ' + headers.map((h, i) => pad(b(h), i)).join(c('gray', ' │ ')) + c('gray', ' │'));
  console.log(line('├', '┼', '┤'));
  for (const r of rows) {
    console.log(c('gray', '│') + ' ' + r.map((cell, i) => pad(String(cell), i)).join(c('gray', ' │ ')) + c('gray', ' │'));
  }
  console.log(line('└', '┴', '┘'));
}

// --- Rapor ---
function main() {
  const all = readEntries();

  if (all.length === 0) {
    console.log(c('yellow', '⚠ Henüz kayıt yok. Bir session tamamlandığında log-usage.js otomatik kayıt yapar.'));
    return;
  }

  const entries = filterEntries(all);

  const filterDesc = [
    `Son ${filterDays} gün`,
    filterStage ? `stage: ${filterStage}` : null,
    filterProject ? `proje: ${filterProject}` : null,
  ].filter(Boolean).join(', ');

  console.log('');
  console.log(b(c('white', `╔══ Claude Code Kullanım Raporu ══ ${dim(filterDesc)} ══╗`)));

  if (entries.length === 0) {
    console.log(c('yellow', '  Filtre kriterlerine uyan kayıt bulunamadı.'));
    return;
  }

  // --- Stage bazlı ---
  const byStage = {};
  for (const e of entries) {
    if (!byStage[e.stage]) byStage[e.stage] = { input: 0, output: 0, total: 0, cost: 0 };
    byStage[e.stage].input  += e.input_tokens || 0;
    byStage[e.stage].output += e.output_tokens || 0;
    byStage[e.stage].total  += e.total_tokens;
    byStage[e.stage].cost   += calcCost(e);
  }
  const maxStageTotal = Math.max(...Object.values(byStage).map((d) => d.total));

  section('STAGE BAZLI');
  const stageRows = Object.entries(byStage)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([stage, d]) => [
      c('magenta', stage),
      fmtNum(d.output),
      `${bar(d.total, maxStageTotal, 12)} ${fmtNum(d.total)}`,
      fmtCost(d.cost),
    ]);
  printTable(['Stage', 'Output', 'Toplam', 'Maliyet'], stageRows, [1, 3]);

  // --- Proje bazlı ---
  const byProject = {};
  for (const e of entries) {
    if (!byProject[e.project]) byProject[e.project] = { total: 0, sessions: 0, cost: 0 };
    byProject[e.project].total    += e.total_tokens;
    byProject[e.project].sessions += 1;
    byProject[e.project].cost     += calcCost(e);
  }
  const maxProjTotal = Math.max(...Object.values(byProject).map((d) => d.total));

  section('PROJE BAZLI');
  const projRows = Object.entries(byProject)
    .sort((a, b) => b[1].total - a[1].total)
    .map(([proj, d]) => [
      c('blue', proj),
      `${bar(d.total, maxProjTotal, 12)} ${fmtNum(d.total)}`,
      String(d.sessions),
      fmtCost(d.cost),
    ]);
  printTable(['Proje', 'Toplam', 'Sess', 'Maliyet'], projRows, [2, 3]);

  // --- Trend ---
  const last7 = new Date();
  last7.setDate(last7.getDate() - 7);
  const trendEntries = all.filter((e) => new Date(e.timestamp) >= last7);
  const byDate = {};
  for (const e of trendEntries) {
    if (!byDate[e.date]) byDate[e.date] = { total: 0, cost: 0 };
    byDate[e.date].total += e.total_tokens;
    byDate[e.date].cost  += calcCost(e);
  }
  const trendData = Object.entries(byDate).sort((a, b) => b[0].localeCompare(a[0]));

  if (trendData.length > 0) {
    const maxTrend = Math.max(...trendData.map(([, d]) => d.total));
    section('SON 7 GÜNLÜK TREND');
    const trendRows = trendData.map(([date, d]) => [
      c('gray', date),
      `${bar(d.total, maxTrend, 14)} ${fmtNum(d.total)}`,
      fmtCost(d.cost),
    ]);
    printTable(['Tarih', 'Token', 'Maliyet'], trendRows, [2]);
  }

  // --- Session bazlı ---
  const bySess = new Map();
  for (const e of entries) {
    if (!bySess.has(e.session_id)) {
      bySess.set(e.session_id, { ts: e.timestamp, date: e.date, project: e.project, model: e.model, stages: [], total: 0, cost: 0, contextPct: 0, branch: null });
    }
    const s = bySess.get(e.session_id);
    s.stages.push(e.stage);
    s.total += e.total_tokens;
    s.cost  += calcCost(e);
    if (e.context_pct) s.contextPct = e.context_pct;
    if (e.git_branch)  s.branch = e.git_branch;
    if (new Date(e.timestamp) > new Date(s.ts)) s.ts = e.timestamp;
  }

  section('SESSION BAZLI DETAY');
  const sessList = Array.from(bySess.entries())
    .sort((a, b) => new Date(a[1].ts) - new Date(b[1].ts));

  const visLen = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').length;
  const maxProj = Math.max(...sessList.map(([, s]) => s.project.length));

  console.log(c('gray', `  ${'ID'.padEnd(8)}  ${'Tarih'.padEnd(10)}  ${'Proje'.padEnd(maxProj)}  ${'Stage'.padEnd(9)} ${'Token'.padStart(6)}  ${'Ctx'.padEnd(10)}  $`));
  console.log(c('gray', '  ' + '─'.repeat(65 + maxProj)));

  for (const [id, s] of sessList) {
    const idStr    = c('gray', id.slice(-8));
    const dateStr  = c('gray', s.date);
    const projStr  = c('blue', s.project.padEnd(maxProj));
    const stageStr = c('magenta', s.stages.join('+').padEnd(9));
    const tokenStr = fmtNum(s.total).padStart(6);
    const ctxStr   = s.contextPct
      ? `${ctxBar(s.contextPct, 5)}${String(s.contextPct).padStart(4)}%`
      : dim('─').padEnd(10);
    const costStr  = fmtCost(s.cost);
    console.log(`  ${idStr}  ${dateStr}  ${projStr}  ${stageStr} ${tokenStr}  ${ctxStr}  ${costStr}`);
    if (s.branch) {
      console.log(`  ${' '.repeat(8)}  ${' '.repeat(10)}  ${' '.repeat(maxProj)}  ${c('gray', '⎣ ' + s.branch)}`);
    }
  }

  // --- Model bazlı ---
  const byModel = {};
  for (const e of entries) {
    const m = e.model || 'unknown';
    if (!byModel[m]) byModel[m] = { total: 0, sessions: 0, cost: 0 };
    byModel[m].total    += e.total_tokens;
    byModel[m].sessions += 1;
    byModel[m].cost     += calcCost(e);
  }

  section('MODEL BAZLI');
  const modelRows = Object.entries(byModel)
    .sort((a, b) => b[1].cost - a[1].cost)
    .map(([m, d]) => [c('cyan', m), fmtNum(d.total), String(d.sessions), fmtCost(d.cost)]);
  printTable(['Model', 'Token', 'Session', 'Maliyet'], modelRows, [1, 2, 3]);

  // --- Tool profiling ---
  const allTools = {};
  for (const e of entries) {
    if (e.tools && typeof e.tools === 'object') {
      for (const [tool, count] of Object.entries(e.tools)) {
        allTools[tool] = (allTools[tool] || 0) + count;
      }
    }
  }
  if (Object.keys(allTools).length > 0) {
    const maxTool = Math.max(...Object.values(allTools));
    section('TOOL KULLANIMI');
    const sorted = Object.entries(allTools).sort((a, b) => b[1] - a[1]);
    for (const [tool, count] of sorted) {
      const label = (tool).padEnd(18);
      console.log(`  ${c('yellow', label)} ${bar(count, maxTool, 20)} ${b(String(count))}`);
    }
  }

  // --- Genel özet ---
  const grandTotal      = entries.reduce((s, e) => s + e.total_tokens, 0);
  const grandInput      = entries.reduce((s, e) => s + (e.input_tokens || 0), 0);
  const grandOutput     = entries.reduce((s, e) => s + (e.output_tokens || 0), 0);
  const grandCacheRead  = entries.reduce((s, e) => s + (e.cache_read_tokens || 0), 0);
  const grandCacheWrite = entries.reduce((s, e) => s + (e.cache_write_tokens || 0), 0);
  const grandCost       = entries.reduce((s, e) => s + calcCost(e), 0);

  section('ÖZET');
  console.log(`  ${dim('Input:        ')} ${fmtNum(grandInput).padStart(8)}   ${dim('(' + fmt(grandInput) + ')')}`);
  console.log(`  ${dim('Output:       ')} ${fmtNum(grandOutput).padStart(8)}   ${dim('(' + fmt(grandOutput) + ')')}`);
  console.log(`  ${dim('Cache Read:   ')} ${fmtNum(grandCacheRead).padStart(8)}   ${dim('(' + fmt(grandCacheRead) + ')')}`);
  console.log(`  ${dim('Cache Write:  ')} ${fmtNum(grandCacheWrite).padStart(8)}   ${dim('(' + fmt(grandCacheWrite) + ')')}`);
  console.log(`  ${c('gray', '─'.repeat(40))}`);
  console.log(`  ${b('Toplam Token: ')} ${b(fmtNum(grandTotal).padStart(8))}   ${dim(bySess.size + ' session')}`);
  console.log(`  ${b('TAHMİNİ MALİYET: ')} ${b(fmtCost(grandCost))}`);
  console.log('');
}

main();
