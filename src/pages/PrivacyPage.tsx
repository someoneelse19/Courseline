import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { cardClass, ExternalLabel, linkClass } from '../components/ui';

// /privacy, open to anyone, signed in or not (App.tsx shows it before the sign-in check). Keep it true: a change to what
// is stored, what passes through proxy/worker.js or which outside hosts are used (lib/csp.ts) changes this page too.

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl p-4 sm:py-10">
      <div className={`space-y-6 p-6 text-sm leading-relaxed ${cardClass}`}>
        <header className="space-y-1">
          <h1 className="text-2xl font-bold">{t('Privacy')}</h1>
          <p className="text-muted">{t('What Courseline does with your Canvas token and your data.')}</p>
        </header>
        <Section title={t('Who runs it')}>
          <p>{t('Courseline is a student’s personal project. It is not part of Canvas, Instructure or your school, and none of them has approved it.')}</p>
        </Section>
        <Section title={t('Your token')}>
          <p>{t('A Canvas access token can do almost everything you can do in Canvas: read your grades and messages, submit work and write in your name.')}</p>
          <p>{t('On courseline.app it is kept encrypted in a cookie that no script on the page can read, and that only Courseline’s server can open. If your browser refuses that cookie, or if you run Courseline yourself, it is saved encrypted in this browser instead. Logging out deletes it; without a connection, as soon as there is one again.')}</p>
          <p>{t('While the page is open, a harmful script on it could still act as you in Canvas, or read the token as you type it. So could a harmful browser extension, or someone using your unlocked computer.')}</p>
        </Section>
        <Section title={t('What passes through Courseline’s server')}>
          <p>{t('On courseline.app, everything between you and Canvas goes through a small server at api.courseline.app, run on Cloudflare: your token, and what you read, write, upload and download. It passes each request on to Canvas, and is set up to keep no copy and no log.')}</p>
          <p>{t('Whoever runs that server could change it to read what passes through. Using the site means trusting them with your token.')}</p>
        </Section>
        <Section title={t('What stays in this browser')}>
          <p>{t('Your settings, what you have already seen, and the text you are writing to hand in for an assignment are kept in this browser. Logging out leaves them there, and asks about that text. Anything else you type and do not send is only in the open tab. Clearing this site’s data in your browser deletes everything.')}</p>
          <p>{t('So that it opens faster, an encrypted copy of your courses, grades, pages, announcements, discussion lists and calendar is also kept for up to a week. Logging out deletes it, and you can turn it off in Settings → General.')}</p>
        </Section>
        <Section title={t('Other companies involved')}>
          <p>{t('Courseline has no ads, analytics or tracking. The site is hosted on GitHub Pages and delivered by Cloudflare. Opening a code file loads the editor from the jsDelivr CDN, and videos or images that teachers embed load from where they are hosted. Those services see your IP address, as any website does.')}</p>
        </Section>
        <Section title={t('If something crashes')}>
          <p>{t('Nothing is sent by itself. The crash screen lets you send a report, and shows it first: what failed, on which kind of screen, the version, your browser and language. It is kept for 90 days on Cloudflare, without your name, school or address.')}</p>
        </Section>
        <Section title={t('How to stay safe, and how to stop')}>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t('Create a token only for Courseline, with a short expiry date.')}</li>
            <li>{t('Do not sign in on a shared computer.')}</li>
            <li>{t('To stop, log out here, then delete the token in Canvas → Account → Settings → Approved Integrations. It stops working at once.')}</li>
          </ul>
        </Section>
        <Section title={t('Questions')}>
          <p>
            {t('Ask on the project’s page on GitHub. It is public: never post your token, grades or messages there.')}{' '}
            <a href="https://github.com/someoneelse19/Courseline/issues" target="_blank" rel="noreferrer" className={linkClass}>
              <ExternalLabel>{t('Courseline on GitHub')}</ExternalLabel>
            </a>
          </p>
        </Section>
        <Link to="/" className={`inline-block ${linkClass}`}>
          {t('Back to Courseline')}
        </Link>
      </div>
    </main>
  );
}
