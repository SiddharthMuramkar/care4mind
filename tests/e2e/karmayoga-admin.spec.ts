import { readFileSync } from 'node:fs'

import type { Page, Route } from '@playwright/test'

import { expectNoAxeViolations } from './axe'
import { expect, gotoReady, scrollsSideways, test } from './fixtures'
import { LOGGED_IN } from './login'

const INTRO = '/questionnaires/karmayoga-scale/'
const FLOW = '/questionnaires/karmayoga-scale/take/'
const SIGNED_IN_EMAIL = 'logged-in-user@example.test'

const PARTS = [
  { title: 'Everyday Experience - 1', count: 12 },
  { title: 'Everyday Experience - 2', count: 6 },
  { title: 'Experience Related to Work - 1', count: 9 },
  { title: 'Experience Related to Work - 2', count: 18 },
] as const

const detailsHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Basic details (optional)' })
const partHeading = (page: Page, part: number) =>
  page.getByRole('heading', { level: 2, name: PARTS[part - 1]?.title })
const reviewHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Review your answers' })
const resultsHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Your KarmaYoga Scale result' })
const adminDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'KarmaYoga Scale Submissions' })
const adminButton = (page: Page) => page.getByRole('button', { name: 'Admin', exact: true })

async function completeSurvey(page: Page, details: { name: string; organization: string }) {
  await gotoReady(page, FLOW)
  await expect(detailsHeading(page)).toBeVisible()
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(SIGNED_IN_EMAIL)
  await page.getByLabel('Name', { exact: true }).fill(details.name)
  await page.getByLabel('Age in years', { exact: true }).fill('29')
  await page.getByLabel('Gender', { exact: true }).selectOption('Female')
  await page.getByLabel('Current Organization', { exact: true }).fill(details.organization)
  await page.getByLabel('Total Work Experience in years', { exact: true }).fill('6')
  await page.getByRole('button', { name: 'Continue to Part 1' }).click()

  for (let part = 1; part <= PARTS.length; part += 1) {
    await expect(partHeading(page, part)).toBeVisible()
    const groups = page.getByRole('radiogroup')
    const count = await groups.count()
    for (let position = 0; position < count; position += 1) {
      await groups
        .nth(position)
        .getByRole('radio')
        .nth(position % 5)
        .check()
    }
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  }

  await expect(reviewHeading(page)).toBeVisible()
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(resultsHeading(page)).toBeVisible()
  await expect(page.getByText('Response saved for Care4Mind’s review.')).toBeVisible()
}

async function openAdmin(page: Page) {
  await adminButton(page).click()
  await expect(adminDialog(page)).toBeVisible()
}

test.describe('KarmaYoga Scale admin dashboard', () => {
  test(
    'keeps intro statically prerendered with zero admin requests and removes the 4-click trigger',
    { tag: '@one-width' },
    async ({ page, request }) => {
      const response = await request.get(INTRO)
      expect(response.status()).toBe(200)
      expect(response.headers()['x-nextjs-prerender']).toMatch(/^1\b/)

      const adminRequests: string[] = []
      page.on('request', (req) => {
        if (new URL(req.url()).pathname.startsWith('/api/admin/')) {
          adminRequests.push(req.url())
        }
      })

      await gotoReady(page, INTRO)
      await expect(adminButton(page)).toBeVisible()
      await expect(adminDialog(page)).toHaveCount(0)
      expect(adminRequests).toEqual([])

      const title = page.locator('#questionnaire-title')
      for (let i = 0; i < 4; i += 1) {
        await title.click()
      }
      await expect(adminDialog(page)).toHaveCount(0)
      expect(adminRequests).toEqual([])

      const crumb = page.locator('nav[aria-label="Breadcrumb"] [aria-current="page"]')
      if (await crumb.isVisible()) {
        for (let i = 0; i < 4; i += 1) {
          await crumb.click()
        }
        await expect(adminDialog(page)).toHaveCount(0)
        expect(adminRequests).toEqual([])
      }

      await gotoReady(page, '/questionnaires/')
      await expect(adminButton(page)).toHaveCount(0)
    },
  )

  test(
    'opens from the Admin button on desktop and returns focus on close',
    { tag: '@from-768' },
    async ({ page }) => {
      await gotoReady(page, INTRO)
      await expect(adminButton(page)).toBeVisible()
      await openAdmin(page)
      const dialog = adminDialog(page)
      await expect(dialog.getByLabel('Admin password')).toBeVisible()
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(dialog).toBeHidden()
      await expect(adminButton(page)).toBeFocused()
    },
  )

  test(
    'opens from the Admin button on mobile without overflow',
    { tag: '@only-360' },
    async ({ page }) => {
      await gotoReady(page, INTRO)
      await expect(adminButton(page)).toBeVisible()
      await openAdmin(page)
      await expect(adminDialog(page).getByLabel('Admin password')).toBeVisible()
      expect(await scrollsSideways(page)).toEqual([])
    },
  )

  test.describe('authenticated end-to-end flow', () => {
    test.use({ storageState: LOGGED_IN })

    test(
      'submits a survey, unlocks with care4mind.xyz, inspects, downloads PDF/CSV, deletes, and locks',
      { tag: '@one-width' },
      async ({ page }) => {
        const nonce = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
        const name = `Admin E2E Respondent ${nonce}`
        const organization = `Kashi Admin Test Org ${nonce}`
        const revisedOrganization = `${organization} Revised`

        await completeSurvey(page, { name, organization })

        // Return to Review, revise basic details, re-finish, and ensure the updated row persists in place.
        await page.goBack()
        await expect(reviewHeading(page)).toBeVisible()
        await page.getByRole('link', { name: 'Change your basic details' }).click()
        await expect(detailsHeading(page)).toBeVisible()
        await page.getByLabel('Current Organization', { exact: true }).fill(revisedOrganization)
        await page.goBack()
        await expect(reviewHeading(page)).toBeVisible()
        await expect(page.getByText(revisedOrganization)).toBeVisible()
        const [revisedResponse] = await Promise.all([
          page.waitForResponse(
            (response) =>
              response.request().method() === 'POST' &&
              new URL(response.url()).pathname ===
                '/api/questionnaires/karmayoga-scale/submissions/',
          ),
          page.getByRole('button', { name: 'Finish' }).click(),
        ])
        expect(revisedResponse.status()).toBe(201)
        await expect(resultsHeading(page)).toBeVisible()
        await expect(page.getByText('Response saved for Care4Mind’s review.')).toBeVisible()

        await gotoReady(page, INTRO)
        await openAdmin(page)

        const dialog = adminDialog(page)
        // Wrong password and old password rejected cleanly
        await dialog.getByLabel('Admin password').fill('wrong-pass')
        await dialog.getByRole('button', { name: 'Unlock dashboard' }).click()
        await expect(dialog.getByRole('alert')).toContainText(/incorrect password/i)

        await dialog.getByLabel('Admin password').fill('care4mind')
        await dialog.getByRole('button', { name: 'Unlock dashboard' }).click()
        await expect(dialog.getByRole('alert')).toContainText(/incorrect password/i)

        // Unlock with care4mind.xyz
        await dialog.getByLabel('Admin password').fill('care4mind.xyz')
        await dialog.getByRole('button', { name: 'Unlock dashboard' }).click()
        await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeVisible()
        await expectNoAxeViolations(page, 'admin dashboard unlocked list')

        // Cookie persists across close & reopen
        await dialog.getByRole('button', { name: 'Close', exact: true }).click()
        await expect(dialog).toBeHidden()
        await openAdmin(page)
        await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeVisible()

        // Search and verify revised metadata is stored as a single row
        await dialog.getByLabel(/search/i).fill(name)
        await expect(dialog.locator('ul[aria-label="Recorded submissions"] > li')).toHaveCount(1)
        await expect(dialog).toContainText(name)
        await expect(dialog).toContainText(SIGNED_IN_EMAIL)
        await expect(dialog).toContainText(revisedOrganization)

        // Open detail view and inspect all sections + 45 answers
        await dialog.getByRole('button', { name: 'View results' }).first().click()
        await expect(dialog.getByRole('button', { name: 'Back to all submissions' })).toBeVisible()
        await expect(dialog).toContainText(name)
        await expect(dialog).toContainText(SIGNED_IN_EMAIL)
        await expect(dialog).toContainText('29')
        await expect(dialog).toContainText('Female')
        await dialog.getByText(/view all 45 item responses/i).click()
        await expect(dialog).toContainText('Failure makes me feel pessimistic.')
        await expectNoAxeViolations(page, 'admin dashboard detail view')

        // Download PDF from admin detail
        const [pdfDownload] = await Promise.all([
          page.waitForEvent('download'),
          dialog.getByRole('button', { name: 'Download PDF report' }).click(),
        ])
        expect(pdfDownload.suggestedFilename()).toMatch(
          /^karmayoga-scale-results-\d{4}-\d{2}-\d{2}\.pdf$/,
        )
        const pdfPath = await pdfDownload.path()
        if (!pdfPath) throw new Error('Expected admin PDF download path.')
        expect(readFileSync(pdfPath).subarray(0, 5).toString('ascii')).toBe('%PDF-')

        // Return to list and export CSV
        await dialog.getByRole('button', { name: 'Back to all submissions' }).click()
        const [csvDownload] = await Promise.all([
          page.waitForEvent('download'),
          dialog.getByRole('button', { name: 'Export CSV' }).click(),
        ])
        expect(csvDownload.suggestedFilename()).toMatch(
          /^karmayoga-scale-submissions-\d{4}-\d{2}-\d{2}\.csv$/,
        )
        const csvPath = await csvDownload.path()
        if (!csvPath) throw new Error('Expected admin CSV download path.')
        const csvText = readFileSync(csvPath, 'utf8')
        expect(csvText).toContain('Submission ID')
        expect(csvText).toContain(name)
        expect(csvText).toContain(SIGNED_IN_EMAIL)

        // Delete submission via two-step confirmation
        await dialog.getByLabel(/search/i).fill(name)
        await dialog.getByRole('button', { name: 'View results' }).first().click()
        await dialog.getByRole('button', { name: 'Delete submission' }).click()
        await dialog.getByRole('button', { name: 'Confirm delete' }).click()
        await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeVisible()
        await expect(dialog.getByText('Loading submissions…')).toBeHidden()
        await dialog.getByLabel(/search/i).fill(name)
        await expect(dialog).not.toContainText(organization)

        // Failed lock reports an error and leaves the dashboard unlocked; retry succeeds.
        const failLockHandler = async (route: Route) => {
          if (route.request().method() === 'DELETE') {
            await route.fulfill({
              status: 500,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'Simulated lock failure' }),
            })
            return
          }
          await route.continue()
        }
        await page.route('**/api/admin/karmayoga-scale/session/', failLockHandler)
        await dialog.getByRole('button', { name: 'Lock' }).click()
        await expect(dialog.getByRole('alert')).toContainText(/simulated lock failure/i)
        await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeVisible()
        await page.unroute('**/api/admin/karmayoga-scale/session/', failLockHandler)

        // Lock dashboard
        await dialog.getByRole('button', { name: 'Lock' }).click()
        await expect(dialog.getByLabel('Admin password')).toBeVisible()
      },
    )

    test(
      'renders unlocked dashboard and detail without horizontal overflow across viewports',
      { tag: '@self-width' },
      async ({ page }) => {
        const nonce = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
        const name = `Reflow Respondent ${nonce}`
        const organization = 'Long Organizational Name for Responsive Reflow Verification'
        await page.setViewportSize({ width: 1440, height: 900 })
        await completeSurvey(page, { name, organization })
        await gotoReady(page, INTRO)
        await openAdmin(page)

        const dialog = adminDialog(page)
        await dialog.getByLabel('Admin password').fill('care4mind.xyz')
        await dialog.getByRole('button', { name: 'Unlock dashboard' }).click()
        await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeVisible()

        for (const [width, height] of [
          [320, 640],
          [360, 800],
          [768, 1024],
          [1440, 900],
        ] as const) {
          await page.setViewportSize({ width, height })
          expect(await scrollsSideways(page), `admin list at ${width}px`).toEqual([])
        }

        await dialog.getByLabel(/search/i).fill(name)
        await dialog.getByRole('button', { name: 'View results' }).first().click()
        await expect(dialog.getByRole('button', { name: 'Back to all submissions' })).toBeVisible()
        for (const [width, height] of [
          [320, 640],
          [360, 800],
          [768, 1024],
          [1440, 900],
        ] as const) {
          await page.setViewportSize({ width, height })
          expect(await scrollsSideways(page), `admin detail at ${width}px`).toEqual([])
        }

        // Clean up test submission
        await dialog.getByRole('button', { name: 'Delete submission' }).click()
        await dialog.getByRole('button', { name: 'Confirm delete' }).click()
        await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeVisible()
      },
    )
  })
})
