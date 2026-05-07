// Programmatic entry point. CLI and MCP server both call auditUrl().

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runAxe } from './engines/axe.js'
import { runQualweb } from './engines/qualweb.js'
import { runManualProbes } from './manual-probes.js'
import { unifyFindings } from './unify.js'
import { renderMarkdownReport } from './report.js'
import { renderSeloste } from './seloste.js'

export async function auditUrl(url, options = {}) {
  const {
    viewport = 'desktop',
    runManual = true,
    outputDir = null, // if set, writes files there; otherwise just returns objects
    selosteOptions = null, // if set, also generates seloste-fi.md and seloste-en.md
  } = options

  const startedAt = new Date().toISOString()
  const domain = safeDomain(url)

  // Engines run sequentially to avoid Chromium contention on lower-RAM hosts.
  // Two parallel headless browsers + QualWeb's own browser is too much for 8GB machines.
  const engineResults = []
  const errors = []

  for (const [name, fn] of [
    ['axe-core', () => runAxe(url, { viewport })],
    ['qualweb', () => runQualweb(url, { viewport })],
    ...(runManual ? [['manual-probes', () => runManualProbes(url, { viewport })]] : []),
  ]) {
    try {
      const r = await fn()
      engineResults.push(r)
    } catch (err) {
      errors.push({ engine: name, error: err.message || String(err) })
    }
  }

  const unified = unifyFindings(engineResults)
  const finishedAt = new Date().toISOString()

  const result = {
    url,
    domain,
    viewport,
    startedAt,
    finishedAt,
    engineResults,
    unified,
    errors,
  }

  if (outputDir) {
    const dir = join(outputDir, `${domain}-${dateStamp(startedAt)}`)
    await mkdir(dir, { recursive: true })
    await mkdir(join(dir, 'per-engine'), { recursive: true })

    await writeFile(
      join(dir, 'findings.json'),
      JSON.stringify(unified, null, 2),
      'utf8',
    )
    const reportMd = renderMarkdownReport({
      url,
      domain,
      unified,
      startedAt,
      finishedAt,
      viewport,
    })
    await writeFile(join(dir, 'report.md'), reportMd, 'utf8')

    for (const er of engineResults) {
      await writeFile(
        join(dir, 'per-engine', `${er.engine}.json`),
        JSON.stringify(er, null, 2),
        'utf8',
      )
    }
    if (errors.length > 0) {
      await writeFile(join(dir, 'errors.json'), JSON.stringify(errors, null, 2), 'utf8')
    }

    if (selosteOptions) {
      const fi = renderSeloste({ unified, language: 'fi', ...selosteOptions })
      const en = renderSeloste({ unified, language: 'en', ...selosteOptions })
      await writeFile(join(dir, 'seloste-fi.md'), fi, 'utf8')
      await writeFile(join(dir, 'seloste-en.md'), en, 'utf8')
    }

    result.outputDir = dir
  }

  return result
}

function safeDomain(url) {
  try {
    return new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_')
  } catch {
    return 'unknown-host'
  }
}

function dateStamp(iso) {
  return iso.replace(/[:.]/g, '-').replace('T', '_').slice(0, 19)
}

export { unifyFindings, renderMarkdownReport, renderSeloste }
