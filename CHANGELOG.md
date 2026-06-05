# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 2026-06-05

### Added

- **Stop hook** (`log-usage.js`) — logs token usage per session to `~/.claude/usage-log.jsonl`
- **PostToolUse hook** (`skill-stage-log.js`) — captures per-stage token snapshots for multi-stage sessions
- **Report generator** (`report.js`) — CLI analytics dashboard with stage, project, model, trend, and tool breakdowns
- **Session report** (`report-sessions.js`) — compact session-level token summary
- **Install script** (`install.sh`) — one-command setup
- Token cost estimation for Claude Opus 4.6, Sonnet 4.6/4.5, and Haiku 4.5
- Context window usage percentage tracking
- Git branch tracking per session
- Tool usage profiling (call counts per tool)
- CLI filters: `--days`, `--stage`, `--project`
