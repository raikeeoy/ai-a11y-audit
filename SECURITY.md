# Security policy

## Reporting a vulnerability

If you've found a security issue in `ai-a11y-audit`, please report it **privately** so we can fix it before it's disclosed publicly.

**Preferred channel:** [GitHub Security Advisories — private vulnerability reporting](https://github.com/raikeeoy/ai-a11y-audit/security/advisories/new). This goes directly to the maintainer and is not visible to the public.

**Alternative:** email `kapu@raikee.fi` with subject `[ai-a11y-audit] security`.

Please include:

- A description of the issue and its potential impact
- Steps to reproduce (proof-of-concept code or commands welcome)
- Affected versions, if known
- Whether you intend to publish a CVE or advisory yourself

## What to expect

This is a side-project maintained by one person. Response targets are aspirational, not contractual:

| | Target |
|---|---|
| Initial acknowledgement | within 5 working days |
| Triage decision (accept / decline / need more info) | within 10 working days |
| Fix release for accepted critical issues | within 30 days |

If the issue is in a transitive dependency (e.g. a Chromium / Playwright / QualWeb bug), I'll typically link upstream and track their fix rather than patch around it.

## Scope

In scope:

- Code in this repository (`src/`, `bin/`, `mcp/`, `.github/`)
- The CLI's behavior on user-controlled input (URLs, CLI args, env vars)
- The MCP server's behavior on agent-supplied tool arguments
- Output documents (Markdown reports, accessibility statements) when consumed by other tools
- Dependency manifest (`package.json` / `package-lock.json`)

Out of scope (forward upstream):

- Vulnerabilities in `axe-core`, `@qualweb/*`, `playwright`, or other dependencies — report to those projects directly. We track via Dependabot.
- Issues caused by running the tool with `AI_A11Y_NO_SANDBOX=1` against untrusted URLs — that flag is documented as opt-in for trusted CI/Docker contexts.

## License and disclosure

This project is MIT-licensed (see [LICENSE](./LICENSE)). After a fix is released, you're welcome to publish your write-up; coordinated disclosure is appreciated but not required. Credit will be given in the release notes if you want it.
