#!/usr/bin/env bash
# claude-usage-tracker installer

set -e

HOOKS_DIR="$HOME/.claude/hooks"
COMMANDS_DIR="$HOME/.claude/commands"

echo "Installing claude-usage-tracker..."

# Create dirs
mkdir -p "$HOOKS_DIR"
mkdir -p "$COMMANDS_DIR"

# Copy hooks
cp hooks/log-usage.js "$HOOKS_DIR/log-usage.js"
cp hooks/report.js "$HOOKS_DIR/report.js"
cp hooks/skill-stage-log.js "$HOOKS_DIR/skill-stage-log.js"
cp hooks/report-sessions.js "$HOOKS_DIR/report-sessions.js"

echo ""
echo "Hooks installed to $HOOKS_DIR"
echo ""
echo "Next steps:"
echo "  1. Merge the hooks section from settings.example.json into your ~/.claude/settings.json"
echo "  2. Add the /report command to ~/.claude/commands/report.md:"
echo ""
echo '     Run the usage report by executing this bash command and showing the output to the user:'
echo '     ```bash'
echo '     node "~/.claude/hooks/report.js" $ARGUMENTS'
echo '     ```'
echo '     Do not add any extra commentary — just show the command output as-is.'
echo ""
echo "Done! Use /report in Claude Code to see token usage."
