#!/usr/bin/env node
// CLI entry point. Run `ai-a11y-audit https://example.com [options]`.

import { parseArgs } from 'node:util'
import { auditUrl } from '../src/index.js'

const HELP = `
ai-a11y-audit — multi-engine accessibility audit + seloste generator

Usage:
  ai-a11y-audit <url> [options]

Options:
  --viewport <desktop|mobile>   Viewport preset (default: desktop)
  --no-manual                   Skip Playwright manual probes (faster, less coverage)
  --output-dir <path>           Where to write output folder (default: ./audit-output)
  --seloste                     Also generate FI + EN accessibility statements
  --service-name <name>         Service name for seloste
  --service-provider <org>      Service provider organisation for seloste
  --contact-email <email>       Feedback contact email for seloste
  --contact-name <name>         Optional contact person name for seloste
  --quiet                       Suppress progress output
  -h, --help                    Show this help

Examples:
  ai-a11y-audit https://example.fi
  ai-a11y-audit https://example.fi --viewport mobile
  ai-a11y-audit https://example.fi --seloste \\
      --service-name "Example service" \\
      --service-provider "Example Oy" \\
      --contact-email "saavutettavuus@example.fi"
`

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    viewport: { type: 'string', default: 'desktop' },
    'no-manual': { type: 'boolean', default: false },
    'output-dir': { type: 'string', default: './audit-output' },
    seloste: { type: 'boolean', default: false },
    'service-name': { type: 'string' },
    'service-provider': { type: 'string' },
    'service-url': { type: 'string' },
    'contact-email': { type: 'string' },
    'contact-name': { type: 'string' },
    quiet: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
})

if (values.help || positionals.length === 0) {
  console.log(HELP)
  process.exit(values.help ? 0 : 1)
}

const url = positionals[0]
try {
  new URL(url)
} catch {
  console.error(`Invalid URL: ${url}`)
  process.exit(2)
}

const log = values.quiet ? () => {} : (...a) => console.error('[a11y]', ...a)

log(`Auditing ${url} (viewport: ${values.viewport})`)
log(`Engines: axe-core, qualweb${values['no-manual'] ? '' : ', manual-probes'}`)

const result = await auditUrl(url, {
  viewport: values.viewport,
  runManual: !values['no-manual'],
  outputDir: values['output-dir'],
  selosteOptions: values.seloste
    ? {
        serviceName: values['service-name'],
        serviceProvider: values['service-provider'],
        serviceUrl: values['service-url'] || url,
        contactEmail: values['contact-email'],
        contactName: values['contact-name'],
      }
    : null,
})

log(`Unified findings: ${result.unified.counts.total} (failed ${result.unified.counts.failed}, warning ${result.unified.counts.warning})`)
if (result.errors.length) {
  log(`Errors: ${result.errors.map((e) => e.engine).join(', ')}`)
}
if (result.outputDir) log(`Output: ${result.outputDir}`)

console.log(JSON.stringify({
  url: result.url,
  domain: result.domain,
  viewport: result.viewport,
  outputDir: result.outputDir,
  counts: result.unified.counts,
  errors: result.errors,
}, null, 2))

// Exit codes are part of the CLI contract:
//   0  no WCAG failures detected; safe for CI green
//   1  one or more WCAG failures detected
//   2  audit could not run (every engine failed) — distinguish a broken audit
//      from a clean site so CI doesn't mistake one for the other
const allEnginesFailed = result.engineResults.length === 0
if (allEnginesFailed) {
  log('All engines failed — audit could not run. See errors.json.')
  process.exit(2)
}
process.exit(result.unified.counts.failed > 0 ? 1 : 0)
