import React from 'react';

interface LegalPageProps {
  type: 'terms' | 'privacy';
  onNavigate: (path: string) => void;
}

export const LegalPage: React.FC<LegalPageProps> = ({ type, onNavigate }) => {
  if (type === 'terms') {
    return (
      <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10 max-w-4xl mx-auto space-y-6">
        <header className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
          <p className="text-xs font-medium uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
            Site Governance
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50">
            Usage Terms
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Effective Date: November 28, 2026
          </p>
        </header>

        <div className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-prose">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              1. Directory Purpose & Accuracy
            </h2>
            <p>
              The Kenya Senior Schools Directory helps families, learners, and educators look up
              exam registration codes, county and sub-county locations, placement tiers, and
              boarding or day school details. While records are checked and updated regularly,
              official admission and examination decisions should always be confirmed directly with
              the school or the Ministry of Education.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              2. Acceptable Use
            </h2>
            <p>
              Students, parents, researchers, and search engines may browse and share individual
              school and county pages freely. Automated bulk downloading of website pages that slows
              access for mobile visitors is not permitted; software integrations should use an
              authorized developer key.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              3. Developer Access & Fair Limits
            </h2>
            <p>
              Developer keys are tied to an individual account and include fair per-minute request
              limits to keep the directory fast for everyone. Keep your keys private. The site
              administrator may suspend or revoke keys if misuse or excessive automated traffic is
              detected.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              4. School Correction Submissions
            </h2>
            <p>
              When you submit a school record update through our correction form, you confirm that
              the information is accurate to the best of your knowledge and allow us to publish
              verified corrections across the directory.
            </p>
          </section>
        </div>

        <footer className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-4 text-xs font-semibold text-emerald-800 dark:text-emerald-400">
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/privacy');
            }}
            className="hover:underline"
          >
            Read Privacy Policy →
          </a>
          <a
            href="/directory"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/directory');
            }}
            className="hover:underline"
          >
            Return to Directory
          </a>
        </footer>
      </article>
    );
  }

  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10 max-w-4xl mx-auto space-y-6">
      <header className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
        <p className="text-xs font-medium uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
          Data Protection
        </p>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50">
          Privacy Policy
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Effective Date: November 28, 2026
        </p>
      </header>

      <div className="space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-prose">
        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            1. Information We Collect
          </h2>
          <p>
            Reading school pages and searching counties requires no account and collects no personal
            details. If you sign in with Google, GitHub, Facebook, or Email & Password to submit
            tracked corrections or request developer access, we store only your name, verified email
            address, and sign-in method securely.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            2. Correction Requests & Contact Info
          </h2>
          <p>
            Your name and email in a school update request are visible only to site administrators
            for verifying the correction and updating request status. Personal contact information is
            never shown on public school pages.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            3. Mobile Data & Theme Preferences
          </h2>
          <p>
            To save mobile data, recently viewed search pages are stored temporarily in your
            browser session and cleared when you close your tab. Your chosen Light or Dark display
            theme is saved locally in your browser.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            4. Access & Removal Rights
          </h2>
          <p>
            In accordance with the Kenya Data Protection Act, 2019, you can revoke developer access
            keys at any time or contact the administrator via the Update Form to request removal of
            your profile or submitted notes.
          </p>
        </section>
      </div>

      <footer className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-4 text-xs font-semibold text-emerald-800 dark:text-emerald-400">
        <a
          href="/terms"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/terms');
          }}
          className="hover:underline"
        >
          Read Usage Terms →
        </a>
        <a
          href="/directory"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/directory');
          }}
          className="hover:underline"
        >
          Return to Directory
        </a>
      </footer>
    </article>
  );
};
