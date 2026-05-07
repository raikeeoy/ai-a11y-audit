// axe-core engine wrapper. Runs axe via Playwright on a single URL.
// Returns findings normalized to the shape consumed by src/unify.js.

import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'

const VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 360, height: 800 },
}

export async function runAxe(url, { viewport = 'desktop', timeoutMs = 60_000 } = {}) {
  // browser and context declared outside the try so the finally block can
  // close whatever was created — even if newContext()/newPage() throws.
  let browser, context
  const startedAt = new Date().toISOString()

  try {
    browser = await chromium.launch({ headless: true })
    context = await browser.newContext({
      viewport: VIEWPORTS[viewport] ?? VIEWPORTS.desktop,
      isMobile: viewport === 'mobile',
      userAgent:
        'Mozilla/5.0 (compatible; ai-a11y-audit/0.1; +https://github.com/raikeeoy/ai-a11y-audit)',
    })
    const page = await context.newPage()
    await page.goto(url, { waitUntil: 'networkidle', timeout: timeoutMs })

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa', 'best-practice'])
      .analyze()

    const findings = []

    for (const v of results.violations) {
      for (const node of v.nodes) {
        findings.push(makeFinding(v, node, 'failed'))
      }
    }
    for (const v of results.incomplete) {
      for (const node of v.nodes) {
        findings.push(makeFinding(v, node, 'warning'))
      }
    }
    // We deliberately omit `passes` and `inapplicable` from findings — not actionable.

    return {
      engine: 'axe-core',
      engineVersion: results.testEngine?.version ?? 'unknown',
      url: results.url ?? url,
      viewport,
      startedAt,
      finishedAt: new Date().toISOString(),
      counts: {
        failed: results.violations.length,
        warning: results.incomplete.length,
        passed: results.passes.length,
        inapplicable: results.inapplicable.length,
      },
      findings,
    }
  } finally {
    // Cleanup must not mask the original error — swallow close() failures.
    try { if (context) await context.close() } catch {}
    try { if (browser) await browser.close() } catch {}
  }
}

function makeFinding(violation, node, outcome) {
  const wcag = (violation.tags || [])
    .map((t) => {
      // axe tags look like "wcag2aa", "wcag111", "wcag22aa"
      const m = t.match(/^wcag(\d{3,4})$/)
      if (!m) return null
      const digits = m[1]
      // 111 → 1.1.1, 1411 → 1.4.11, 2410 → 2.4.10
      if (digits.length === 3) return `${digits[0]}.${digits[1]}.${digits[2]}`
      return `${digits[0]}.${digits[1]}.${digits.slice(2)}`
    })
    .filter(Boolean)

  const level = (violation.tags || []).includes('wcag2aaa')
    ? 'AAA'
    : (violation.tags || []).some((t) => t.endsWith('aa'))
      ? 'AA'
      : (violation.tags || []).some((t) => t.endsWith('a'))
        ? 'A'
        : 'best-practice'

  return {
    id: violation.id,
    title: violation.help,
    description: violation.description,
    impact: violation.impact || 'moderate',
    wcag,
    level,
    outcome,
    element: {
      selector: Array.isArray(node.target) ? node.target.join(' ') : String(node.target ?? ''),
      html: node.html || '',
      failureSummary: node.failureSummary || '',
    },
    help: violation.help,
    helpUrl: violation.helpUrl,
  }
}
