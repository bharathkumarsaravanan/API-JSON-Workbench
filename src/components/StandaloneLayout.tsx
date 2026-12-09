import type { ReactNode } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  ExternalLink,
  KeyRound,
  Shield,
} from 'lucide-react';
import type { WebRoute } from '../types/workbench';
import { DODO_CHECKOUT_URL, IS_DEV_BUILD } from '../utils/license';

const IS_CHROME_STORE_LIVE = false;
const CHROME_STORE_URL =
  'https://chromewebstore.google.com/detail/kiedkmclcnejahfgpioleffjgfghncfk';

interface StandaloneLayoutProps {
  route: WebRoute;
  isPro: boolean;
  onNavigate: (route: WebRoute) => void;
  onOpenProModal: () => void;
  workbench: ReactNode;
}

const FREE_FEATURES = [
  'Live fetch & XMLHttpRequest interception (MAIN world)',
  'Binary & gzipped payload detection',
  'Hide Analytics domain filter (PostHog, GA, Sentry, Segment)',
  'Formatted JSON viewer, search, Copy JSON & Copy as cURL',
  'Pin Baseline & Request Tester',
];

const PRO_FEATURES = [
  'Everything in Free',
  'Gemini AI TypeScript interfaces & Zod schema generation',
  'Edge-case chaos mock JSON generation',
  'Inject Mock Override live into fetch & XHR',
  'Structural Baseline Diff (added, removed & type drift)',
];

function ChromeStoreCTA() {
  const className = `inline-flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-medium ${
    IS_CHROME_STORE_LIVE
      ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b] hover:bg-zinc-200'
      : 'border-[#27272a] bg-zinc-950 text-zinc-300 hover:bg-zinc-900'
  }`;

  if (!IS_CHROME_STORE_LIVE) {
    return (
      <span
        className={className}
        title="Submitted to Chrome Web Store — available on Edge now"
        aria-label="Add to Chrome — In Review. Submitted to Chrome Web Store; available on Edge now."
      >
        <span>Add to Chrome</span>
        <span className="rounded border border-[#3f3f46] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide text-zinc-400">
          In Review
        </span>
      </span>
    );
  }

  return (
    <a
      href={CHROME_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      <span>Add to Chrome</span>
      <ExternalLink className="h-3.5 w-3.5" />
    </a>
  );
}

function LegalPageShell({
  title,
  updatedAt,
  onBack,
  children,
}: {
  title: string;
  updatedAt: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Workbench</span>
      </button>

      <article className="rounded-md border border-[#27272a] bg-zinc-950 p-6 sm:p-8">
        <div className="border-b border-[#27272a] pb-4">
          <h1 className="text-xl font-semibold tracking-tight text-[#fafafa]">
            {title}
          </h1>
          <p className="mt-1 font-mono text-[11px] text-zinc-500">
            Effective date: {updatedAt}
          </p>
        </div>

        <div className="mt-5 space-y-5 text-xs leading-relaxed text-zinc-300">
          {children}
        </div>
      </article>
    </main>
  );
}

export function StandaloneLayout({
  route,
  isPro,
  onNavigate,
  onOpenProModal,
  workbench,
}: StandaloneLayoutProps) {
  function handleNavClick(
    e: React.MouseEvent<HTMLAnchorElement>,
    target: WebRoute,
  ) {
    e.preventDefault();
    onNavigate(target);
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#09090b] text-[#fafafa]">
      {/* Monochrome Top Header */}
      <header className="border-b border-[#27272a] bg-[#09090b]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <div className="flex items-center gap-2">
              <a
                href="/"
                onClick={(e) => handleNavClick(e, '/')}
                className="inline-flex items-center gap-2 text-[#fafafa] hover:opacity-90"
              >
                <Activity className="h-4 w-4 shrink-0" />
                <h1 className="text-base font-semibold tracking-tight">
                  API &amp; JSON Workbench
                </h1>
              </a>
              {IS_DEV_BUILD && (
                <span className="rounded border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  [DEV BUILD]
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Live fetch/XHR inspector, structural schema diffing, and AI
              TypeScript, Zod &amp; chaos mock generation in your Chrome Side
              Panel.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {route !== '/' && (
              <a
                href="/"
                onClick={(e) => handleNavClick(e, '/')}
                className="rounded border border-[#27272a] bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
              >
                Workbench
              </a>
            )}
            <a
              href="#pricing"
              onClick={(e) => {
                if (route !== '/') {
                  e.preventDefault();
                  onNavigate('/');
                }
              }}
              className="rounded border border-[#27272a] bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
            >
              Pricing
            </a>
            <button
              type="button"
              onClick={onOpenProModal}
              className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium ${
                isPro
                  ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b]'
                  : 'border-[#27272a] bg-zinc-950 text-[#fafafa] hover:bg-zinc-900'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{isPro ? 'Pro Active' : 'Activate Pro'}</span>
            </button>
          </div>
        </div>
      </header>

      {route === '/' && (
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-6 sm:px-6">
          {/* Interactive Workbench */}
          <section aria-label="Interactive API Workbench">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-[#fafafa]">
                  Inspect APIs as you work
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Capture, inspect, and test requests from your browser.
                </p>
              </div>
              <ChromeStoreCTA />
            </div>
            <div className="h-[620px] w-full overflow-hidden rounded-md border border-[#27272a] bg-[#09090b]">
              {workbench}
            </div>
          </section>

          {/* Pricing Section */}
          <section id="pricing" className="border-t border-[#27272a] pt-8">
            <div className="mb-6">
              <h2 className="text-base font-semibold tracking-tight text-[#fafafa]">
                Free vs. Pro ($15 One-Time Lifetime License)
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Inspect traffic locally for free forever, or unlock AI codegen,
                mock injection, and baseline diffing with a single lifetime
                payment.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* Free Tier */}
              <div className="flex flex-col justify-between rounded-md border border-[#27272a] bg-zinc-950 p-5">
                <div>
                  <div className="flex items-baseline justify-between border-b border-[#27272a] pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#fafafa]">
                        Free
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Local network capture &amp; inspection
                      </p>
                    </div>
                    <span className="font-mono text-lg font-semibold text-[#fafafa]">
                      $0
                    </span>
                  </div>

                  <ul className="mt-4 space-y-2">
                    {FREE_FEATURES.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs text-zinc-300"
                      >
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 pt-3 text-[11px] text-zinc-500">
                  Included out of the box — no account required.
                </div>
              </div>

              {/* Pro Tier */}
              <div className="flex flex-col justify-between rounded-md border border-[#fafafa]/60 bg-zinc-950 p-5">
                <div>
                  <div className="flex items-baseline justify-between border-b border-[#27272a] pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#fafafa]">
                        Pro
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        $15 One-Time Lifetime License
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-lg font-semibold text-[#fafafa]">
                        $15
                      </span>
                      <span className="ml-1 font-mono text-[10px] text-zinc-400">
                        lifetime
                      </span>
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2">
                    {PRO_FEATURES.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs text-zinc-200"
                      >
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#fafafa]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={DODO_CHECKOUT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded border border-[#fafafa] bg-[#fafafa] px-3 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200"
                    >
                      <span>Buy Pro ($15)</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={onOpenProModal}
                      className="inline-flex items-center gap-1.5 rounded border border-[#27272a] bg-[#09090b] px-3 py-1.5 text-xs font-medium text-[#fafafa] hover:bg-zinc-900"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>
                        {isPro ? 'Manage Pro License' : 'Enter License Key'}
                      </span>
                    </button>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500">
                    14-day refund guarantee
                  </span>
                </div>
              </div>
            </div>
          </section>
        </main>
      )}

      {route === '/privacy' && (
        <LegalPageShell
          title="Privacy Policy"
          updatedAt="November 25, 2026"
          onBack={() => onNavigate('/')}
        >
          <div className="flex items-start gap-2.5 rounded border border-[#27272a] bg-[#09090b] p-3 text-zinc-200">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#fafafa]" />
            <p>
              <strong>Local-First Guarantee:</strong> Fetch/XHR inspection,
              JSON formatting, mock rules, and saved baselines run locally in
              your browser. The extension does not collect or transmit your
              browsing history or captured network traffic to our servers.
            </p>
          </div>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              1. Network Capture &amp; Storage
            </h2>
            <p>
              API &amp; JSON Workbench intercepts <code>fetch</code> and{' '}
              <code>XMLHttpRequest</code> calls inside your active browser tab
              strictly for display in the Side Panel. Captured entries are held
              in extension memory, while pinned baselines, mock overrides, and
              preferences are saved locally via <code>chrome.storage.local</code>{' '}
              (or <code>localStorage</code> in standalone web mode).
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              2. Optional Google Gemini AI Requests
            </h2>
            <p>
              When you click <strong>Generate with Gemini</strong> in the{' '}
              <strong>Types &amp; Mock</strong> tab, schema generation uses
              Google&apos;s Gemini API. The selected request&apos;s
              method, URL, status, request payload, and response body are sent
              directly from your browser to Google&apos;s Gemini API (
              <code>generativelanguage.googleapis.com</code>) using your
              provided API key. No intermediate proxy server receives your data.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              3. License Activation
            </h2>
            <p>
              Optional Pro license activation and validation send the license
              key and extension instance label only to the licensing endpoint
              to verify entitlement. Checkout is handled externally by Dodo
              Payments.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              4. Contact
            </h2>
            <p>
              For support, visit{' '}
              <a
                href="https://api-json-workbench.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#fafafa] underline underline-offset-2"
              >
                api-json-workbench.vercel.app
              </a>
              . Privacy questions can also be sent to{' '}
              <a
                href="mailto:bharathsaravananofficial@gmail.com"
                className="text-[#fafafa] underline underline-offset-2"
              >
                bharathsaravananofficial@gmail.com
              </a>
              .
            </p>
          </section>
        </LegalPageShell>
      )}

      {route === '/terms' && (
        <LegalPageShell
          title="Terms of Service"
          updatedAt="November 25, 2026"
          onBack={() => onNavigate('/')}
        >
          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              1. Acceptance &amp; Permitted Use
            </h2>
            <p>
              By installing or using API &amp; JSON Workbench (the Chrome
              extension or standalone web app), you agree to use the tool solely
              for debugging, inspecting, and testing applications and APIs you
              own or are authorized to inspect.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              2. Pro Lifetime License
            </h2>
            <p>
              The Pro tier is sold as a $15 one-time lifetime license for an
              individual developer. It unlocks the Types &amp; Mock generator,
              Inject Mock Override interceptor, and Structural Baseline Diff
              features across your personal browsers. License keys may not be
              resold or publicly redistributed.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              3. Bring Your Own API Key (BYOK)
            </h2>
            <p>
              AI TypeScript, Zod, and chaos mock generation calls Google Gemini
              directly using your own Gemini API key. You are responsible for
              your Google API usage, quotas, and compliance with Google&apos;s
              terms.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              4. Disclaimer &amp; Liability
            </h2>
            <p>
              The software is provided &ldquo;as is&rdquo; without warranties of
              any kind. To the maximum extent permitted by law, we are not
              liable for indirect or consequential damages arising from mock
              overrides, schema output, or debugging workflows.
            </p>
          </section>
        </LegalPageShell>
      )}

      {route === '/refunds' && (
        <LegalPageShell
          title="Refund Policy"
          updatedAt="November 25, 2026"
          onBack={() => onNavigate('/')}
        >
          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              14-Day No-Questions-Asked Refund Policy
            </h2>
            <p>
              We offer a full <strong>14-day refund</strong> on all API &amp;
              JSON Workbench Pro ($15 One-Time Lifetime License) purchases. If
              the extension does not fit your workflow for any reason within 14
              calendar days of purchase, contact us and we will issue a 100%
              refund to your original payment method.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#fafafa]">
              How to Request a Refund &amp; Support Contact
            </h2>
            <p>
              Email{' '}
              <a
                href="mailto:bharathsaravananofficial@gmail.com"
                className="text-[#fafafa] underline underline-offset-2"
              >
                bharathsaravananofficial@gmail.com
              </a>{' '}
              with your order receipt or license key. Refund requests are
              processed within 2 business days, after which the associated
              license key is deactivated.
            </p>
          </section>
        </LegalPageShell>
      )}

      {/* Footer */}
      <footer className="mt-auto border-t border-[#27272a] bg-[#09090b]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 py-5 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-6">
          <span>
            API &amp; JSON Workbench &mdash; Local-first Chrome Side Panel
            inspector
          </span>
          <nav
            aria-label="Legal and policy links"
            className="flex items-center gap-4"
          >
            <a
              href="/privacy"
              onClick={(e) => handleNavClick(e, '/privacy')}
              className={
                route === '/privacy'
                  ? 'text-[#fafafa]'
                  : 'text-zinc-400 hover:text-[#fafafa]'
              }
            >
              Privacy
            </a>
            <a
              href="/terms"
              onClick={(e) => handleNavClick(e, '/terms')}
              className={
                route === '/terms'
                  ? 'text-[#fafafa]'
                  : 'text-zinc-400 hover:text-[#fafafa]'
              }
            >
              Terms
            </a>
            <a
              href="/refunds"
              onClick={(e) => handleNavClick(e, '/refunds')}
              className={
                route === '/refunds'
                  ? 'text-[#fafafa]'
                  : 'text-zinc-400 hover:text-[#fafafa]'
              }
            >
              Refunds
            </a>
          </nav>
          <ChromeStoreCTA />
        </div>
      </footer>
    </div>
  );
}
