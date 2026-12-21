import { readFileSync } from 'node:fs'

import type { Locator, Page } from '@playwright/test'

import { expectNoAxeViolations } from './axe'
import { unfinishedRules } from './drawings'
import { expect, gotoReady, scrollsSideways, test } from './fixtures'
import { LOGGED_IN } from './login'
import { expectPaperFocusRing } from './paper'

// Taking the KarmaYoga Scale. Local runs and CI build with the preview flag on, so the flow
// exists. What is checked is what a visitor sees and does: optional basic details (with WorkOS
// pre-fill), parts, answers, focus, history, the review, the scored end screen, downloadable PDF
// report, stillness, layout at 320px/360px, and that nothing is stored or sent.

const INTRO = '/questionnaires/karmayoga-scale/'
const FLOW = '/questionnaires/karmayoga-scale/take/'
const SIGNED_IN_EMAIL = 'logged-in-user@example.test'
const SIGNED_IN_NAME = 'Asha Rao'

test.use({ storageState: LOGGED_IN })

/** The four parts in the record's settings order, with how many statements each holds. */
const PARTS = [
  { title: 'Everyday Experience - 1', count: 12 },
  { title: 'Everyday Experience - 2', count: 6 },
  { title: 'Experience Related to Work - 1', count: 9 },
  { title: 'Experience Related to Work - 2', count: 18 },
] as const

const FREQUENCY = ['Always', 'Often', 'Sometimes', 'Rarely', 'Never']
const AGREEMENT = [
  'Strongly Disagree',
  'Disagree',
  'Neither agree nor disagree',
  'Agree',
  'Strongly Agree',
]

/** The five scored dimensions and their fourteen sub-factors, in presentation order. */
const DIMENSIONS = [
  {
    iast: 'Manonigraha',
    english: 'Self-restraint & mind control',
    subFactors: [
      'Resistance for temptations',
      'Impulse Control',
      'Desire Rumination',
      'Distractions at work',
    ],
  },
  {
    iast: 'Samabuddhi',
    english: 'Equanimity',
    subFactors: [
      'Failure Handling in Life',
      'Failure at Work',
      'Decision Making in Extreme Situations',
    ],
  },
  {
    iast: 'Phalāśā Tyāga',
    english: 'Detachment from results',
    subFactors: ['Process Orientation', 'Attachment to Outcome', 'Ego-centric Desire of Outcome'],
  },
  {
    iast: 'Svadharma',
    english: 'Duty & personal calling',
    subFactors: ['Svadharma'],
  },
  {
    iast: 'Lokasaṃgraha',
    english: 'Welfare of all',
    subFactors: ['Interconnectedness', 'Interdependence', 'Sense of Responsibility'],
  },
] as const

type Band = 'low' | 'moderate' | 'high'

const BAND_META: Readonly<Record<Band, { label: string; score: string; verb: string }>> = {
  low: { label: 'Low', score: '1.00', verb: 'indicates' },
  moderate: { label: 'Moderate', score: '3.00', verb: 'suggests' },
  high: { label: 'High', score: '5.00', verb: 'indicates' },
}

const statements = (page: Page) => page.getByRole('radiogroup')
const detailsHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Basic details (optional)' })
const continueButton = (page: Page) => page.getByRole('button', { name: 'Continue to Part 1' })
const partHeading = (page: Page, part: number) =>
  page.getByRole('heading', { level: 2, name: PARTS[part - 1]?.title })
const reviewHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Review your answers' })
const resultsHeading = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Your KarmaYoga Scale result' })
const resultsSection = (page: Page) =>
  page.getByRole('region', { name: 'Your KarmaYoga Scale result' })
const progress = (page: Page) => page.getByRole('progressbar', { name: 'Your progress' })
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true })
const answerRows = (page: Page) => page.locator('section[aria-labelledby^="answers-"] dl > div')

/** Today's YYYY-MM-DD local date as computed inside the browser page. */
const todayInPage = (page: Page) =>
  page.evaluate(() => {
    const now = new Date()
    const year = String(now.getFullYear())
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  })

/** Wait for the signed-in WorkOS session pre-fill to populate Email and Name on Basic details. */
async function waitForPrefill(page: Page) {
  await expect(detailsHeading(page)).toBeVisible()
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(SIGNED_IN_EMAIL)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(SIGNED_IN_NAME)
}

/** Advance from Basic details (optional) onto Part 1 and wait for Part 1 to settle. */
async function continueToPart1(page: Page) {
  await expect(detailsHeading(page)).toBeVisible()
  await continueButton(page).click()
  await expect(partHeading(page, 1)).toBeVisible()
}

/** Click Next and wait for the part it turns to, so checks never land on the leaving part. */
async function turnTo(page: Page, part: number) {
  await next(page).click()
  await expect(partHeading(page, part)).toBeVisible()
}

/** Answer every statement on screen: each takes the option `pick` gives its position. */
async function answerPart(page: Page, pick: (position: number) => number = () => 0) {
  const groups = statements(page)
  await expect(groups.first()).toBeVisible()
  const count = await groups.count()
  for (let position = 0; position < count; position++) {
    await groups.nth(position).getByRole('radio').nth(pick(position)).check()
  }
}

/** From Basic details (or Part 1), answer every part and go on to the review. */
async function toReview(page: Page, pick?: (position: number) => number) {
  await expect(detailsHeading(page).or(partHeading(page, 1))).toBeVisible()
  if (await detailsHeading(page).isVisible()) {
    await continueToPart1(page)
  }
  for (let part = 1; part <= PARTS.length; part++) {
    await expect(partHeading(page, part)).toBeVisible()
    await answerPart(page, pick)
    await next(page).click()
  }
  await expect(reviewHeading(page)).toBeVisible()
}

/** Complete the flow from Basic details (or Part 1) to the scored Results screen. */
async function toEnd(page: Page, pick?: (position: number) => number) {
  await toReview(page, pick)
  await page.getByRole('button', { name: 'Finish' }).click()
  await expect(resultsHeading(page)).toBeVisible()
}

/** Press Tab until `target` has focus, as a keyboard user would. */
async function tabTo(page: Page, target: Locator, limit = 80) {
  for (let presses = 0; presses < limit; presses++) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  await expect(target).toBeFocused()
}

const focusedRadio = (page: Page) => page.locator('input[type="radio"]:focus')

/** Read a `<dl>` inside a section into a plain `{ term: value }` record. */
async function readDetailEntries(section: Locator): Promise<Record<string, string>> {
  return section.locator('dl > div').evaluateAll((rows) => {
    const entries: Record<string, string> = {}
    for (const row of rows) {
      const term = row.querySelector('dt')?.textContent?.trim() ?? ''
      const value = row.querySelector('dd')?.textContent?.trim() ?? ''
      if (term) entries[term] = value
    }
    return entries
  })
}

/**
 * Verify a uniform-option scored KarmaYoga Scale result across Overall, all 5 dimensions,
 * all 14 sub-factors, and their matched interpretations.
 */
async function expectUniformScoredResults(page: Page, band: Band) {
  const { label, score, verb } = BAND_META[band]

  const overall = page.getByRole('region', { name: 'Overall Karma Yoga score' })
  await expect(overall).toBeVisible()
  await expect(overall).toContainText(score)
  await expect(overall).toContainText('out of 5.00')
  await expect(overall.locator(`span[data-band="${band}"]`)).toHaveText(label)
  await expect(overall).toContainText('Low ≤ 2.33 · Moderate 2.34–3.66 · High ≥ 3.67')
  await expect(overall).toContainText(`Your ${band} score in Karma Yoga ${verb}`)
  await expect(
    overall.getByRole('heading', { level: 4, name: 'What is Karma Yoga?' }),
  ).toBeVisible()

  const dimensionsRegion = page.getByRole('region', { name: 'Your five dimensions' })
  await expect(dimensionsRegion).toBeVisible()

  const summaryItems = dimensionsRegion
    .getByRole('list', { name: 'Five dimensions summary' })
    .locator('> li')
  await expect(summaryItems).toHaveCount(DIMENSIONS.length)

  const cards = dimensionsRegion.locator('article')
  await expect(cards).toHaveCount(DIMENSIONS.length)
  await expect(dimensionsRegion.locator('article ul > li')).toHaveCount(14)

  for (const [index, dimension] of DIMENSIONS.entries()) {
    const summaryItem = summaryItems.nth(index)
    await expect(summaryItem).toContainText(dimension.iast)
    await expect(summaryItem).toContainText(`${score} / 5.00`)
    await expect(summaryItem.locator(`span[data-band="${band}"]`)).toHaveText(label)

    const card = cards.nth(index)
    await expect(card.getByRole('heading', { level: 4 })).toContainText(dimension.iast)
    await expect(card.getByRole('heading', { level: 4 })).toContainText(dimension.english)
    await expect(card.locator('header')).toContainText(`${score} / 5.00`)
    await expect(card.locator(`header span[data-band="${band}"]`)).toHaveText(label)
    await expect(card).toContainText(`Your ${band} score in ${dimension.iast}`)

    const subItems = card.locator('ul > li')
    await expect(subItems).toHaveCount(dimension.subFactors.length)
    for (const [subIndex, subFactorName] of dimension.subFactors.entries()) {
      const subItem = subItems.nth(subIndex)
      await expect(subItem).toContainText(subFactorName)
      await expect(subItem).toContainText(`${score} / 5.00`)
      await expect(subItem.locator(`span[data-band="${band}"]`)).toHaveText(label)
      await expect(subItem.locator('p')).toHaveText(/\S/)
    }
  }
}

test.describe('the KarmaYoga flow', () => {
  test('pre-fills account details and today’s date on Basic details, and lets visitors skip with all fields empty', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    const today = await todayInPage(page)
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    await expect(page.getByLabel('Date', { exact: true })).toHaveValue(today)
    await expect(
      page.getByText(
        'Your name and email were pre-filled from your signed-in account. You can edit or clear them at any time.',
      ),
    ).toBeVisible()
    await expectNoAxeViolations(page, 'basic details')

    // Clearing every field still advances to Part 1 with nothing required.
    await page.getByLabel('Name', { exact: true }).fill('')
    await page.getByLabel('Email', { exact: true }).fill('')
    await page.getByLabel('Date', { exact: true }).fill('')
    await continueToPart1(page)
    await expect(page).toHaveURL(`${FLOW}?step=part-1`)

    await toReview(page)
    const reviewDetails = page.getByRole('region', { name: 'Basic details (optional)' })
    await expect(reviewDetails).toContainText('None entered (optional)')
    await expect(reviewDetails.locator('dl')).toHaveCount(0)

    await page.getByRole('button', { name: 'Finish' }).click()
    await expect(resultsHeading(page)).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Respondent details' })).toHaveCount(0)
  })

  test('carries optional basic details to Review and Results, and Change on Review keeps all 45 answers', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    const today = await todayInPage(page)

    await page.getByLabel('Name', { exact: true }).fill('Kavita Deshmukh')
    await page.getByLabel('Age in years', { exact: true }).fill('34')
    await page.getByLabel('Gender', { exact: true }).selectOption('Female')
    await page
      .getByLabel('Current Organization', { exact: true })
      .fill('Nalanda Research Collective')
    await page.getByLabel('Total Work Experience in years', { exact: true }).fill('11.5')

    await toReview(page, (position) => position % 5)
    const reviewDetails = page.getByRole('region', { name: 'Basic details (optional)' })
    expect(await readDetailEntries(reviewDetails)).toEqual({
      Name: 'Kavita Deshmukh',
      Email: SIGNED_IN_EMAIL,
      Age: '34 years',
      Gender: 'Female',
      'Current Organization': 'Nalanda Research Collective',
      'Total Work Experience': '11.5 years',
      Date: today,
    })

    // Clicking Change on Basic details returns to details while preserving all 45 answers.
    await page.getByRole('link', { name: 'Change your basic details' }).click()
    await expect(page).toHaveURL(`${FLOW}?step=details`)
    await expect(detailsHeading(page)).toBeFocused()
    await expect(progress(page)).toHaveAttribute(
      'aria-valuetext',
      'Basic details (optional) · 45 of 45 answered',
    )

    await page.getByLabel('Current Organization', { exact: true }).fill('Takshashila Institute')
    await page.getByLabel('Total Work Experience in years', { exact: true }).fill('1')
    await continueToPart1(page)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(PARTS[0].count)

    // Every answer across all four parts is kept, so Next walks straight back to Review.
    for (let part = 1; part < PARTS.length; part++) {
      await turnTo(page, part + 1)
    }
    await next(page).click()
    await expect(reviewHeading(page)).toBeVisible()
    expect(await readDetailEntries(reviewDetails)).toEqual({
      Name: 'Kavita Deshmukh',
      Email: SIGNED_IN_EMAIL,
      Age: '34 years',
      Gender: 'Female',
      'Current Organization': 'Takshashila Institute',
      'Total Work Experience': '1 year',
      Date: today,
    })

    await page.getByRole('button', { name: 'Finish' }).click()
    await expect(resultsHeading(page)).toBeVisible()
    const resultsDetails = page.getByRole('region', { name: 'Respondent details' })
    await expect(resultsDetails).toBeVisible()
    expect(await readDetailEntries(resultsDetails)).toEqual({
      Name: 'Kavita Deshmukh',
      Email: SIGNED_IN_EMAIL,
      Date: today,
      Age: '34 years',
      Gender: 'Female',
      'Current Organization': 'Takshashila Institute',
      'Total Work Experience': '1 year',
    })
  })

  test('is taken by keyboard alone, from Start to the scored end screen', async ({ page }) => {
    await gotoReady(page, INTRO)
    await tabTo(page, page.getByRole('link', { name: 'Start the Questionnaire' }), 120)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(FLOW)
    await expect(page.locator('html')).toHaveAttribute('data-hydrated')
    await expect(detailsHeading(page)).toBeVisible()

    await tabTo(page, continueButton(page))
    await page.keyboard.press('Enter')
    await expect(partHeading(page, 1)).toBeFocused()

    for (let part = 1; part <= PARTS.length; part++) {
      await expect(partHeading(page, part)).toBeVisible()
      const groups = statements(page)
      await expect(groups).toHaveCount(PARTS[part - 1]?.count ?? 0)
      for (let position = 0; position < (PARTS[part - 1]?.count ?? 0); position++) {
        const group = groups.nth(position)
        await tabTo(page, group.getByRole('radio').first())
        await page.keyboard.press('Space')
        // The arrow keys move within the statement's options, choosing as they go.
        await page.keyboard.press('ArrowDown')
        await expect(group.getByRole('radio').nth(1)).toBeChecked()
        await expect(group.getByRole('radio').nth(1)).toBeFocused()
      }
      // Choosing never moved on, and single keys do nothing.
      const before = page.url()
      await page.keyboard.press('n')
      await page.keyboard.press('Enter')
      await expect(focusedRadio(page)).toHaveCount(1)
      expect(page.url()).toBe(before)
      await expect(partHeading(page, part)).toBeVisible()

      await tabTo(page, next(page))
      await page.keyboard.press('Enter')
    }

    await expect(reviewHeading(page)).toBeFocused()
    await tabTo(page, page.getByRole('button', { name: 'Finish' }), 120)
    await page.keyboard.press('Enter')
    await expect(resultsHeading(page)).toBeFocused()
  })

  test('sets out each part with its instructions, statements and options in the source order', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await continueToPart1(page)
    await expect(page.getByText(/^Upcoming is a collection of statements/)).toBeVisible()
    await expect(statements(page)).toHaveCount(12)
    const failure = page.getByRole('radiogroup', { name: 'Failure makes me feel pessimistic.' })
    await expect(failure.locator('legend')).toHaveText('Failure makes me feel pessimistic.')
    expect(
      await failure
        .getByRole('radio')
        .evaluateAll((radios) => radios.map((radio) => (radio as HTMLInputElement).value)),
    ).toEqual(FREQUENCY)
    for (const radio of await failure.getByRole('radio').all()) {
      await expect(radio).toHaveAccessibleName(/./)
      expect((await radio.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    }

    for (let part = 1; part < 4; part++) {
      await answerPart(page)
      await turnTo(page, part + 1)
    }
    await expect(page.getByText(/^Next is the collection of statements/)).toBeVisible()
    const options = await statements(page).evaluateAll((groups) =>
      groups.map((group) => [...group.querySelectorAll('input')].map((input) => input.value)),
    )
    // Items 34–42 list Strongly Agree first, as the source does; the rest run the other way.
    expect(options).toHaveLength(18)
    expect(options.slice(0, 9)).toEqual(Array(9).fill([...AGREEMENT].reverse()))
    expect(options.slice(9)).toEqual(Array(9).fill(AGREEMENT))
    await expect(statements(page).first()).toHaveAccessibleName(
      'I cherish the moments of results much more than the moments of efforts.',
    )
  })

  test('shows how far it has come in words, beside a tally hidden from assistive technology', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await expect(progress(page)).toHaveAttribute(
      'aria-valuetext',
      'Basic details (optional) · 0 of 45 answered',
    )
    await expect(progress(page)).toContainText('Basic details (optional) · 0 of 45 answered')
    await expect(progress(page)).not.toHaveAttribute('aria-live')

    await continueToPart1(page)
    await expect(progress(page)).toHaveAttribute('aria-valuetext', 'Part 1 of 4 · 0 of 45 answered')
    await expect(progress(page)).toContainText('Part 1 of 4 · 0 of 45 answered')
    await answerPart(page)
    await turnTo(page, 2)
    await expect(statements(page)).toHaveCount(PARTS[1].count)
    await statements(page).nth(0).getByRole('radio').first().check()
    await statements(page).nth(1).getByRole('radio').first().check()
    await expect(progress(page)).toHaveAttribute(
      'aria-valuetext',
      'Part 2 of 4 · 14 of 45 answered',
    )
    await expect(progress(page)).toContainText('Part 2 of 4 · 14 of 45 answered')
    await expect(progress(page)).toHaveAttribute('aria-valuenow', '14')
    await expect(progress(page)).toHaveAttribute('aria-valuemax', '45')
    // The tally: 45 rules in groups of 12, 6, 9 and 18, 14 of them inked, all decoration.
    const tally = progress(page).locator('[aria-hidden="true"]').first()
    expect(
      await tally.evaluate((element) =>
        [...element.children].map((group) => group.children.length),
      ),
    ).toEqual([12, 6, 9, 18])
    await expect(tally.locator('[data-inked]')).toHaveCount(14)
  })

  test('refuses an unfinished part with focus on the summary, keeping every answer', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await continueToPart1(page)
    const groups = statements(page)
    await groups.nth(0).getByRole('radio', { name: 'Often' }).check()
    await groups.nth(2).getByRole('radio', { name: 'Never' }).check()
    const before = page.url()
    await next(page).click()

    await expect(
      page.getByRole('region', { name: '10 statements have no answer yet' }),
    ).toBeFocused()
    const summary = page.getByRole('region', { name: /statements? ha(s|ve) no answer yet$/ })
    await expect(summary.getByRole('link')).toHaveCount(10)
    expect(page.url()).toBe(before)
    await expect(partHeading(page, 1)).toBeVisible()
    await expect(groups.nth(0).getByRole('radio', { name: 'Often' })).toBeChecked()
    await expect(groups.nth(2).getByRole('radio', { name: 'Never' })).toBeChecked()
    await expect(groups.nth(0)).not.toHaveAttribute('aria-invalid')
    await expect(groups.nth(1)).toHaveAttribute('aria-invalid', 'true')
    await expect(groups.nth(1)).toHaveAccessibleDescription('Choose an answer to this statement.')
    await expect(groups.nth(1).getByText('Choose an answer to this statement.')).toBeVisible()
    await expectNoAxeViolations(page, 'the error state')

    // Each error leads to its statement.
    const second = groups.nth(1)
    const name = (await second.locator('legend').textContent()) ?? ''
    await summary.getByRole('link', { name }).click()
    await expect(second.getByRole('radio').first()).toBeFocused()
    await expect(second.getByRole('radio').first()).toBeInViewport()
    await page.keyboard.press('Space')
    await expect(second).not.toHaveAttribute('aria-invalid')
    await expect(summary.getByRole('link')).toHaveCount(9)
  })

  test('goes back across details and parts with Back and with the browser, and forward again, keeping every detail and answer', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    await page.getByLabel('Current Organization', { exact: true }).fill('Varanasi Study Circle')
    await continueToPart1(page)
    await expect(page).toHaveURL(`${FLOW}?step=part-1`)
    await answerPart(page, (position) => position % 5)
    await next(page).click()
    await expect(page).toHaveURL(`${FLOW}?step=part-2`)
    await expect(partHeading(page, 2)).toBeFocused()
    await statements(page).nth(3).getByRole('radio', { name: 'Agree', exact: true }).check()

    await page.goBack()
    await expect(partHeading(page, 1)).toBeVisible()
    for (let position = 0; position < 12; position++) {
      await expect(
        statements(page)
          .nth(position)
          .getByRole('radio')
          .nth(position % 5),
      ).toBeChecked()
    }
    await page.goBack()
    await expect(detailsHeading(page)).toBeVisible()
    await expect(page.getByLabel('Current Organization', { exact: true })).toHaveValue(
      'Varanasi Study Circle',
    )

    await page.goForward()
    await expect(page).toHaveURL(`${FLOW}?step=part-1`)
    await expect(partHeading(page, 1)).toBeVisible()
    await page.goForward()
    await expect(page).toHaveURL(`${FLOW}?step=part-2`)
    await expect(partHeading(page, 2)).toBeVisible()
    await expect(
      statements(page).nth(3).getByRole('radio', { name: 'Agree', exact: true }),
    ).toBeChecked()

    // The flow's own Back returns through Part 1 to Basic details too; forward keeps everything.
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(partHeading(page, 1)).toBeFocused()
    await expect(page).toHaveURL(`${FLOW}?step=part-1`)
    await expect(statements(page).nth(11).getByRole('radio').nth(1)).toBeChecked()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(detailsHeading(page)).toBeFocused()
    await expect(page).toHaveURL(`${FLOW}?step=details`)
    await expect(page.getByLabel('Current Organization', { exact: true })).toHaveValue(
      'Varanasi Study Circle',
    )
    await continueToPart1(page)
    await expect(partHeading(page, 1)).toBeFocused()
    await next(page).click()
    await expect(partHeading(page, 2)).toBeFocused()
    await expect(
      statements(page).nth(3).getByRole('radio', { name: 'Agree', exact: true }),
    ).toBeChecked()
  })

  test('starts again at Basic details on a reload, with nothing in memory', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept())
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    await page.getByLabel('Current Organization', { exact: true }).fill('Temporary Studio')
    await continueToPart1(page)
    await answerPart(page)
    await next(page).click()
    await expect(page).toHaveURL(`${FLOW}?step=part-2`)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-hydrated')
    await expect(detailsHeading(page)).toBeVisible()
    await expect(page).toHaveURL(`${FLOW}?step=details`)
    await expect(page.getByLabel('Current Organization', { exact: true })).toHaveValue('')
    await expect(progress(page)).toHaveAttribute(
      'aria-valuetext',
      'Basic details (optional) · 0 of 45 answered',
    )
    await continueToPart1(page)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  })

  test('reviews every answer by part, and Change returns to its statement', async ({ page }) => {
    await gotoReady(page, FLOW)
    await toReview(page, (position) => position % 5)
    for (const { title } of PARTS) {
      await expect(page.getByRole('heading', { level: 3, name: title })).toBeVisible()
    }
    const changes = page.getByRole('link', { name: /^Change your answer to/ })
    await expect(changes).toHaveCount(45)
    await expectNoAxeViolations(page, 'the review')

    const statement = 'I cherish the moments of results much more than the moments of efforts.'
    const row = answerRows(page).filter({ hasText: statement })
    await expect(row.getByRole('definition').first()).toHaveText('Strongly Agree')
    await page.getByRole('link', { name: `Change your answer to “${statement}”` }).click()
    await expect(page).toHaveURL(`${FLOW}?step=part-4`)
    await expect(partHeading(page, 4)).toBeVisible()
    const group = page.getByRole('radiogroup', { name: statement })
    await expect(group.getByRole('radio', { name: 'Strongly Agree' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await next(page).click()
    await expect(row.getByRole('definition').first()).toHaveText('Agree')
  })

  test('sets each answer like a contents line: a leader runs from its statement’s last word to it', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await toReview(page, (position) => position % 5)
    const rows = answerRows(page)
    await expect(rows).toHaveCount(45)
    await expect.poll(() => unfinishedRules(page)).toEqual([])
    const lines = await rows.evaluateAll((all) =>
      all.map((row) => {
        const [text, leader] = row.querySelectorAll('dt > span')
        const answer = row.querySelector('dd')
        if (!text || !leader || !answer) return null
        const range = document.createRange()
        range.selectNodeContents(text)
        const words = [...range.getClientRects()].at(-1)
        const dots = leader.getBoundingClientRect()
        const statement = row.querySelector('dt')?.getBoundingClientRect()
        if (!words || !statement || dots.width === 0) return null
        return {
          text: text.textContent,
          // From just after the last word, on its line, to the edge of the answer's column.
          gap: dots.left - words.right,
          onLastLine: dots.bottom > words.top && dots.bottom <= words.bottom + 6,
          reaches: dots.right >= statement.right - 1,
          clear: statement.right <= answer.getBoundingClientRect().left,
        }
      }),
    )
    const drawn = lines.filter((line) => line !== null)
    // Narrow screens set the answer under its statement, with no leader.
    if ((page.viewportSize()?.width ?? 0) < 480) return expect(drawn).toEqual([])
    expect(drawn).toHaveLength(45)
    for (const { text, gap, onLastLine, reaches, clear } of drawn) {
      expect({ text, gap: gap >= 0 && gap <= 16, onLastLine, reaches, clear }).toEqual({
        text,
        gap: true,
        onLastLine: true,
        reaches: true,
        clear: true,
      })
    }
  })

  test('scores all-lowest answers as 1.00 (Low) across all 5 dimensions and 14 sub-factors, with interpretations, full answers, limitations and source', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await toEnd(page, () => 0)
    await expect(progress(page)).toHaveCount(0)

    await expectUniformScoredResults(page, 'low')

    const end = resultsSection(page)
    const given = await page
      .getByRole('region', { name: 'Your answers' })
      .locator('dl dd')
      .allInnerTexts()
    expect(given).toHaveLength(45)
    for (const answer of given) expect([...FREQUENCY, ...AGREEMENT]).toContain(answer)

    await expect(
      page.getByText(/not a clinical test\. It does not diagnose anything/),
    ).toBeVisible()
    await expect(
      page.getByText(/Psychology expert has not reviewed these limitations/),
    ).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Your answers' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Source' })).toBeVisible()
    await expect(end.getByRole('region', { name: 'Source' }).getByText(/Navare/)).toBeVisible()
    await expect(end.getByRole('link', { name: /Vikṣepa/ })).toHaveAttribute(
      'href',
      '/concepts/vikshepa/',
    )
    await expect(page.getByRole('button', { name: 'Download PDF report' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Print report' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retake' })).toBeVisible()
    await expectNoAxeViolations(page, 'the end screen')
  })

  test(
    'scores all-highest answers as 5.00 (High) overall and across all 5 dimensions and 14 sub-factors',
    { tag: '@one-width' },
    async ({ page }) => {
      await gotoReady(page, FLOW)
      await toEnd(page, () => 4)
      await expectUniformScoredResults(page, 'high')
    },
  )

  test(
    'scores all-neutral answers as 3.00 (Moderate) overall and across all 5 dimensions and 14 sub-factors',
    { tag: '@one-width' },
    async ({ page }) => {
      await gotoReady(page, FLOW)
      await toEnd(page, () => 2)
      await expectUniformScoredResults(page, 'moderate')
    },
  )

  test(
    'downloads a real KarmaYoga Scale PDF report from the results screen',
    { tag: '@one-width' },
    async ({ page }) => {
      await gotoReady(page, FLOW)
      await waitForPrefill(page)
      await page.getByLabel('Current Organization', { exact: true }).fill('Care4Mind Research')
      await toEnd(page, (position) => position % 5)

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download PDF report' }).click(),
      ])
      const filename = download.suggestedFilename()
      expect(filename).toMatch(/^karmayoga-scale-results-\d{4}-\d{2}-\d{2}\.pdf$/)
      const filePath = await download.path()
      if (!filePath) throw new Error('Expected Playwright download to provide a local file path.')
      const bytes = readFileSync(filePath)
      expect(bytes.byteLength).toBeGreaterThan(10_000)
      expect(bytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
      await expect(page.getByRole('status')).toContainText(`PDF report downloaded (${filename}).`)
    },
  )

  test('steps the end screen’s headings down cleanly without skipping levels', async ({ page }) => {
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    await toEnd(page)
    const size = (heading: Locator) =>
      heading.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))
    const end = resultsSection(page)

    // Heading outline starts at h2 and never skips a level (h2 > h3 > h4).
    const levels = await end
      .locator('h1, h2, h3, h4, h5, h6')
      .evaluateAll((nodes) => nodes.map((node) => Number(node.tagName.slice(1))))
    expect(levels[0]).toBe(2)
    for (let i = 1; i < levels.length; i++) {
      const current = levels[i] ?? 0
      const previous = levels[i - 1] ?? 0
      expect(current, `heading ${i} level`).toBeGreaterThanOrEqual(3)
      expect(current, `heading ${i} level`).toBeLessThanOrEqual(4)
      expect(current - previous, `heading ${i} jump`).toBeLessThanOrEqual(1)
    }

    const resultSize = await size(end.getByRole('heading', { level: 2 }))
    const sections = await end.getByRole('heading', { level: 3 }).all()
    expect(sections.length).toBeGreaterThanOrEqual(6)
    for (const heading of sections) {
      expect.soft(await size(heading), await heading.innerText()).toBeLessThan(resultSize)
    }

    const overallSection = page.getByRole('region', { name: 'Overall Karma Yoga score' })
    const overallSize = await size(overallSection.getByRole('heading', { level: 3 }))
    const overallSubheadings = await overallSection.getByRole('heading', { level: 4 }).all()
    expect(overallSubheadings).toHaveLength(1)
    for (const heading of overallSubheadings) {
      expect.soft(await size(heading), await heading.innerText()).toBeLessThan(overallSize)
    }

    const dimensionsSection = page.getByRole('region', { name: 'Your five dimensions' })
    const dimensionsSize = await size(dimensionsSection.getByRole('heading', { level: 3 }))
    const dimensionHeadings = await dimensionsSection.getByRole('heading', { level: 4 }).all()
    expect(dimensionHeadings).toHaveLength(DIMENSIONS.length)
    for (const heading of dimensionHeadings) {
      expect.soft(await size(heading), await heading.innerText()).toBeLessThan(dimensionsSize)
    }

    const answersRegion = page.getByRole('region', { name: 'Your answers' })
    const yourAnswersSize = await size(answersRegion.getByRole('heading', { level: 3 }))
    const parts = await answersRegion.getByRole('heading', { level: 4 }).all()
    expect(parts).toHaveLength(PARTS.length)
    for (const heading of parts) {
      expect.soft(await size(heading), await heading.innerText()).toBeLessThan(yourAnswersSize)
    }
  })

  test('prints the scored results and answers, without the controls', async ({ page }) => {
    await gotoReady(page, FLOW)
    await toEnd(page)
    await page.emulateMedia({ media: 'print' })
    await expect(
      page.getByRole('heading', { level: 3, name: 'Overall Karma Yoga score' }),
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { level: 3, name: 'Your five dimensions' }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Your answers' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Download PDF report' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'Print report' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'Retake' })).toBeHidden()
  })

  test(
    'fits without horizontal overflow at 320px and 360px on Basic details and Results',
    { tag: '@self-width' },
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await gotoReady(page, FLOW)
      await waitForPrefill(page)
      expect(await scrollsSideways(page), 'Basic details at 320px').toEqual([])

      await page.setViewportSize({ width: 360, height: 800 })
      expect(await scrollsSideways(page), 'Basic details at 360px').toEqual([])

      await page.getByLabel('Name', { exact: true }).fill('Subhashini Krishnamurthy')
      await page.getByLabel('Age in years', { exact: true }).fill('41')
      await page.getByLabel('Gender', { exact: true }).selectOption('Prefer not to say')
      await page
        .getByLabel('Current Organization', { exact: true })
        .fill('Institute for Contemplative Studies & Applied Psychology')
      await page.getByLabel('Total Work Experience in years', { exact: true }).fill('16.5')
      await toEnd(page, (position) => position % 5)

      expect(await scrollsSideways(page), 'Results at 360px').toEqual([])

      await page.setViewportSize({ width: 320, height: 640 })
      expect(await scrollsSideways(page), 'Results at 320px').toEqual([])
    },
  )

  test('asks before Retake: cancel keeps every answer, confirm clears them and returns to Basic details', async ({
    page,
  }) => {
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    await page.getByLabel('Current Organization', { exact: true }).fill('Custom Retreat')
    await toEnd(page)
    const retake = page.getByRole('button', { name: 'Retake' })
    await retake.click()
    const dialog = page.getByRole('alertdialog', { name: 'Start again?' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Keep my answers' })).toBeFocused()
    await dialog.getByRole('button', { name: 'Keep my answers' }).click()
    await expect(dialog).toBeHidden()
    await expect(retake).toBeFocused()
    await expect(page.getByRole('heading', { level: 3, name: 'Your answers' })).toBeVisible()

    await retake.click()
    await dialog.getByRole('button', { name: 'Clear and start again' }).click()
    await expect(dialog).toBeHidden()
    await expect(detailsHeading(page)).toBeFocused()
    await expect(page).toHaveURL(`${FLOW}?step=details`)
    await expect(page.getByLabel('Current Organization', { exact: true })).toHaveValue('')
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(SIGNED_IN_EMAIL)
    await expect(progress(page)).toHaveAttribute(
      'aria-valuetext',
      'Basic details (optional) · 0 of 45 answered',
    )
    await continueToPart1(page)
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  })

  test('rings a focused control in the Retake dialog in paper’s focus colour', async ({ page }) => {
    await gotoReady(page, FLOW)
    await toEnd(page)
    await page.getByRole('button', { name: 'Retake' }).click()
    const dialog = page.getByRole('alertdialog', { name: 'Start again?' })
    await expect(dialog).toBeVisible()
    await expectPaperFocusRing(dialog.getByRole('button', { name: 'Clear and start again' }))
  })

  test('keeps answers out of browser storage and URLs, and submits once on Finish', async ({
    page,
    context,
  }) => {
    const requests: { url: string; method: string }[] = []
    page.on('request', (request) => requests.push({ url: request.url(), method: request.method() }))
    const stored = () =>
      page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: Object.keys(sessionStorage),
        databases: (await indexedDB.databases()).map(({ name }) => name),
      }))

    await gotoReady(page, INTRO)
    const before = { ...(await stored()), cookies: await context.cookies() }
    await page.getByRole('link', { name: 'Start the Questionnaire' }).click()
    await expect(page).toHaveURL(FLOW)
    await expect(detailsHeading(page)).toBeVisible()
    await waitForPrefill(page)

    const addresses: string[] = [page.url()]
    page.on('framenavigated', (frame) => addresses.push(frame.url()))

    await page.getByLabel('Name', { exact: true }).fill('Meera Vidyarthi')
    await page.getByLabel('Current Organization', { exact: true }).fill('Kashi Vidyapeeth Research')
    await toReview(page, (position) => position % 5)
    addresses.push(page.url())

    expect(
      requests.filter(({ method }) => method !== 'GET'),
      'nothing is submitted before Finish',
    ).toEqual([])

    const [submitResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/questionnaires/karmayoga-scale/submissions/',
      ),
      page.getByRole('button', { name: 'Finish' }).click(),
    ])
    expect(submitResponse.status()).toBe(201)
    await expect(resultsHeading(page)).toBeVisible()
    await expect(page.getByText('Response saved for Care4Mind’s review.')).toBeVisible()
    addresses.push(page.url())

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PDF report' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^karmayoga-scale-results-\d{4}-\d{2}-\d{2}\.pdf$/)

    expect({ ...(await stored()), cookies: await context.cookies() }).toEqual(before)
    const origin = new URL(page.url()).origin
    const privateValues = [
      ...FREQUENCY,
      ...AGREEMENT,
      'Meera',
      'Vidyarthi',
      'Vidyapeeth',
      SIGNED_IN_EMAIL,
    ]
    const postRequests = requests.filter(({ method }) => method !== 'GET')
    expect(postRequests).toHaveLength(1)
    expect(postRequests[0]?.method).toBe('POST')
    expect(new URL(postRequests[0]?.url ?? '').pathname).toBe(
      '/api/questionnaires/karmayoga-scale/submissions/',
    )
    for (const { url, method } of requests.filter((req) => req.method === 'GET')) {
      expect(method, url).toBe('GET')
      expect(new URL(url).origin, url).toBe(origin)
      const address = decodeURIComponent(url)
      for (const secret of privateValues) expect(address, url).not.toContain(secret)
    }
    for (const address of addresses) {
      expect([...new URL(address).searchParams.keys()].filter((key) => key !== 'step')).toEqual([])
      const decoded = decodeURIComponent(address)
      for (const secret of privateValues) expect(decoded, address).not.toContain(secret)
    }
  })

  test('warns before leaving while answers are given and the end screen is not reached', async ({
    page,
  }) => {
    const dialogs: string[] = []
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.type())
      void dialog.accept()
    })
    await gotoReady(page, FLOW)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-hydrated')
    expect(dialogs, 'nothing to lose yet').toEqual([])

    await continueToPart1(page)
    await statements(page).first().getByRole('radio').first().check()
    await page.reload()
    await expect.poll(() => dialogs).toEqual(['beforeunload'])
    await expect(page.locator('html')).toHaveAttribute('data-hydrated')

    await toEnd(page)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-hydrated')
    expect(dialogs, 'the end screen reached').toEqual(['beforeunload'])
  })

  test('asks before a link leaves the flow with answers given: dismissing keeps them', async ({
    page,
  }) => {
    const asked: string[] = []
    let accept = false
    page.on('dialog', (dialog) => {
      asked.push(dialog.type())
      void (accept ? dialog.accept() : dialog.dismiss())
    })
    await gotoReady(page, FLOW)
    await continueToPart1(page)
    const first = statements(page).first().getByRole('radio').first()
    await first.check()

    const home = page.getByRole('banner').getByRole('link', { name: 'Care4Mind home', exact: true })
    await home.click()
    // The dismissal prevents the click synchronously, so no navigation ever starts.
    await expect.poll(() => asked.length).toBe(1)
    await expect(page).toHaveURL(`${FLOW}?step=part-1`)
    await expect(partHeading(page, 1)).toBeVisible()
    await expect(first).toBeChecked()

    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(detailsHeading(page)).toBeVisible()
    await expect(progress(page)).toHaveAttribute(
      'aria-valuetext',
      'Basic details (optional) · 1 of 45 answered',
    )

    const backToIntro = page.getByRole('link', { name: 'Back to its purpose and limits' })
    await backToIntro.click()
    await expect.poll(() => asked.length).toBe(2)
    await expect(page).toHaveURL(`${FLOW}?step=details`)
    await expect(detailsHeading(page)).toBeVisible()
    expect(asked).toEqual(['confirm', 'confirm'])

    accept = true
    await backToIntro.click()
    await expect(page).toHaveURL(INTRO)
    expect(asked).toEqual(['confirm', 'confirm', 'confirm'])
  })

  test('passes over the steps a Retake emptied: one browser Back from Basic details reaches the intro', async ({
    page,
  }) => {
    await gotoReady(page, INTRO)
    await page.getByRole('link', { name: 'Start the Questionnaire' }).click()
    await expect(page).toHaveURL(FLOW)
    await expect(detailsHeading(page)).toBeVisible()
    await toEnd(page)
    await page.getByRole('button', { name: 'Retake' }).click()
    await page.getByRole('button', { name: 'Clear and start again' }).click()
    await expect(detailsHeading(page)).toBeFocused()

    // One browser Back skips every emptied entry straight back to the intro (never reopening answered screens).
    await page.goBack()
    await expect(page).toHaveURL(INTRO)
    await expect(page.getByRole('link', { name: 'Start the Questionnaire' })).toBeVisible()
    // Forward isn't sent back again: it returns to the flow.
    await page.goForward()
    await expect(detailsHeading(page)).toBeVisible()
    await expect(page).toHaveURL(FLOW)
  })

  test('passes over the steps a reload emptied: one browser Back from Basic details reaches the intro', async ({
    page,
  }) => {
    page.on('dialog', (dialog) => void dialog.accept())
    await gotoReady(page, INTRO)
    await page.getByRole('link', { name: 'Start the Questionnaire' }).click()
    await expect(page).toHaveURL(FLOW)
    await expect(detailsHeading(page)).toBeVisible()
    await continueToPart1(page)
    await answerPart(page)
    await next(page).click()
    await expect(page).toHaveURL(`${FLOW}?step=part-2`)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-hydrated')
    await expect(detailsHeading(page)).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(INTRO)
    await expect(page.getByRole('link', { name: 'Start the Questionnaire' })).toBeVisible()
  })

  test('leaves without asking on browser Back from the first step: a client-side traversal can’t be held', async ({
    page,
  }) => {
    const asked: string[] = []
    page.on('dialog', (dialog) => {
      asked.push(dialog.type())
      void dialog.accept()
    })
    await gotoReady(page, INTRO)
    await page.getByRole('link', { name: 'Start the Questionnaire' }).click()
    await expect(page).toHaveURL(FLOW)
    await expect(detailsHeading(page)).toBeVisible()
    await continueToPart1(page)
    await statements(page).first().getByRole('radio').first().check()
    await page.goBack()
    await expect(detailsHeading(page)).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(INTRO)
    expect(asked).toEqual([])
  })

  test('has no axe violations on basic details and every part', async ({ page }) => {
    await gotoReady(page, FLOW)
    await waitForPrefill(page)
    await expectNoAxeViolations(page, 'basic details')
    await continueToPart1(page)
    for (let part = 1; part <= PARTS.length; part++) {
      await expect(partHeading(page, part)).toBeVisible()
      await expectNoAxeViolations(page, `part ${part}`)
      await answerPart(page)
      await next(page).click()
    }
  })
})

/** Every view transition started, with whether its snapshots moved. */
function recordTransitions(page: Page) {
  return page.addInitScript(() => {
    const transitions: { moved: boolean | null }[] = []
    Object.defineProperty(window, '__transitions', { value: transitions })
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((options: Parameters<typeof start>[0]) => {
      const record: { moved: boolean | null } = { moved: null }
      transitions.push(record)
      const transition = start(options)
      transition.ready
        .then(() => {
          record.moved = document.getAnimations().some((animation) => {
            const effect = animation.effect as KeyframeEffect | null
            return (
              /^::view-transition-(old|new)/.test(effect?.pseudoElement ?? '') &&
              Number(effect?.getComputedTiming().duration) > 1
            )
          })
        })
        .catch(() => (record.moved = false))
      return transition
    }) as typeof document.startViewTransition
  })
}

const transitions = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __transitions: { moved: boolean | null }[] }).__transitions,
  )

test.describe('motion', () => {
  test('turns the page between steps, and keeps the end screen still', async ({ page }) => {
    await recordTransitions(page)
    await gotoReady(page, FLOW)
    await continueToPart1(page)
    await answerPart(page)
    await next(page).click()
    await expect(partHeading(page, 2)).toBeVisible()
    await expect.poll(() => transitions(page)).toEqual([{ moved: true }, { moved: true }])

    for (let part = 2; part <= PARTS.length; part++) {
      await expect(partHeading(page, part)).toBeVisible()
      await answerPart(page)
      await next(page).click()
    }
    await expect(reviewHeading(page)).toBeVisible()
    const turned = (await transitions(page)).length
    // Park the pointer in a corner before pressing Finish from the keyboard so what is checked is
    // motion the end screen starts by itself.
    await page.mouse.move(0, (page.viewportSize()?.height ?? 800) - 1)
    await page.getByRole('button', { name: 'Finish' }).press('Enter')
    const end = resultsSection(page)
    await expect(end).toBeVisible()
    await page.waitForTimeout(400)
    expect((await transitions(page)).length, 'no page turn into the end screen').toBe(turned)
    expect(
      await end.evaluate(
        (section) =>
          document.getAnimations().filter((animation) => {
            const target = (animation.effect as KeyframeEffect | null)?.target
            return target && section.contains(target) && animation.playState === 'running'
          }).length,
      ),
      'nothing on the end screen moves',
    ).toBe(0)
  })

  test.describe('reduced', () => {
    test.use({ reducedMotion: 'reduce' })

    test('changes step at once', async ({ page }) => {
      await recordTransitions(page)
      await gotoReady(page, FLOW)
      await continueToPart1(page)
      await answerPart(page)
      await next(page).click()
      await expect(partHeading(page, 2)).toBeVisible()
      await expect
        .poll(async () => {
          const recorded = await transitions(page)
          return recorded.length >= 2 && recorded.every(({ moved }) => moved === false)
        })
        .toBe(true)
    })
  })
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('says the flow needs JavaScript, and leads back to the intro', async ({ page }) => {
    await page.goto(FLOW)
    await expect(
      page.getByRole('heading', { level: 2, name: 'This Questionnaire needs JavaScript' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Back to what the KarmaYoga Scale is for, and its limits' }),
    ).toHaveAttribute('href', INTRO)
    await expect(statements(page)).toHaveCount(0)
  })
})
