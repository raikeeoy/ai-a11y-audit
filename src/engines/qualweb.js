// QualWeb engine wrapper. Matches the engine the Finnish accessibility supervisor
// uses, so findings here are roughly what an authority audit will surface.
//
// QualWeb is published as CommonJS with no ESM `import` field in its exports
// map, so we load it via createRequire instead of a static import.

import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { QualWeb } = require('@qualweb/core')
const { ACTRules } = require('@qualweb/act-rules')

const VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 360, height: 800 },
}

export async function runQualweb(url, { viewport = 'desktop', timeoutMs = 120_000 } = {}) {
  const isMobile = viewport === 'mobile'
  const v = VIEWPORTS[viewport] ?? VIEWPORTS.desktop

  // Chromium's --no-sandbox disables the OS-level renderer sandbox. That's
  // fine in Docker/CI (where the process runs as root and can't use the
  // sandbox anyway) but dangerous on a developer workstation against arbitrary
  // URLs — a malicious page could exploit a Chromium bug and escape to the
  // host. Default off; opt in with AI_A11Y_NO_SANDBOX=1 for Docker/CI.
  const launchArgs = []
  if (process.env.AI_A11Y_NO_SANDBOX === '1') {
    launchArgs.push('--no-sandbox', '--disable-setuid-sandbox')
  }

  const qualweb = new QualWeb()
  const startedAt = new Date().toISOString()

  try {
    await qualweb.start(
      { maxConcurrency: 1, timeout: timeoutMs, monitor: false },
      { args: launchArgs, headless: 'new' },
    )

    const reports = await qualweb.evaluate({
      urls: [url],
      log: { console: false },
      viewport: {
        mobile: isMobile,
        landscape: !isMobile,
        resolution: { width: v.width, height: v.height },
      },
      modules: [new ACTRules({ levels: ['A', 'AA', 'AAA'] })],
    })

    // QualWeb keys reports by the resolved URL — which may differ from the
    // input (trailing slash, redirect target). Take the first report when
    // we're scanning a single URL.
    const reportKeys = Object.keys(reports)
    const report = reports[url] || reports[reportKeys[0]]
    if (!report) throw new Error(`QualWeb returned no reports for ${url}`)

    const findings = []
    const counts = { failed: 0, warning: 0, passed: 0, inapplicable: 0 }

    const actModule = report.modules?.['act-rules']
    if (actModule?.assertions) {
      for (const [code, rule] of Object.entries(actModule.assertions)) {
        const outcome = rule.metadata?.outcome
        if (outcome) counts[outcome] = (counts[outcome] || 0) + 1

        if (outcome !== 'failed' && outcome !== 'warning') continue

        const wcag = (rule.metadata?.['success-criteria'] || []).map((sc) => sc.name)
        const levels = (rule.metadata?.['success-criteria'] || [])
          .map((sc) => sc.level)
          .filter(Boolean)
        const level = levels.includes('AAA') && !levels.includes('AA') && !levels.includes('A')
          ? 'AAA'
          : levels.includes('AA')
            ? 'AA'
            : levels.includes('A')
              ? 'A'
              : 'best-practice'

        for (const result of rule.results || []) {
          if (result.verdict !== 'failed' && result.verdict !== 'warning') continue
          for (const el of result.elements || []) {
            findings.push({
              id: code,
              title: rule.name || code,
              description: rule.description || result.description || '',
              impact: outcome === 'failed' ? 'serious' : 'moderate',
              wcag,
              level,
              outcome,
              element: {
                selector: el.pointer || '',
                html: el.htmlCode || '',
                failureSummary: result.description || '',
              },
              help: rule.metadata?.url ? `See ACT rule: ${rule.metadata.url}` : '',
              helpUrl: rule.metadata?.url || '',
            })
          }
          // Some rules don't pin elements; keep the rule-level finding even so.
          if ((result.elements || []).length === 0) {
            findings.push({
              id: code,
              title: rule.name || code,
              description: rule.description || result.description || '',
              impact: outcome === 'failed' ? 'serious' : 'moderate',
              wcag,
              level,
              outcome,
              element: { selector: '', html: '', failureSummary: result.description || '' },
              help: rule.metadata?.url ? `See ACT rule: ${rule.metadata.url}` : '',
              helpUrl: rule.metadata?.url || '',
            })
          }
        }
      }
    }

    return {
      engine: 'qualweb',
      engineVersion: report.system?.module?.version ?? 'unknown',
      url,
      viewport,
      startedAt,
      finishedAt: new Date().toISOString(),
      counts,
      findings,
    }
  } finally {
    // Cleanup must not mask the original error.
    try { await qualweb.stop() } catch {}
  }
}
