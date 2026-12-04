import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, CONTROLLER_NAME, DATA_REGION, MINIMUM_ACCOUNT_AGE, POLICY_VERSION } from './policy';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-8">
      <h2 id={id} className="text-xl font-medium">
        {title}
      </h2>
      <div className="mt-2 grid gap-3 text-ink/90">{children}</div>
    </section>
  );
}

const mail = (
  <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">
    {CONTACT_EMAIL}
  </a>
);

export default function PrivacyPage() {
  return (
    <article className="max-w-prose">
      <header>
        <h1 className="text-3xl font-medium tracking-tight">Privacy policy</h1>
        <p className="mt-2 text-sm text-muted">
          Version {POLICY_VERSION}. This version applies from{' '}
          {new Date(`${POLICY_VERSION}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
        </p>
      </header>

      <Section id="short" title="The short version">
        <ul className="list-disc space-y-1 pl-5">
          <li>Without an account, your progress stays in your browser. We never receive it.</li>
          <li>With an account, we store your email address and your learning progress so you can use it on any device.</li>
          <li>No ads, no analytics, no tracking cookies, and we don't sell or share your data.</li>
          <li>You can download all your data or delete your account at any time in Settings.</li>
        </ul>
      </Section>

      <Section id="who" title="Who is responsible">
        <p>
          {CONTROLLER_NAME} runs VerbQuest and is responsible for your data (the data controller under the GDPR).
          Contact: {mail}.
        </p>
      </Section>

      <Section id="no-account" title="Using VerbQuest without an account">
        <p>
          Your XP, streaks, verb results and settings are saved in your browser's storage (IndexedDB) on your device.
          They are not sent to us. Clearing your browser data removes them.
        </p>
        <p>
          The website is delivered by our hosting provider, Vercel Inc. Like any web server, it processes technical
          data such as your IP address and browser type to send you the pages and protect the service from abuse. We
          don't use this data to identify or track you.
        </p>
      </Section>

      <Section id="account" title="If you create an account">
        <p>We store:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>your email address and password (the password is stored only as a secure hash; nobody can read it);</li>
          <li>when the account was created and when you last signed in;</li>
          <li>which version of this policy you accepted and when, and that you confirmed you are {MINIMUM_ACCOUNT_AGE} or older;</li>
          <li>
            your learning progress: XP, streaks, daily goal, results per topic and verb, review schedule, achievements,
            your last 500 games and your settings.
          </li>
        </ul>
        <p>
          We use this only to run your account and keep your progress in step across devices (GDPR Article 6(1)(b):
          needed to provide the service you asked for), and to send account emails such as the address confirmation
          and password reset. We keep the record of your acceptance to show that you agreed to this policy.
        </p>
      </Section>

      <Section id="where" title="Where your data is kept">
        <p>
          Accounts and synced progress are stored by Supabase Inc. on servers in {DATA_REGION}. Supabase also sends
          the account emails. The step that deletes an account runs on Vercel in the same region. Both companies
          process the data only on our behalf.
        </p>
        <p>
          On your device we use browser storage that the app needs to work: IndexedDB for your progress and local
          storage to keep you signed in. We don't use cookies for advertising or tracking.
        </p>
      </Section>

      <Section id="retention" title="How long we keep it">
        <p>
          We keep your account data until you delete your account. Deleting it removes your synced progress and your
          account straight away. Signing out removes your progress from that device; it stays in your account.
        </p>
        <p>Our providers may keep security logs and backups for a limited period before they are overwritten.</p>
      </Section>

      <Section id="rights" title="Your rights">
        <p>Under the GDPR you can:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            get a copy of your data: <Link to="/settings#account" className="underline underline-offset-2">Settings</Link>{' '}
            → Download my data (a JSON file you can also take elsewhere);
          </li>
          <li>
            delete your account and its data: <Link to="/settings#account" className="underline underline-offset-2">Settings</Link>{' '}
            → Delete account;
          </li>
          <li>ask us to correct your data, or object to or restrict how we use it, by writing to {mail};</li>
          <li>complain to the data protection authority in your country.</li>
        </ul>
      </Section>

      <Section id="age" title="Age">
        <p>
          Accounts are for people aged {MINIMUM_ACCOUNT_AGE} or older. Anyone can use VerbQuest without an account. If
          you believe someone younger has created an account, write to {mail} and we will delete it.
        </p>
      </Section>

      <Section id="changes" title="Changes to this policy">
        <p>
          The version and date are shown at the top of this page. The version you accepted is stored with your
          account.
        </p>
      </Section>
    </article>
  );
}
