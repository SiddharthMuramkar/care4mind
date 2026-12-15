import type { Metadata } from 'next'
import Link from 'next/link'

import { art, heroPlates } from '@/art'
import { FolkBorder, HeroPlates, MedallionRing, Sticker } from '@/components/art'
import { ConceptCard } from '@/components/ConceptCard'
import cta from '@/components/Cta'
import { Emblem } from '@/components/Emblem'
import { Fleuron } from '@/components/Fleuron'
import { Folio } from '@/components/Folio'
import { AuthErrorNotice } from '@/components/login'
import { OrnamentRule } from '@/components/OrnamentRule'
import { PageTurn, turnForward } from '@/components/PageTurn'
import { PartnerLogos } from '@/components/PartnerLogos'
import { Text } from '@/components/prose'
import { TopicCard } from '@/components/topics'
import { home, hrefFor, site, topics } from '@/content'
import { cx } from '@/lib/cx'
import { metadataFor } from '@/lib/metadata'

import { heroLinks } from './hero-links'
import styles from './page.module.css'

export function generateMetadata(): Promise<Metadata> {
  return metadataFor(hrefFor({ page: 'home' }))
}

export default async function HomePage() {
  const [page, topicCards, routes] = await Promise.all([home.get(), topics.list(), site.routes()])
  const startHereListed = routes.some((route) => route.kind === 'start')
  const loginListed = routes.some((route) => route.kind === 'privacy')
  const closingLink = heroLinks(page.hero, startHereListed)[0]
  const plates = heroPlates.map((id) => {
    const { src, width, height, alt, caption } = art(id)
    return { id, src, width, height, alt, caption }
  })

  return (
    <PageTurn>
      <main id="main" className={styles.main}>
        {loginListed ? <AuthErrorNotice /> : null}
        <section className={styles.hero} aria-labelledby="home-title">
          <Folio className={styles.heroFolio}>
            <div className={styles.heroMedia}>
              <HeroPlates
                plates={plates}
                ring={<MedallionRing size={480} still />}
                className={styles.heroPlate}
              />
              <Fleuron draw className={styles.heroFleuron} />
            </div>
            <p className={styles.motto}>
              <span lang="sa-Deva" className={styles.heroDeva}>
                {page.shloka.devanagari}
              </span>
              <span lang="sa-Latn" className={styles.heroIast}>
                {page.shloka.iast}
              </span>
              <span className={styles.translation}>{page.shloka.translation}</span>
            </p>
            <h1 id="home-title" className={styles.heroTitle}>
              {page.hero.promise}
            </h1>
            <p className={styles.subhead}>{page.hero.subhead}</p>
            <p className={styles.ctas}>
              {heroLinks(page.hero, startHereListed).map((link, i) =>
                i === 0 ? (
                  <Link key={link.href} href={link.href} className={cta.primary} data-ink>
                    {link.label}
                  </Link>
                ) : (
                  <Link key={link.href} href={link.href} className={styles.textLink}>
                    {link.label}
                  </Link>
                ),
              )}
            </p>
            <p className={styles.intro}>
              <Text text={page.intro} />
            </p>
          </Folio>
        </section>

        {page.onYourMind.length > 0 ? (
          <>
            <section
              id="on-your-mind"
              className={styles.section}
              aria-labelledby="on-your-mind-title"
            >
              <div className={styles.sectionHead}>
                <h2 id="on-your-mind-title" className={styles.sectionTitle}>
                  What’s on your mind?
                </h2>
                <Sticker
                  art={art('sticker-mind-dome')}
                  size={56}
                  className={styles.sectionSticker}
                />
              </div>
              <ul className={styles.mindChips}>
                {page.onYourMind.map(({ label, concept }) => (
                  <li key={label}>
                    <Link
                      href={hrefFor({ kind: 'concept', id: concept.slug })}
                      transitionTypes={turnForward}
                      className={styles.mindChip}
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <OrnamentRule className={styles.rule} />
          </>
        ) : (
          <section id="on-your-mind" className={styles.slot} />
        )}

        <section
          id="topics"
          className={cx(styles.section, styles.topicsBand)}
          aria-labelledby="topics-title"
        >
          <h2 id="topics-title" className={styles.sectionTitle}>
            Explore by topic
          </h2>
          <ul className={styles.topics}>
            {topicCards.map((topic) => (
              <li key={topic.slug}>
                <TopicCard topic={topic} />
              </li>
            ))}
          </ul>
        </section>

        <OrnamentRule className={styles.rule} />

        <section id="featured" className={styles.section} aria-labelledby="featured-title">
          <h2 id="featured-title" className={styles.sectionTitle}>
            Start with these
          </h2>
          <ul className={styles.cards}>
            {page.featured.map((concept) => (
              <li key={concept.slug}>
                <ConceptCard
                  featured
                  pictureSize={72}
                  concept={concept}
                  action={
                    <Link
                      href={hrefFor({ kind: 'concept', id: concept.slug })}
                      transitionTypes={turnForward}
                    >
                      Read about&nbsp;<span lang={concept.lang}>{concept.name}</span>
                    </Link>
                  }
                />
              </li>
            ))}
          </ul>
          <p className={styles.featuredMore}>
            <Link
              href={hrefFor({ page: 'concepts' })}
              transitionTypes={turnForward}
              className={styles.textLink}
            >
              Browse all concepts
            </Link>
          </p>
        </section>

        <OrnamentRule className={styles.rule} />

        <div className={styles.lowerSpectrum}>
          <section
            id="how-it-works"
            className={cx(styles.section, styles.howItWorksBand)}
            aria-labelledby="how-it-works-title"
          >
            <h2 id="how-it-works-title" className={styles.sectionTitle}>
              How it works
            </h2>
            <p className={styles.sectionIntro}>
              <Text text={page.howItWorks} />
            </p>
            <ol className={styles.steps}>
              <li className={styles.step}>
                <span className={styles.stepNum} aria-hidden="true">
                  01
                </span>
                <h3 className={styles.stepTitle}>Pick a topic</h3>
                <p className={styles.stepBody}>
                  Start with one of the five themes or an everyday question that brings you here.
                </p>
                <a href="#topics" className={styles.stepLink}>
                  Browse the five topics
                </a>
              </li>
              <li className={styles.step}>
                <span className={styles.stepNum} aria-hidden="true">
                  02
                </span>
                <h3 className={styles.stepTitle}>Read the plain summary</h3>
                <p className={styles.stepBody}>
                  Each concept opens in everyday English with its Sanskrit name and meaning glossed.
                </p>
                <Link
                  href={hrefFor({ page: 'concepts' })}
                  transitionTypes={turnForward}
                  className={styles.stepLink}
                >
                  See all concepts
                </Link>
              </li>
              <li className={styles.step}>
                <span className={styles.stepNum} aria-hidden="true">
                  03
                </span>
                <h3 className={styles.stepTitle}>Go deeper</h3>
                <p className={styles.stepBody}>
                  Follow every idea back to original Sanskrit verses, translations, and scholarly
                  citations.
                </p>
                <Link
                  href={hrefFor({ page: 'texts' })}
                  transitionTypes={turnForward}
                  className={styles.stepLink}
                >
                  Read traditional texts
                </Link>
              </li>
            </ol>
          </section>

          <OrnamentRule className={styles.spectrumRule} />

          <section
            id="who-behind"
            className={cx(styles.section, styles.whoBehind, styles.whoBehindBand)}
            aria-labelledby="who-behind-title"
          >
            <div className={styles.emblem}>
              <Emblem variant="ring" size={120} decorative={false} className={styles.emblemImg} />
            </div>
            <h2 id="who-behind-title" className={styles.sectionTitle}>
              Who’s behind this
            </h2>
            <p className={styles.sectionIntro}>
              <Text text={page.whoBehind} />
            </p>
            <PartnerLogos variant="section" className={styles.whoPartners} />
            <p className={styles.whoLinks}>
              <Link
                href={hrefFor({ page: 'references' })}
                transitionTypes={turnForward}
                className={styles.whoLink}
              >
                References
              </Link>
              <span aria-hidden="true">·</span>
              <Link
                href={hrefFor({ page: 'credits' })}
                transitionTypes={turnForward}
                className={styles.whoLink}
              >
                Picture credits
              </Link>
            </p>
          </section>

          <section className={styles.closingSection} aria-label="Closing">
            <FolkBorder variant="dot-line" className={styles.closingBorder} />
            <p className={styles.closing}>
              <Text text={page.closing} />
            </p>
            {closingLink ? (
              <p className={styles.closingCta}>
                <Link href={closingLink.href} className={cta.primary} data-ink>
                  {closingLink.label}
                </Link>
              </p>
            ) : null}
          </section>
        </div>
      </main>
    </PageTurn>
  )
}
