# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| 1.0.x   | Yes       |

## Reporting a Vulnerability

If you discover a security vulnerability, please report it responsibly:

1. **Do not** open a public GitHub issue
2. Email the maintainer or use [GitHub Security Advisories](https://github.com/ctamyildirim/claude-usage-tracker/security/advisories/new)
3. Include a description of the vulnerability and steps to reproduce

You can expect an initial response within 48 hours. We will work with you to understand and address the issue before any public disclosure.

## Scope

This project runs locally and reads/writes files under `~/.claude/`. It does not make network requests or handle user authentication. Security concerns are primarily around:

- File path handling (path traversal)
- Safe parsing of JSONL data
- Ensuring hooks fail silently without exposing sensitive data
