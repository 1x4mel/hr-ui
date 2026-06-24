import { test, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'

/**
 * HR Portal — full UI smoke test.
 *
 * - Logs in through the real UI (LoginView.vue) with the provided account.
 * - Walks every SPA route (Employee / Manager / HR-Admin / Payroll).
 * - Captures backend-interaction failures: HTTP 4xx/5xx on /api calls,
 *   uncaught `pageerror`s, and `console.error` messages.
 * - Writes a structured report to `e2e-report.json` and prints a summary.
 *
 * Pass criteria: no 5xx responses, no pageerrors, no console errors.
 * (4xx are recorded as warnings but do not fail the suite.)
 */

const EMAIL = process.env.E2E_EMAIL || '1x4mel@gmail.com'
const PASSWORD = process.env.E2E_PASSWORD || 'Gege128'

// Every navigable SPA route (path → human label).
const ROUTES = [
  { path: '/dashboard', label: 'Dashboard' },

  // Employee
  { path: '/attendance', label: 'Attendance' },
  { path: '/schedule', label: 'Schedule' },
  { path: '/attendance/monthly', label: 'Monthly Attendance' },
  { path: '/leave', label: 'Leave list' },
  { path: '/leave/new', label: 'Leave form' },
  { path: '/overtime', label: 'Overtime list' },
  { path: '/overtime/new', label: 'Overtime form' },
  { path: '/correction', label: 'Correction list' },
  { path: '/correction/new', label: 'Correction form' },
  { path: '/advance', label: 'Salary Advance' },
  { path: '/payslips', label: 'Payslips' },
  { path: '/handover', label: 'Handover' },
  { path: '/profile', label: 'Profile' },

  // Manager
  { path: '/team/today', label: 'Team Today' },
  { path: '/approvals', label: 'Approval Inbox' },
  { path: '/team/schedule', label: 'Team Schedule' },
  { path: '/team/attendance', label: 'Team Attendance' },

  // HR Admin
  { path: '/hr/employees', label: 'HR Employees' },
  { path: '/hr/users', label: 'HR Users' },
  { path: '/hr/shifts', label: 'HR Shifts' },
  { path: '/hr/shift-assignment', label: 'HR Shift Assignment' },
  { path: '/hr/onboarding', label: 'Onboarding Wizard' },
  { path: '/hr/attendance', label: 'HR Attendance Admin' },
  { path: '/hr/devices', label: 'HR Devices' },
  { path: '/hr/exceptions', label: 'HR Exceptions' },
  { path: '/hr/audit', label: 'HR Audit' },
  { path: '/hr/blackout', label: 'Leave Blackout' },
  { path: '/hr/leave-calendar', label: 'Leave Calendar' },
  { path: '/hr/lock', label: 'Attendance Lock' },
  { path: '/hr/reports', label: 'HR Reports' },
  { path: '/hr/settings', label: 'HR Settings' },
  { path: '/hr/salary-structure', label: 'Salary Structure' },
  { path: '/hr/leave-policy', label: 'Leave Policy' },

  // Payroll
  { path: '/payroll/periods', label: 'Payroll Periods' },
  { path: '/payroll/review', label: 'Payroll Review' },
  { path: '/payroll/export', label: 'Payroll Export' },
]

// Build an error collector bound to a page. Returns accessors + the active route setter.
function attachCollectors(page) {
  const events = []
  let activeRoute = 'startup'

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      events.push({ route: activeRoute, kind: 'console.error', text: msg.text() })
    }
  })
  page.on('pageerror', (err) => {
    events.push({ route: activeRoute, kind: 'pageerror', text: `${err.name}: ${err.message}` })
  })
  page.on('response', (res) => {
    const url = res.url()
    const status = res.status()
    if (status >= 400 && (url.includes('/api/') || url.includes('/socket.io'))) {
      events.push({
        route: activeRoute,
        kind: status >= 500 ? 'http.5xx' : 'http.4xx',
        text: `${status} ${res.statusText()} — ${url}`,
      })
    }
  })
  page.on('requestfailed', (req) => {
    const url = req.url()
    if (url.includes('/api/') || url.includes('/socket.io')) {
      events.push({ route: activeRoute, kind: 'request.failed', text: `${req.failure()?.errorText} — ${url}` })
    }
  })

  return {
    setRoute(r) { activeRoute = r },
    events,
    forRoute(r) { return events.filter((e) => e.route === r) },
  }
}

test.describe.serial('HR Portal full UI smoke', () => {
  test('login + walk all routes, capture backend errors', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    const collector = attachCollectors(page)

    // ── 1. UI Login ──────────────────────────────────────────────
    await test.step('Login through the UI', async () => {
      collector.setRoute('/login')
      await page.goto('/login')
      await expect(page.getByPlaceholder('email@congty.vn')).toBeVisible()
      await page.getByPlaceholder('email@congty.vn').fill(EMAIL)
      await page.getByPlaceholder('••••••••').fill(PASSWORD)
      await page.getByRole('button', { name: /Đăng nhập/i }).click()

      // Should leave the login page within 30s.
      await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 })
      // Wait for the post-login user/role fetch to settle.
      await page.waitForLoadState('networkidle').catch(() => {})
      await expect(page).not.toHaveURL(/\/login$/)
    })

    // ── 2. Walk every route ──────────────────────────────────────
    const results = []
    for (const { path, label } of ROUTES) {
      collector.setRoute(path)
      await test.step(`Visit ${label} (${path})`, async () => {
        await page.goto(path).catch(() => {})
        // Let the view mount and fire its API calls, then settle.
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})
        await page.waitForTimeout(800)
      })

      const issues = collector.forRoute(path)
      const finalPath = new URL(page.url()).pathname
      results.push({
        route: path,
        label,
        finalPath,
        pageNotFound: finalPath !== path && finalPath !== path + '/',
        http5xx: issues.filter((i) => i.kind === 'http.5xx' || i.kind === 'request.failed'),
        http4xx: issues.filter((i) => i.kind === 'http.4xx'),
        pageErrors: issues.filter((i) => i.kind === 'pageerror'),
        consoleErrors: issues.filter((i) => i.kind === 'console.error'),
      })
    }

    // ── 3. Build + persist report ────────────────────────────────
    const summary = {
      email: EMAIL,
      timestamp: new Date().toISOString(),
      routesVisited: results.length,
      routesWithCriticalErrors: 0,
      results,
    }

    // Print a human-readable table.
    const lines = []
    lines.push(`\n${'ROUTE'.padEnd(28)} ${'STATUS'.padEnd(8)} 5xx  4xx  pgErr cErr`)
    for (const r of results) {
      const critical = r.http5xx.length || r.pageErrors.length || r.consoleErrors.length
      if (critical) summary.routesWithCriticalErrors++
      const status = r.pageNotFound ? 'NOACCESS' : (critical ? 'ERROR' : 'OK')
      lines.push(
        `${r.label.padEnd(28)} ${status.padEnd(8)} ` +
        `${String(r.http5xx.length).padStart(3)}  ` +
        `${String(r.http4xx.length).padStart(3)}  ` +
        `${String(r.pageErrors.length).padStart(4)}  ` +
        `${String(r.consoleErrors.length).padStart(3)}`,
      )
    }

    // Detail of every critical issue.
    const detail = []
    for (const r of results) {
      for (const k of ['http5xx', 'pageErrors', 'consoleErrors', 'http4xx']) {
        for (const issue of r[k]) detail.push({ route: r.label, ...issue })
      }
    }
    lines.push('\n—— Detail ——')
    for (const d of detail) {
      lines.push(`[${d.kind}] ${d.route}: ${d.text}`)
    }

    console.log(lines.join('\n'))
    writeFileSync('e2e-report.json', JSON.stringify({ ...summary, detail }, null, 2))

    await context.close()

    // ── 4. Pass/fail ─────────────────────────────────────────────
    expect(
      summary.routesWithCriticalErrors,
      `${summary.routesWithCriticalErrors} route(s) had 5xx / page / console errors. ` +
      'See e2e-report.json and printed table for detail.',
    ).toBe(0)
  })
})
