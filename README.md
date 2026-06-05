# claude-usage-tracker

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-green.svg)](https://nodejs.org)

Token usage tracking and cost analytics for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) sessions. Logs token consumption per session, project, stage, and model — with a `/report` slash command to view analytics directly in the terminal.

## What It Tracks

- **Output / Input / Cache Read / Cache Write tokens** per session
- **Project** — automatically inferred from the working directory
- **Stage** — speckit stage (specify, plan, implement, etc.) if used
- **Model** — which Claude model was used (Opus, Sonnet, Haiku)
- **Cost** — estimated USD cost based on current Anthropic pricing
- **Context window** — percentage of context window used
- **Git branch** — active branch during the session
- **Tool usage** — call counts per tool (Read, Edit, Bash, etc.)
- **Daily trend** — 7-day token usage chart

## Requirements

- [Node.js](https://nodejs.org) >= 18
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI

## Installation

```bash
git clone https://github.com/ctamyildirim/claude-usage-tracker.git
cd claude-usage-tracker
bash install.sh
```

Then merge the hooks from `settings.example.json` into your `~/.claude/settings.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Skill",
        "hooks": [
          {
            "type": "command",
            "command": "node \"$HOME/.claude/hooks/skill-stage-log.js\""
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"$HOME/.claude/hooks/log-usage.js\""
          }
        ]
      }
    ]
  }
}
```

Optionally, add the `/report` slash command by creating `~/.claude/commands/report.md`:

```
Run the usage report by executing this bash command and showing the output to the user:
```bash
node "~/.claude/hooks/report.js" $ARGUMENTS
```
Do not add any extra commentary — just show the command output as-is.
```

## Usage

```
/report                     # Last 30 days
/report --days 7            # Last 7 days
/report --project MyApp     # Filter by project
/report --stage implement   # Filter by stage
```

## Report Output

```
╔══ Claude Code Usage Report ══ Last 30 days ══╗

● BY STAGE
┌──────────┬────────┬──────────────────┬────────┐
│ Stage    │ Output │ Total            │ Cost   │
├──────────┼────────┼──────────────────┼────────┤
│ free-dev │  2.1k  │ ▓▓▓▓▓▓▓▓░░ 45k  │ $0.52  │
│ implement│  1.8k  │ ▓▓▓▓▓▓░░░░ 32k  │ $0.38  │
└──────────┴────────┴──────────────────┴────────┘

● BY PROJECT
┌──────────┬──────────────────┬──────┬────────┐
│ Project  │ Total            │ Sess │ Cost   │
├──────────┼──────────────────┼──────┼────────┤
│ MyApp    │ ▓▓▓▓▓▓▓▓░░ 45k  │    3 │ $0.52  │
└──────────┴──────────────────┴──────┴────────┘

● SUMMARY
  Input:          12.4k   (12,400)
  Output:          3.9k   (3,900)
  Cache Read:     28.7k   (28,700)
  Cache Write:       0    (0)
  ────────────────────────────────────────
  Total Tokens:   45.0k   3 sessions
  ESTIMATED COST:  $0.52
```

## How It Works

Uses Claude Code's [hook system](https://docs.anthropic.com/en/docs/claude-code/hooks):

1. **Stop hook** (`log-usage.js`) — fires when a session ends, reads the transcript, and appends a record to `~/.claude/usage-log.jsonl`
2. **PostToolUse hook** (`skill-stage-log.js`) — snapshots token counts when a speckit skill is invoked, enabling per-stage breakdown in multi-stage sessions
3. **`/report` command** — runs `report.js` to display a formatted analytics dashboard

## Files

| File | Description |
|------|-------------|
| `hooks/log-usage.js` | Stop hook — logs session token usage |
| `hooks/report.js` | CLI report generator with cost analytics |
| `hooks/skill-stage-log.js` | PostToolUse hook — stage-level token snapshots |
| `hooks/report-sessions.js` | Compact session-only report view |
| `settings.example.json` | Example hook configuration |
| `install.sh` | Installation script |

## Limitations

- `/clear` does **not** trigger the Stop hook — token usage for cleared sessions is not logged
- Old sessions logged before this tool was installed won't have `model` data
- Works with Claude Code only (relies on its hook system and transcript format)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

[MIT](LICENSE) - Cihan Tamyildirim
