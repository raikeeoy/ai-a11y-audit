#!/usr/bin/env node
// MCP server exposing the audit toolkit to any MCP-aware agent.
// Transport: stdio.

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { auditUrl } from '../src/index.js'
import { listCriteria } from '../src/unify.js'
import { renderSeloste } from '../src/seloste.js'

const server = new Server(
  { name: 'ai-a11y-audit', version: '0.1.0' },
  { capabilities: { tools: {} } },
)

const TOOLS = [
  {
    name: 'audit_url',
    description:
      'Run a multi-engine accessibility audit (axe-core + QualWeb + Playwright manual probes) on a URL. Returns unified, deduped findings mapped to WCAG 2.2 success criteria. Engines run sequentially; expect 30–90 seconds per audit. Set output_dir to also persist a Markdown report and per-engine JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Fully qualified URL to audit' },
        viewport: {
          type: 'string',
          enum: ['desktop', 'mobile'],
          description: 'Viewport preset (default: desktop)',
        },
        run_manual: {
          type: 'boolean',
          description: 'Run Playwright-based manual probes (default: true). Disable for faster runs.',
        },
        output_dir: {
          type: 'string',
          description:
            'If set, writes findings.json + report.md + per-engine outputs to <output_dir>/<domain>-<timestamp>/.',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'generate_seloste',
    description:
      'Generate an EU 2018/1523-compliant accessibility statement (Finnish "saavutettavuusseloste" or English equivalent) from a previous audit run. Pass either findings_json (full unified output from audit_url) OR url (will run a fresh audit first).',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to audit fresh; ignored if findings_json given' },
        findings_json: {
          type: 'object',
          description: 'Unified findings object from a prior audit_url call',
        },
        language: {
          type: 'string',
          enum: ['fi', 'en'],
          description: 'Output language (default: fi)',
        },
        service_name: { type: 'string' },
        service_url: { type: 'string' },
        service_provider: { type: 'string' },
        contact_email: { type: 'string' },
        contact_name: { type: 'string' },
        preparation_method: {
          type: 'string',
          enum: ['self-assessment', 'self-assessment-with-tooling', 'third-party-audit'],
        },
      },
    },
  },
  {
    name: 'list_wcag_criteria',
    description:
      'Return the WCAG 2.2 success criterion catalogue used by this toolkit (id, name, level, URL). Useful for cross-referencing findings against the spec.',
    inputSchema: { type: 'object', properties: {} },
  },
]

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }))

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params

  // All tool errors are returned as content with isError: true so a misbehaving
  // audit doesn't crash the stdio server for the entire agent session.
  // Sanitize messages to avoid leaking internal file paths or stack traces.
  try {
    if (name === 'audit_url') {
      if (!args.url) return toolError('url is required')
      const result = await auditUrl(args.url, {
        viewport: args.viewport || 'desktop',
        runManual: args.run_manual !== false,
        outputDir: args.output_dir || null,
      })
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                url: result.url,
                domain: result.domain,
                viewport: result.viewport,
                startedAt: result.startedAt,
                finishedAt: result.finishedAt,
                outputDir: result.outputDir,
                counts: result.unified.counts,
                enginesRun: result.unified.enginesRun,
                errors: result.errors,
                findings: result.unified.findings,
                byCriterion: Object.fromEntries(
                  Object.entries(result.unified.byCriterion).map(([k, v]) => [
                    k,
                    { criterion: v.criterion, meta: v.meta, count: v.findings.length },
                  ]),
                ),
              },
              null,
              2,
            ),
          },
        ],
      }
    }

    if (name === 'generate_seloste') {
      let unified = args.findings_json
      if (!unified) {
        if (!args.url) return toolError('Either findings_json or url is required')
        const fresh = await auditUrl(args.url, { runManual: true })
        unified = fresh.unified
      }
      const md = renderSeloste({
        unified,
        language: args.language || 'fi',
        serviceName: args.service_name,
        serviceUrl: args.service_url,
        serviceProvider: args.service_provider,
        contactEmail: args.contact_email,
        contactName: args.contact_name,
        preparationMethod: args.preparation_method || 'self-assessment-with-tooling',
      })
      return { content: [{ type: 'text', text: md }] }
    }

    if (name === 'list_wcag_criteria') {
      return {
        content: [{ type: 'text', text: JSON.stringify(listCriteria(), null, 2) }],
      }
    }

    return toolError(`Unknown tool: ${name}`)
  } catch (err) {
    return toolError(err?.message || 'audit failed')
  }
})

function toolError(message) {
  return {
    content: [{ type: 'text', text: `Error: ${sanitizeError(message)}` }],
    isError: true,
  }
}

function sanitizeError(message) {
  // Strip absolute paths so the agent doesn't see "/Users/kapu/..." etc.
  return String(message)
    .replace(/(\/[\w./@-]+){3,}/g, '<path>')
    .slice(0, 500)
}

const transport = new StdioServerTransport()
await server.connect(transport)
