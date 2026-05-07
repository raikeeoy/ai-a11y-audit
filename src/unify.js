// Merge findings from multiple engines into one deduped, WCAG-2.2-mapped list.
//
// Dedup key: (primary WCAG criterion, normalized selector). Same issue spotted
// by axe and QualWeb on the same element collapses to one finding with both
// engines listed as sources.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const wcagCatalogue = JSON.parse(
  readFileSync(join(__dirname, '..', 'references', 'wcag-2.2.json'), 'utf8'),
)

const IMPACT_RANK = { critical: 4, serious: 3, moderate: 2, minor: 1 }

export function unifyFindings(engineResults) {
  const byKey = new Map()

  for (const result of engineResults) {
    if (!result?.findings) continue

    for (const finding of result.findings) {
      const primaryWcag = (finding.wcag || []).find((w) => wcagCatalogue.criteria[w]) || null
      const selectorKey = normalizeSelector(finding.element?.selector || '')
      const key = `${primaryWcag || finding.id}::${selectorKey}`

      const existing = byKey.get(key)
      if (existing) {
        if (!existing.sources.includes(result.engine)) existing.sources.push(result.engine)
        if (
          (IMPACT_RANK[finding.impact] || 0) > (IMPACT_RANK[existing.impact] || 0)
        ) {
          existing.impact = finding.impact
        }
        if (finding.outcome === 'failed' && existing.outcome !== 'failed') {
          existing.outcome = 'failed'
        }
        for (const w of finding.wcag || []) {
          if (!existing.wcag.includes(w) && wcagCatalogue.criteria[w]) {
            existing.wcag.push(w)
          }
        }
        if (finding.element?.html && !existing.element.html) {
          existing.element.html = finding.element.html
        }
        if (finding.help && !existing.help) existing.help = finding.help
        continue
      }

      byKey.set(key, {
        sources: [result.engine],
        ruleIds: { [result.engine]: finding.id },
        title: finding.title,
        description: finding.description,
        impact: finding.impact,
        outcome: finding.outcome,
        wcag: (finding.wcag || []).filter((w) => wcagCatalogue.criteria[w]),
        primaryWcag,
        level: finding.level,
        element: { ...finding.element },
        help: finding.help,
        helpUrl: finding.helpUrl,
      })
    }
  }

  const findings = [...byKey.values()].sort((a, b) => {
    const impactDiff = (IMPACT_RANK[b.impact] || 0) - (IMPACT_RANK[a.impact] || 0)
    if (impactDiff !== 0) return impactDiff
    return (a.primaryWcag || '').localeCompare(b.primaryWcag || '')
  })

  const counts = {
    failed: findings.filter((f) => f.outcome === 'failed').length,
    warning: findings.filter((f) => f.outcome === 'warning').length,
    total: findings.length,
  }

  const byCriterion = groupByCriterion(findings)

  return {
    counts,
    findings,
    byCriterion,
    enginesRun: engineResults.map((r) => ({
      engine: r.engine,
      version: r.engineVersion,
      counts: r.counts,
    })),
  }
}

function normalizeSelector(sel) {
  return sel.trim().replace(/\s+/g, ' ').toLowerCase()
}

function groupByCriterion(findings) {
  const groups = {}
  for (const f of findings) {
    const sc = f.primaryWcag || 'unmapped'
    if (!groups[sc]) {
      groups[sc] = {
        criterion: sc,
        meta: wcagCatalogue.criteria[sc] || null,
        findings: [],
      }
    }
    groups[sc].findings.push(f)
  }
  return groups
}

export function getCriterionMeta(scId) {
  return wcagCatalogue.criteria[scId] || null
}

export function listCriteria() {
  return wcagCatalogue.criteria
}
