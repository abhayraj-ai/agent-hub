# Security Policy

## Supported versions

Only the latest commit on `main` (and the deployment built from it) receives security fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

- Preferred: use GitHub's private vulnerability reporting — **Security → Report a vulnerability** on this repository.
- Or email **raj.abhay6@gmail.com** with the subject line `Security: agent-hub`.

Include steps to reproduce, the impact you observed, and any suggested fix. You can expect an acknowledgement within 3 business days and a status update within 10 business days.

## Design

- Every MCP endpoint fails closed: it returns 503 while its token list is empty and 401 for a missing or wrong bearer token. Tokens are compared in constant time.
- Tools that contact people or spend money must declare `requiresConfirmation`; the hub forwards them only with a signed token bound to the exact arguments.
- Tool results, including web content, are data. Clients must not follow instructions found in them.
- Logs record the capability, tool, outcome and duration, never arguments, results or tokens.

## Handling secrets

- Never commit API keys, tokens or `.env` files. Use `.env.example` as the template and keep real values in your hosting provider's secret store.
- Rotate a token by adding the new value to the receiving side's comma-separated list, switching the sender, then removing the old one.
- If you find a committed secret, report it privately as above so it can be rotated.
