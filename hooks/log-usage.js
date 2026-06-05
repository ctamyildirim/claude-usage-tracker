#!/usr/bin/env node
// Stop hook: session bitişinde token kullanımını ~/.claude/usage-log.jsonl'a kaydeder

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const HOME = os.homedir();
const STAGE_FILE = path.join(HOME, '.claude', 'current-stage.txt');
const LOG_FILE = path.join(HOME, '.claude', 'usage-log.jsonl');
const HISTORY_FILE = path.join(HOME, '.claude', 'stage-history.jsonl');

function extractProject(transcriptPath) {
  if (!transcriptPath) return 'unknown';
  // Format: .../projects/C--Users-Caretta-Desktop-Projects-Caps/...
  // "Projects-" segmentini bul, sonrasını al
  const match = transcriptPath.replace(/\\/g, '/').match(/Projects-([^/]+)/i);
  if (match) return match[1];
  // Alternatif: projects/ klasörü içindeki segment
  const seg = transcriptPath.replace(/\\/g, '/').match(/projects\/[^/]+-([^/-]+)/);
  if (seg) return seg[1];
  return 'unknown';
}

function readStage() {
  try {
    return fs.readFileSync(STAGE_FILE, 'utf8').trim() || 'unknown';
  } catch {
    return 'unknown';
  }
}

function sumTokensFromTranscript(transcriptPath) {
  if (!transcriptPath) return null;
  try {
    const content = fs.readFileSync(transcriptPath, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    let outputTokens = 0;
    let cacheWriteTokens = 0;
    let model = null;
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (entry.type === 'assistant' && entry.message?.usage) {
          outputTokens += entry.message.usage.output_tokens || 0;
          cacheWriteTokens += entry.message.usage.cache_creation_input_tokens || 0;
          if (entry.message.model) model = entry.message.model;
        }
      } catch {}
    }
    return { outputTokens, cacheWriteTokens, model };
  } catch {
    return null;
  }
}

function readHistory(transcriptPath) {
  try {
    const content = fs.readFileSync(HISTORY_FILE, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    const result = [];
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (entry.transcript_path === transcriptPath) {
          result.push(entry);
        }
      } catch {}
    }
    // Zaman sırasına göre sırala
    return result.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  } catch {
    return [];
  }
}

function removeHistoryEntries(transcriptPath) {
  try {
    const content = fs.readFileSync(HISTORY_FILE, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    const remaining = lines.filter((line) => {
      try {
        const entry = JSON.parse(line);
        return entry.transcript_path !== transcriptPath;
      } catch {
        return true;
      }
    });
    fs.writeFileSync(HISTORY_FILE, remaining.length ? remaining.join('\n') + '\n' : '', 'utf8');
  } catch {}
}

function upsertLog(entries) {
  let lines = [];
  try {
    lines = fs.readFileSync(LOG_FILE, 'utf8').split('\n').filter(Boolean);
  } catch {}

  for (const entry of entries) {
    const key = `${entry.session_id}:${entry.stage}`;
    const idx = lines.findIndex((l) => {
      try {
        const e = JSON.parse(l);
        return `${e.session_id}:${e.stage}` === key;
      } catch {
        return false;
      }
    });
    if (idx !== -1) {
      lines[idx] = JSON.stringify(entry);
    } else {
      lines.push(JSON.stringify(entry));
    }
  }

  fs.writeFileSync(LOG_FILE, lines.join('\n') + '\n', 'utf8');
}

async function main() {
  let rawData = '';

  const rl = readline.createInterface({ input: process.stdin });
  for await (const line of rl) {
    rawData += line;
  }

  let data = {};
  try {
    data = JSON.parse(rawData);
  } catch {
    // stdin parse edilemedi, boş devam
  }

  const sessionId = data.session_id || 'unknown';
  const transcriptPath = data.transcript_path || null;
  const usage = data.usage || null;

  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let model = null;

  // Her zaman transcript'ten model ve cache_write al
  const fromTranscript = sumTokensFromTranscript(transcriptPath);
  if (fromTranscript) {
    cacheWriteTokens = fromTranscript.cacheWriteTokens;
    model = fromTranscript.model;
  }

  if (usage) {
    inputTokens = usage.input_tokens || 0;
    outputTokens = usage.output_tokens || 0;
    cacheReadTokens = usage.cache_read_input_tokens || 0;
    cacheWriteTokens = usage.cache_creation_input_tokens || cacheWriteTokens;
  } else {
    // Fallback: transcript'ten output_tokens topla
    if (fromTranscript) {
      outputTokens = fromTranscript.outputTokens;
    }
  }

  const project = extractProject(transcriptPath);
  const user = os.userInfo().username;
  const now = new Date();

  // Stage history kontrol
  const history = transcriptPath ? readHistory(transcriptPath) : [];

  if (history.length > 0) {
    // Multi-stage: her stage için output_tokens diff'i hesapla
    const logEntries = [];
    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      const nextSnapshot = i + 1 < history.length
        ? history[i + 1].token_snapshot
        : outputTokens;
      const stageOutput = Math.max(0, nextSnapshot - h.token_snapshot);
      const isLast = i === history.length - 1;

      logEntries.push({
        timestamp: now.toISOString(),
        date: now.toISOString().slice(0, 10),
        session_id: sessionId,
        user,
        project,
        stage: h.stage,
        model: model || 'unknown',
        input_tokens: isLast ? inputTokens : 0,
        output_tokens: stageOutput,
        cache_read_tokens: isLast ? cacheReadTokens : 0,
        cache_write_tokens: isLast ? cacheWriteTokens : 0,
        total_tokens: (isLast ? inputTokens : 0) + stageOutput,
      });
    }

    upsertLog(logEntries);
    removeHistoryEntries(transcriptPath);
  } else {
    // Fallback: tek kayıt (history yoksa)
    const stage = readStage();
    const totalTokens = inputTokens + outputTokens;

    upsertLog([{
      timestamp: now.toISOString(),
      date: now.toISOString().slice(0, 10),
      session_id: sessionId,
      user,
      project,
      stage,
      model: model || 'unknown',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cache_read_tokens: cacheReadTokens,
      cache_write_tokens: cacheWriteTokens,
      total_tokens: totalTokens,
    }]);
  }
}

main().catch((err) => {
  // Hook hataları sessizce logla, Claude Code akışını bozma
  try {
    fs.appendFileSync(
      path.join(HOME, '.claude', 'hooks-error.log'),
      `[${new Date().toISOString()}] log-usage error: ${err.message}\n`
    );
  } catch {}
  process.exit(0);
});
