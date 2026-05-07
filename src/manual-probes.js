// Manual-review probes via Playwright. Catches things static rule engines
// can't easily check: dynamic focus behavior, reflow at zoom, target sizes,
// heading order, skip links.
//
// Output shape matches the engine wrappers in src/engines/, so unify.js can
// consume probe findings the same way.

import { chromium } from 'playwright'

const VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 360, height: 800 },
}

const MIN_TARGET_PX = 24 // WCAG 2.2 SC 2.5.8 Target Size (Minimum)
const MAX_FOCUS_TABS = 60 // cap tabbing to keep runs bounded

export async function runManualProbes(url, { viewport = 'desktop', timeoutMs = 60_000 } = {}) {
  // Declared outside the try so finally can clean up partial init.
  let browser, context
  const startedAt = new Date().toISOString()
  const findings = []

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

    findings.push(...(await checkSkipLink(page)))
    findings.push(...(await checkHeadingOrder(page)))
    findings.push(...(await checkTargetSize(page)))
    findings.push(...(await checkFocusVisible(page)))
    findings.push(...(await checkReflow(page, context)))

    return {
      engine: 'manual-probes',
      engineVersion: '0.1',
      url,
      viewport,
      startedAt,
      finishedAt: new Date().toISOString(),
      counts: {
        failed: findings.filter((f) => f.outcome === 'failed').length,
        warning: findings.filter((f) => f.outcome === 'warning').length,
      },
      findings,
    }
  } finally {
    try { if (context) await context.close() } catch {}
    try { if (browser) await browser.close() } catch {}
  }
}

async function checkSkipLink(page) {
  // SC 2.4.1 Bypass Blocks — typical mechanism is a skip-to-content link
  // that becomes visible when focused as the first tab stop.
  const result = await page.evaluate(() => {
    const focusables = document.querySelectorAll(
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
    )
    const first = focusables[0]
    if (!first) return { found: false, text: '', href: '', visible: false }
    const text = (first.textContent || '').trim().toLowerCase()
    const href = first.getAttribute?.('href') || ''
    const looksLikeSkip = /skip|hyppää|hoppa/.test(text) && href.startsWith('#')
    return { found: looksLikeSkip, text, href }
  })

  if (!result.found) {
    return [
      finding({
        id: 'manual-skip-link',
        title: 'No skip-to-content link detected',
        description:
          'The first focusable element is not a recognizable skip link. Users who navigate by keyboard or assistive tech may have to tab through the entire site header on every page.',
        wcag: ['2.4.1'],
        level: 'A',
        impact: 'moderate',
        outcome: 'warning',
        selector: 'body > *:first-focusable',
      }),
    ]
  }
  return []
}

async function checkHeadingOrder(page) {
  // SC 1.3.1 / 2.4.6 — heading levels should not skip (h1 → h3 without h2 etc.).
  // Engines flag missing h1; this catches sequence breaks.
  const issues = await page.evaluate(() => {
    const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
    const problems = []
    let prevLevel = 0
    let h1Count = 0
    for (const h of headings) {
      const level = Number(h.tagName.substring(1))
      if (level === 1) h1Count++
      if (prevLevel && level > prevLevel + 1) {
        problems.push({
          type: 'skip',
          text: (h.textContent || '').trim().slice(0, 80),
          tag: h.tagName.toLowerCase(),
          prevLevel,
          level,
        })
      }
      prevLevel = level
    }
    return { problems, h1Count, totalHeadings: headings.length }
  })

  const out = []
  if (issues.h1Count === 0) {
    out.push(
      finding({
        id: 'manual-no-h1',
        title: 'Page has no H1',
        description: 'Each page should have exactly one H1 element identifying its primary topic.',
        wcag: ['2.4.6', '1.3.1'],
        level: 'AA',
        impact: 'moderate',
        outcome: 'failed',
        selector: 'body',
      }),
    )
  }
  if (issues.h1Count > 1) {
    out.push(
      finding({
        id: 'manual-multiple-h1',
        title: `Page has ${issues.h1Count} H1 elements`,
        description: 'Multiple H1s can confuse the document outline. Demote all but the primary one.',
        wcag: ['2.4.6'],
        level: 'AA',
        impact: 'minor',
        outcome: 'warning',
        selector: 'h1',
      }),
    )
  }
  for (const p of issues.problems) {
    out.push(
      finding({
        id: 'manual-heading-skip',
        title: `Heading level skips from H${p.prevLevel} to H${p.level}`,
        description: `"${p.text}" — heading levels should not jump. Use sequential nesting so the document outline is comprehensible to screen readers.`,
        wcag: ['1.3.1'],
        level: 'A',
        impact: 'moderate',
        outcome: 'failed',
        selector: p.tag,
      }),
    )
  }
  return out
}

async function checkTargetSize(page) {
  // SC 2.5.8 Target Size (Minimum) — interactive targets should be at least 24×24 CSS px,
  // with documented exceptions (inline links, user-agent defaults, equivalent target nearby).
  const small = await page.evaluate((minPx) => {
    const interactive = [
      ...document.querySelectorAll(
        'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"]',
      ),
    ]
    const out = []
    for (const el of interactive) {
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) continue // not visible — skip
      // crude inline-text exception: links inside flowing text bodies
      const isInlineLink =
        el.tagName === 'A' &&
        el.parentElement &&
        /^(P|LI|TD|TH|SPAN|EM|STRONG)$/.test(el.parentElement.tagName)
      if (isInlineLink) continue
      if (rect.width < minPx || rect.height < minPx) {
        out.push({
          tag: el.tagName.toLowerCase(),
          text: accessibleNameFor(el),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          selector: cssPath(el),
        })
        if (out.length >= 25) break // cap to keep report manageable
      }
    }
    return out

    function accessibleNameFor(el) {
      // Order roughly matches the W3C accessible name computation:
      // aria-label > aria-labelledby > visible text > image alt > input value > placeholder.
      const aria = el.getAttribute?.('aria-label')
      if (aria && aria.trim()) return cleanText(aria)
      const labelledBy = el.getAttribute?.('aria-labelledby')
      if (labelledBy) {
        const ref = document.getElementById(labelledBy)
        if (ref?.textContent?.trim()) return cleanText(ref.textContent)
      }
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (text) return cleanText(text)
      const img = el.querySelector?.('img[alt]')
      if (img && img.getAttribute('alt')?.trim()) return `[image: ${cleanText(img.getAttribute('alt'))}]`
      if (el.querySelector?.('img, svg')) return '[image link without alt text]'
      const value = (el.value || '').toString().trim()
      if (value) return cleanText(value)
      const placeholder = el.getAttribute?.('placeholder')
      if (placeholder?.trim()) return cleanText(placeholder)
      return '(no accessible name)'
    }

    function cleanText(s) {
      return String(s).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60)
    }

    function cssPath(el) {
      if (!(el instanceof Element)) return ''
      const path = []
      let node = el
      while (node && node.nodeType === 1 && path.length < 5) {
        let s = node.nodeName.toLowerCase()
        if (node.id) {
          s += `#${node.id}`
          path.unshift(s)
          break
        }
        if (node.className && typeof node.className === 'string') {
          s += '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.')
        }
        path.unshift(s)
        node = node.parentElement
      }
      return path.join(' > ')
    }
  }, MIN_TARGET_PX)

  return small.map((s) =>
    finding({
      id: 'manual-target-size',
      title: `Touch/click target is ${s.width}×${s.height}px (minimum ${MIN_TARGET_PX}×${MIN_TARGET_PX}px)`,
      description: `${s.tag} "${s.text}" is below WCAG 2.2 SC 2.5.8 minimum target size.`,
      wcag: ['2.5.8'],
      level: 'AA',
      impact: 'moderate',
      outcome: 'failed',
      selector: s.selector,
      html: '',
    }),
  )
}

async function checkFocusVisible(page) {
  // SC 2.4.7 Focus Visible — tab through up to N focusable elements; for each,
  // verify the document's :focus or :focus-visible state changes the element's
  // outline or box-shadow visibly.
  const issues = await page.evaluate(async (maxTabs) => {
    const focusables = [
      ...document.querySelectorAll(
        'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ].slice(0, maxTabs)

    const problems = []
    for (const el of focusables) {
      const before = getComputedStyle(el)
      const beforeOutline = before.outlineWidth
      const beforeShadow = before.boxShadow
      el.focus()
      const after = getComputedStyle(el)
      const noOutlineChange =
        after.outlineWidth === beforeOutline ||
        after.outlineStyle === 'none' ||
        after.outlineWidth === '0px'
      const noShadowChange = after.boxShadow === beforeShadow
      const noBorderChange = after.border === before.border
      if (noOutlineChange && noShadowChange && noBorderChange) {
        problems.push({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || el.value || '').trim().slice(0, 60),
        })
        if (problems.length >= 10) break
      }
    }
    return problems
  }, MAX_FOCUS_TABS)

  return issues.map((p) =>
    finding({
      id: 'manual-focus-visible',
      title: 'No visible focus indicator',
      description: `${p.tag} "${p.text}" does not appear to change outline / box-shadow / border on focus.`,
      wcag: ['2.4.7', '2.4.11'],
      level: 'AA',
      impact: 'serious',
      outcome: 'failed',
      selector: p.tag,
    }),
  )
}

async function checkReflow(page, context) {
  // SC 1.4.10 Reflow — content must fit a 320 CSS-px width without two-dimensional scrolling.
  await page.setViewportSize({ width: 320, height: 1024 })
  await page.waitForTimeout(500)
  const overflow = await page.evaluate(() => {
    const w = document.documentElement.scrollWidth
    const v = document.documentElement.clientWidth
    return { scrollWidth: w, clientWidth: v, hasHorizontalOverflow: w > v + 1 }
  })

  if (overflow.hasHorizontalOverflow) {
    return [
      finding({
        id: 'manual-reflow',
        title: 'Horizontal scrolling required at 320 CSS px width',
        description: `Page content is ${overflow.scrollWidth}px wide in a ${overflow.clientWidth}px viewport. WCAG 2.1 SC 1.4.10 requires content to reflow without two-dimensional scrolling at 320 CSS px (equivalent to 400% zoom on a 1280px viewport).`,
        wcag: ['1.4.10'],
        level: 'AA',
        impact: 'serious',
        outcome: 'failed',
        selector: 'html',
      }),
    ]
  }
  return []
}

function finding({ id, title, description, wcag, level, impact, outcome, selector, html = '' }) {
  return {
    id,
    title,
    description,
    impact,
    wcag,
    level,
    outcome,
    element: { selector, html, failureSummary: description },
    help: '',
    helpUrl: '',
  }
}
