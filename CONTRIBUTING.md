# Contributing to claude-usage-tracker

Thanks for your interest in contributing! Here's how you can help.

## How to Contribute

1. **Fork** the repository
2. **Create a branch** for your change (`git checkout -b feature/my-feature`)
3. **Make your changes** and test them locally
4. **Commit** with a clear message describing what you changed
5. **Push** to your fork and open a **Pull Request**

## Development Setup

```bash
git clone https://github.com/<your-username>/claude-usage-tracker.git
cd claude-usage-tracker
bash install.sh
```

No dependencies to install — the project uses only Node.js built-in modules.

## Coding Style

- Pure Node.js (no external dependencies)
- Use `const`/`let`, no `var`
- Hooks must fail silently — never break the Claude Code workflow
- Keep output formatting consistent with existing report styles

## Reporting Issues

- Use the [bug report template](.github/ISSUE_TEMPLATE/bug_report.md) for bugs
- Use the [feature request template](.github/ISSUE_TEMPLATE/feature_request.md) for ideas
- Include your Node.js version and OS when reporting bugs

## Pull Request Process

1. Ensure your code works with `node hooks/report.js --days 7`
2. Update documentation if you change behavior
3. Keep PRs focused — one feature or fix per PR
4. PRs are reviewed by maintainers before merging
