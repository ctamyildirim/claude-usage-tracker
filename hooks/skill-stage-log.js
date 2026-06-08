#!/usr/bin/env node
// PostToolUse hook: takes a token snapshot when a speckit skill is invoked, writes to stage-history.jsonl

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const HOME = os.homedir();
const HISTORY_FILE = path.join(HOME, '.claude', 'stage-history.jsonl');

const STAGE_MAP = {
  'speckit.specify': 'specify',
  'speckit.clarify': 'clarify',
  'speckit.plan': 'plan',
  'speckit.design': 'design',
  'speckit.implement': 'implement',
  'speckit.review': 'review',
  'speckit.qa': 'test',
  'speckit.simplify': 'simplify',
  'speckit.analyze': 'analyze',
  'speckit.checklist': 'checklist',
  'speckit.constitution': 'constitution',
  'speckit.tasks': 'tasks',
  'speckit.taskstoissues': 'taskstoissues',
};

function findLatestTranscript() {
  const projectsDir = path.join(HOME, '.claude', 'projects');
  const candidates = [];
  try {
    const projects = fs.readdirSync(projectsDir);
    for (const proj of projects) {
      const projDir = path.join(projectsDir, proj);
      try {
        const files = fs.readdirSync(projDir);
        for (const f of files) {
          if (!f.endsWith('.jsonl')) continue;
          const fp = path.join(projDir, f);
          try {
            const stat = fs.statSync(fp);
            candidates.push({ path: fp, mtime: stat.mtimeMs });
          } catch {}
        }
      } catch {}
    }
  } catch {}
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.mtime - a.mtime);
  return candidates[0].path;
}

function sumOutputTokens(transcriptPath) {
  if (!transcriptPath) return 0;
  try {
    const content = fs.readFileSync(transcriptPath, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    // Deduplicate by message.id — must match log-usage.js logic
    const byMsgId = new Map();
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (entry.type === 'assistant' && entry.message?.usage?.output_tokens) {
          const mid = entry.message.id || `_anon_${byMsgId.size}`;
          byMsgId.set(mid, entry.message.usage.output_tokens);
        }
      } catch {}
    }
    let total = 0;
    for (const tokens of byMsgId.values()) total += tokens;
    return total;
  } catch {
    return 0;
  }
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
    process.exit(0);
  }

  const skillName = data.tool_input?.skill;
  if (!skillName || !skillName.startsWith('speckit.')) {
    process.exit(0);
  }

  const stage = STAGE_MAP[skillName];
  if (!stage) {
    process.exit(0);
  }

  const sessionId = data.session_id || 'unknown';
  const transcriptPath = findLatestTranscript();
  const tokenSnapshot = sumOutputTokens(transcriptPath);

  const entry = {
    session_id: sessionId,
    stage,
    token_snapshot: tokenSnapshot,
    transcript_path: transcriptPath,
    timestamp: new Date().toISOString(),
  };

  fs.appendFileSync(HISTORY_FILE, JSON.stringify(entry) + '\n', 'utf8');
}

main().catch((err) => {
  try {
    fs.appendFileSync(
      path.join(HOME, '.claude', 'hooks-error.log'),
      `[${new Date().toISOString()}] skill-stage-log error: ${err.message}\n`
    );
  } catch {}
  process.exit(0);
});
