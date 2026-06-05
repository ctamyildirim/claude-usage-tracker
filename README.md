# claude-usage-tracker

Token usage tracking system for [Claude Code](https://claude.ai/code). Logs token consumption per session, project, stage, and model — with a `/report` slash command to view analytics.

## What it tracks

- **Output / Input / Cache Read / Cache Write tokens** per session
- **Project** — inferred from the working directory
- **Stage** — speckit stage (specify, plan, implement, etc.) if used
- **Model** — which Claude model was used
- **Date & trend** — daily token usage over time

## How it works

Uses Claude Code's hook system:

- **`Stop` hook** → `log-usage.js` fires when a session ends, reads the transcript, and appends a record to `~/.claude/usage-log.jsonl`
- **`PostToolUse` hook** → `skill-stage-log.js` snapshots token counts when a speckit skill is invoked, enabling per-stage breakdown
- **`/report` command** → runs `report.js` to display a formatted report in the terminal

## Installation

```bash
git clone https://github.com/YOUR_USERNAME/claude-usage-tracker.git
cd claude-usage-tracker
bash install.sh
```

Then merge the hooks from `settings.example.json` into your `~/.claude/settings.json`.

## Usage

```
/report              # Show last 30 days
/report --days 7     # Show last 7 days
/report --project MyApp
/report --stage implement
```

## Report output

```
=== Claude Code Kullanım Raporu (Son 30 gün) ===

STAGE BAZLI:
┌──────────┬────────┬────────┬────────┐
│ Stage    │  Input │ Output │ Toplam │
...

MODEL BAZLI:
┌───────────────────┬──────────────┬─────────┐
│ Model             │ Toplam Token │ Session │
...

GENEL ÖZET:
  Input:         0
  Output:        14.456
  Cache Read:    0
  Cache Write:   145.095
  Toplam:        14.456
```

## Files

| File | Description |
|------|-------------|
| `hooks/log-usage.js` | Stop hook — logs session token usage |
| `hooks/report.js` | CLI report generator |
| `hooks/skill-stage-log.js` | PostToolUse hook — stage-level token snapshots |
| `hooks/report-sessions.js` | Session-only report view |
| `settings.example.json` | Example hook configuration |
| `install.sh` | Install script |

## Limitations

- `/clear` does **not** trigger the Stop hook — token usage for cleared sessions is not logged
- Old sessions logged before this tool was installed won't have `model` data
- Works with Claude Code only (relies on its hook system and transcript format)
