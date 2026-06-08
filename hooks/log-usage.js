#!/usr/bin/env node
// Stop hook: logs token usage to ~/.claude/usage-log.jsonl when a session ends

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
  // Find the "Projects-" segment and extract the project name
  const match = transcriptPath.replace(/\\/g, '/').match(/Projects-([^/]+)/i);
  if (match) return match[1];
  // Alternative: segment inside the projects/ directory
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

const CONTEXT_WINDOW = {
  'claude-opus-4-6':           200_000,
  'claude-sonnet-4-6':         200_000,
  'claude-sonnet-4-5':         200_000,
  'claude-haiku-4-5':          200_000,
  'claude-haiku-4-5-20251001': 200_000,
};
const DEFAULT_CONTEXT_WINDOW = 200_000;

function sumTokensFromTranscript(transcriptPath) {
  if (!transcriptPath) return null;
  try {
    const content = fs.readFileSync(transcriptPath, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    let model = null;
    let lastContextSize = 0;
    const branches = new Set();
    const toolCounts = {};
    // Deduplicate by message.id — keep last entry per ID (highest token counts)
    const byMsgId = new Map();
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (entry.type === 'assistant' && entry.message?.usage) {
          const mid = entry.message.id || `_anon_${byMsgId.size}`;
          byMsgId.set(mid, entry);
          if (entry.message.model) model = entry.message.model;
        }
        if (entry.gitBranch && entry.gitBranch !== 'HEAD') {
          branches.add(entry.gitBranch);
        }
      } catch {}
    }
    // Sum tokens from deduplicated messages
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    for (const entry of byMsgId.values()) {
      const u = entry.message.usage;
      inputTokens += u.input_tokens || 0;
      outputTokens += u.output_tokens || 0;
      cacheReadTokens += u.cache_read_input_tokens || 0;
      cacheWriteTokens += u.cache_creation_input_tokens || 0;
      lastContextSize = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      if (Array.isArray(entry.message.content)) {
        for (const block of entry.message.content) {
          if (block.type === 'tool_use') {
            toolCounts[block.name] = (toolCounts[block.name] || 0) + 1;
          }
        }
      }
    }
    const maxCtx = CONTEXT_WINDOW[model] || DEFAULT_CONTEXT_WINDOW;
    const contextPct = lastContextSize > 0 ? Math.round(lastContextSize / maxCtx * 100) : 0;
    const gitBranch = branches.size > 0 ? Array.from(branches).join(',') : null;
    return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, model, lastContextSize, contextPct, gitBranch, toolCounts };
  } catch {
    return null;
  }
}

function normPath(p) { return p ? p.replace(/\\/g, '/') : ''; }

function readHistory(transcriptPath) {
  const normTarget = normPath(transcriptPath);
  try {
    const content = fs.readFileSync(HISTORY_FILE, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    const result = [];
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (normPath(entry.transcript_path) === normTarget) {
          result.push(entry);
        }
      } catch {}
    }
    // Sort by timestamp
    return result.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  } catch {
    return [];
  }
}

function removeHistoryEntries(transcriptPath) {
  const normTarget = normPath(transcriptPath);
  try {
    const content = fs.readFileSync(HISTORY_FILE, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    const remaining = lines.filter((line) => {
      try {
        const entry = JSON.parse(line);
        return normPath(entry.transcript_path) !== normTarget;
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
    // Failed to parse stdin, continue with empty data
  }

  const sessionId = data.session_id || 'unknown';
  const transcriptPath = data.transcript_path || null;
  const usage = data.usage || null;

  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let model = null;
  let lastContextSize = 0;
  let contextPct = 0;
  let gitBranch = null;
  let toolCounts = {};

  // Transcript is always the primary source — Stop hook usage data is unreliable (input is always 0)
  const fromTranscript = sumTokensFromTranscript(transcriptPath);
  if (fromTranscript) {
    inputTokens = fromTranscript.inputTokens;
    outputTokens = fromTranscript.outputTokens;
    cacheReadTokens = fromTranscript.cacheReadTokens;
    cacheWriteTokens = fromTranscript.cacheWriteTokens;
    model = fromTranscript.model;
    lastContextSize = fromTranscript.lastContextSize;
    contextPct = fromTranscript.contextPct;
    gitBranch = fromTranscript.gitBranch;
    toolCounts = fromTranscript.toolCounts;
  } else if (usage) {
    // Fall back to Stop hook usage data if transcript is unreadable
    inputTokens = usage.input_tokens || 0;
    outputTokens = usage.output_tokens || 0;
    cacheReadTokens = usage.cache_read_input_tokens || 0;
    cacheWriteTokens = usage.cache_creation_input_tokens || 0;
  }

  const project = extractProject(transcriptPath);
  const user = os.userInfo().username;
  const now = new Date();

  // Check stage history
  const history = transcriptPath ? readHistory(transcriptPath) : [];

  if (history.length > 0) {
    // Multi-stage: calculate output_tokens diff for each stage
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
        last_context_size: isLast ? lastContextSize : 0,
        context_pct: isLast ? contextPct : 0,
        git_branch: gitBranch,
        tools: isLast ? toolCounts : {},
      });
    }

    upsertLog(logEntries);
    removeHistoryEntries(transcriptPath);
  } else {
    // Fallback: single entry (no history) — stage unknown, current-stage.txt may be stale
    const stage = 'free-dev';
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
      last_context_size: lastContextSize,
      context_pct: contextPct,
      git_branch: gitBranch,
      tools: toolCounts,
    }]);
  }
}

main().catch((err) => {
  // Log hook errors silently, never disrupt Claude Code workflow
  try {
    fs.appendFileSync(
      path.join(HOME, '.claude', 'hooks-error.log'),
      `[${new Date().toISOString()}] log-usage error: ${err.message}\n`
    );
  } catch {}
  process.exit(0);
});
