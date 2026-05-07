# ai-a11y-audit

Multi-engine accessibility audit toolkit + EU 2018/1523 accessibility statement generator. Built for AI agents and humans who need comparable, comprehensive results — not just a single engine's view.

**Standards:** WCAG 2.2 · EN 301 549 v3.2.1 · EU Directive 2016/2102 · EU Implementing Decision 2018/1523

## What it does

For any URL, it runs **three independent checks** and merges the results:

1. **[axe-core](https://github.com/dequelabs/axe-core)** — broadest WCAG 2.2 ruleset, the de-facto standard
2. **[QualWeb](https://github.com/qualweb/core)** — W3C ACT rules (the engine used by the Finnish accessibility supervisor)
3. **Playwright manual probes** — things engines miss: focus visibility, target size (WCAG 2.2 SC 2.5.8), heading order, skip links, reflow at 320 CSS px

It then **deduplicates across engines** (same issue spotted by axe and QualWeb on the same element collapses to one finding), maps every result to the correct **WCAG 2.2 success criterion**, and produces a **prioritized English report** plus, optionally, a **Finnish or English accessibility statement** ready to paste into the [Traficom seloste form](https://eservices.traficom.fi/ContactForms/form/saavutettavuusseloste-tyokalu).

## Why combine engines

Single-engine audits miss things. axe and QualWeb overlap heavily but each catches rules the other doesn't, and neither tests dynamic behavior. By running all three plus Playwright probes, the toolkit gives a richer signal than any one tool alone — and matches what a Finnish authority audit (which runs QualWeb) will see, while also adding axe's broader ruleset and WCAG 2.2 coverage.

**Important caveat:** automated tools catch roughly 30–40% of real WCAG issues. This toolkit doesn't change that. The output report and accompanying [Claude skill](./claude-skill/SKILL.md) explicitly call out what still needs human review.

## Install

```bash
npm install -g ai-a11y-audit
npx playwright install chromium
```

Or run one-off via `npx`:

```bash
npx ai-a11y-audit https://example.fi
```

Requires Node ≥ 20.

## CLI usage

```bash
ai-a11y-audit <url> [options]
```

Options:

| Flag | Default | Description |
|---|---|---|
| `--viewport desktop\|mobile` | `desktop` | Viewport preset (1920×1080 or 360×800) |
| `--no-manual` | off | Skip Playwright manual probes (faster, less coverage) |
| `--output-dir <path>` | `./audit-output` | Where to write the audit folder |
| `--seloste` | off | Also generate FI + EN accessibility statements |
| `--service-name <name>` | — | Service name for seloste |
| `--service-provider <org>` | — | Service provider organisation for seloste |
| `--contact-email <email>` | — | Feedback contact email for seloste |

### Examples

```bash
# Plain audit
ai-a11y-audit https://example.fi

# Mobile audit
ai-a11y-audit https://example.fi --viewport mobile

# Full audit + Finnish/English seloste ready to paste
ai-a11y-audit https://example.fi --seloste \
  --service-name "Example service" \
  --service-provider "Example Oy" \
  --contact-email "saavutettavuus@example.fi"
```

### Output

```
audit-output/
└── example.fi-2026-05-07_12-34-56/
    ├── findings.json         # Unified, deduped, WCAG-mapped
    ├── report.md             # English audit report (severity-ranked)
    ├── seloste-fi.md         # Finnish accessibility statement (--seloste)
    ├── seloste-en.md         # English accessibility statement (--seloste)
    └── per-engine/
        ├── axe-core.json
        ├── qualweb.json
        └── manual-probes.json
```

Exit code `1` if any failures detected, `0` if clean.

## MCP server

For AI agents that speak [MCP](https://modelcontextprotocol.io):

```json
{
  "mcpServers": {
    "ai-a11y-audit": {
      "command": "npx",
      "args": ["-y", "ai-a11y-audit", "mcp"]
    }
  }
}
```

Tools exposed:

- `audit_url` — run the full audit on a URL
- `generate_seloste` — generate accessibility statement (FI or EN) from findings
- `list_wcag_criteria` — return the WCAG 2.2 catalogue used by the toolkit

## Claude Code skill

Drop [`claude-skill/SKILL.md`](./claude-skill/SKILL.md) into `~/.claude/skills/a11y-audit/SKILL.md` for a Claude Code skill that wraps the CLI and includes the manual-review checklist agents should walk through after the automated run.

## Programmatic API

```javascript
import { auditUrl } from 'ai-a11y-audit'

const result = await auditUrl('https://example.fi', {
  viewport: 'desktop',
  runManual: true,
  outputDir: './audit-output',
  selosteOptions: {
    serviceName: 'Example service',
    serviceProvider: 'Example Oy',
    contactEmail: 'saavutettavuus@example.fi',
  },
})

// result.unified.findings, result.unified.byCriterion, result.outputDir, ...
```

## What's covered vs. what isn't

**Engines test:**

- Most of WCAG 2.1 / 2.2 SCs that have programmatic checks (color contrast, alt presence, name/role/value, landmarks, labels, heading presence, ARIA validity, document language, focus order static analysis, …)
- Manual probes add: skip-link presence, heading-order skips, target size below 24×24 CSS px (WCAG 2.2 SC 2.5.8), focus visibility on tabbable elements, reflow at 320 CSS px

**Engines cannot test (require human review — see the [Claude skill](./claude-skill/SKILL.md) checklist):**

- Alt-text appropriateness (not just presence)
- Link-text meaningfulness (e.g. "click here" passes most engines)
- Heading hierarchy semantically reflecting content
- Form error message clarity and helpfulness
- Reading order on complex layouts
- Focus order through dynamic widgets (modals, menus, tabs)
- Hover/focus dismissibility (SC 1.4.13)
- Animation / motion / autoplay user impact
- Cognitive load and language plainness

## Roadmap (v0.2+)

- Crawl mode (`--crawl --max-urls 30 --depth 2`)
- HTML_CodeSniffer engine (via pa11y in HTML_CS-only mode)
- Authenticated-page support (cookie injection)
- Visual regression / screenshot diff
- More manual probes: dialog focus traps, hover/focus dismissibility, autoplay detection
- PDF report output (tagged, accessible)
- Swedish seloste

## Production targets

- **Sites under EU Directive 2016/2102** — public sector websites & mobile apps
- **Sites under Finnish Laki digitaalisten palvelujen tarjoamisesta 306/2019**
- **Private services voluntarily reaching EN 301 549 / EAA (European Accessibility Act, applies June 2025)**
- **AI agents auditing client sites** — outputs are designed to be machine-readable and human-readable simultaneously

## Comparison

| | This | [Salvia](https://github.com/accessibility-fi/salvia) | axe-core CLI alone | Pa11y |
|---|---|---|---|---|
| WCAG 2.2 | ✓ | ✗ (2.1 only) | ✓ | ✓ |
| Multiple engines | ✓ (3) | ✗ (1) | ✗ | ✓ (2) |
| Manual probes | ✓ | ✗ | ✗ | ✗ |
| Accessibility statement gen | ✓ | ✗ | ✗ | ✗ |
| MCP server | ✓ | ✗ | ✗ | ✗ |
| AI-agent friendly outputs | ✓ | ✗ | partial | partial |
| Single-runtime install | ✓ | ✗ (Docker + MSSQL) | ✓ | ✓ |
| Authority parity (FI) | ✓ (QualWeb included) | ✓ | ✗ | ✗ |

## License

MIT — see [LICENSE](./LICENSE).

## Contributing

Issues and PRs welcome. The toolkit is intentionally small; if you want a heavier feature (commercial dashboards, multi-tenant archive, etc.) build it as a layer on top.
