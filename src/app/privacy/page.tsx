import type { Metadata } from 'next'

import { DeleteAccount } from '@/components/login'
import { ReadingPage } from '@/components/ReadingPage'
import { hrefFor } from '@/content'
import { metadataFor } from '@/lib/metadata'

import reading from '@/styles/reading.module.css'
import styles from './page.module.css'

const PATH = hrefFor({ page: 'privacy' })

export function generateMetadata(): Promise<Metadata> {
  return metadataFor(PATH)
}

/**
 * The Privacy page: a draft for the Client's adviser, which says only what the site does today.
 * It exists only while the login switch is on, because `metadataFor` answers 404 for a path that
 * isn't in this build's route registry. The contact line is a placeholder until the Client names
 * an address.
 */
export default function PrivacyPage() {
  return (
    <ReadingPage path={PATH} titleId="privacy-title" title="Privacy">
      <p>
        This page says what Care4Mind keeps when you make an account, who helps run the site and how
        to delete your account.
      </p>

      <section className={reading.section} aria-labelledby="privacy-keep-title">
        <h2 id="privacy-keep-title" className={reading.sectionTitle}>
          What we keep
        </h2>
        <ul className={styles.list}>
          <li>Your name and email address, which you give when you sign up through WorkOS.</li>
          <li>
            A user-session, the record that you are logged in, managed by WorkOS and kept in an
            encrypted cookie in your browser until you log out or it expires.
          </li>
          <li>
            Basic sign-in security signals checked by WorkOS Radar (such as connection address and
            browser details) to stop automated sign-ups and account abuse.
          </li>
          <li>
            Your completed KarmaYoga Scale responses (scores, answers, any optional basic details
            you enter, and your signed-in account name and email), stored in Neon PostgreSQL for
            Care4Mind’s review.
          </li>
        </ul>
        <p>
          We ask for no password and no phone number, so we keep neither. In-progress answers stay
          only in your browser until you finish; once you complete the KarmaYoga Scale, your result
          and any details you entered are saved for Care4Mind’s review.
        </p>
        <p>
          Once you log in, your browser holds two cookies: an encrypted session cookie that keeps
          you logged in, and a plain browser hint cookie that tells our pages whether to show Log in
          or Log out.
        </p>
      </section>

      <section className={reading.section} aria-labelledby="privacy-who-title">
        <h2 id="privacy-who-title" className={reading.sectionTitle}>
          Who helps run the site
        </h2>
        <ul className={styles.list}>
          <li>
            Vercel hosts the site, and sees your connection address and browser details when you
            open a page.
          </li>
          <li>
            WorkOS handles sign-up, log-in, one-time sign-in emails, Google sign-in, your account
            record, and built-in bot and fraud protection (WorkOS Radar).
          </li>
          <li>
            Neon stores completed KarmaYoga Scale responses in a PostgreSQL database for Care4Mind’s
            review.
          </li>
        </ul>
      </section>

      <section className={reading.section} aria-labelledby="privacy-delete-title">
        <h2 id="privacy-delete-title" className={reading.sectionTitle}>
          Deleting your account
        </h2>
        <p>
          You can delete your account at any time from this page while you are logged in. If you
          logged in more than five minutes ago, WorkOS will ask you to log in again to confirm it is
          really you. Deleting removes your WorkOS account (your name, your email address and every
          user-session) immediately and also deletes any KarmaYoga Scale responses linked to your
          account, and it can’t be undone. If you aren’t logged in, log in first and come back to
          this page.
        </p>
        <DeleteAccount />
      </section>

      <section className={reading.section} aria-labelledby="privacy-contact-title">
        <h2 id="privacy-contact-title" className={reading.sectionTitle}>
          Questions
        </h2>
        <p>
          To ask about your data, write to <strong>[CONTACT ADDRESS TO BE ADDED]</strong>.
        </p>
      </section>
    </ReadingPage>
  )
}
