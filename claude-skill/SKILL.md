---
name: a11y-audit
description: Run a comprehensive accessibility audit on a URL. Use when the user asks to audit a website for accessibility, check WCAG compliance, generate an accessibility statement (saavutettavuusseloste), or prepare for an authority audit (EU Directive 2016/2102 / EN 301 549). Combines axe-core, QualWeb, and Playwright manual probes; maps findings to WCAG 2.2; can also generate the EU-template accessibility statement in Finnish or English.
---

# a11y-audit

Multi-engine accessibility audit + EU 2018/1523 statement generator. Wraps the [`ai-a11y-audit`](https://github.com/raikeeoy/ai-a11y-audit) CLI.

## When to invoke

- User asks for an accessibility audit, WCAG check, or compliance review
- User mentions Finnish supervisory bodies (AVI, Traficom) or "saavutettavuusseloste"
- User wants a comparable result to what an EU directive supervisor would produce
- User needs to publish or update an accessibility statement

## Prerequisites

The tool must be installed and Playwright browsers downloaded:

```bash
npm install -g ai-a11y-audit
npx playwright install chromium
```

Or use `npx ai-a11y-audit` for one-off runs.

## Running an audit

```bash
ai-a11y-audit https://client-site.fi --output-dir ./audit-output
```

Output folder: `./audit-output/<domain>-<timestamp>/` containing:
- `findings.json` — unified, deduped, mapped to WCAG 2.2
- `report.md` — English audit report, severity-ranked, grouped by SC
- `per-engine/{axe-core,qualweb,manual-probes}.json` — raw outputs

For mobile viewport: append `--viewport mobile`.

## Generating an accessibility statement

```bash
ai-a11y-audit https://client-site.fi --seloste \
  --service-name "Client Service" \
  --service-provider "Client Oy" \
  --contact-email "saavutettavuus@client.fi"
```

Adds `seloste-fi.md` and `seloste-en.md` — each section maps to a Traficom form field at <https://eservices.traficom.fi/ContactForms/form/saavutettavuusseloste-tyokalu>. The user copy-pastes section by section.

## Interpreting results

After running, **always read `report.md` and walk the user through the failures** — don't just report counts. Group by impact:

1. **Critical / Serious failures** — fix before any external audit.
2. **Moderate failures** — fix within reasonable time.
3. **Warnings** — need human judgement; engines flagged uncertainty.

## What this tool does NOT cover (manual review the agent must offer)

Automated tools catch ~30–40% of real WCAG issues. After running the CLI, the agent should offer to manually review:

- **Alt-text appropriateness** (not just presence) — fetch a few images, evaluate whether the alt actually describes the image's purpose in context
- **Link-text meaningfulness** — `find` all `<a>` elements, flag generic ones ("here", "click", "read more") for SC 2.4.4
- **Heading outline as a story** — does the document outline reflect content meaningfully?
- **Form-field error messages** — clarity, helpfulness, language register
- **Reading order on complex layouts** — particularly grids, cards, sidebars
- **Focus order through interactive components** — open modals, menus, tabs and trace
- **Hover/focus dismissibility** (SC 1.4.13) — tooltips/popups must be dismissible without moving pointer
- **Animation, motion, autoplay** — engines flag presence; evaluate user impact
- **Cognitive load and language plainness**

When relevant, drive Playwright (or this tool's manual-probes module) to reproduce dynamic states.

## Standards reference

- **WCAG 2.2** — https://www.w3.org/TR/WCAG22/
- **EN 301 549 v3.2.1** — European harmonised standard, web subset = WCAG 2.1 (2.2 transition pending in spec)
- **EU Directive 2016/2102** — accessibility of public-sector websites and apps
- **EU Implementing Decision 2018/1523** — model accessibility statement
- **Finnish law:** Laki digitaalisten palvelujen tarjoamisesta 306/2019
- **Finnish supervisor (general digital services):** Etelä-Suomen aluehallintovirasto (AVI), saavutettavuus@avi.fi, https://www.saavutettavuusvaatimukset.fi/
