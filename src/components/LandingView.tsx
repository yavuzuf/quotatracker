import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { formatAmount } from '../lib/period';
import { LanguageSwitch } from './LanguageSwitch';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

export function LandingView({ onSignIn, authError }: LandingViewProps) {
  const { lang, t } = useLanguage();
  const [signingIn, setSigningIn] = useState(false);
  const [demoFillAmount, setDemoFillAmount] = useState(42);
  const demoLimit = 150;
  const baseUsed = 68.5;
  const previewRemaining = Math.max(0, demoLimit - baseUsed - demoFillAmount);
  const previewPct = Math.min(100, ((baseUsed + demoFillAmount) / demoLimit) * 100);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            {t.common.brand}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#how-it-works"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.landing.navWorkflow}
            </a>
            <a
              href="#auto-reset"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.landing.navAutoReset}
            </a>
            <a
              href="#reports"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {t.landing.navReports}
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {signingIn ? t.landing.signingIn : t.landing.signIn}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-6xl mx-auto px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm font-medium text-slate-500">
                  {t.landing.kicker}
                </p>
                <LanguageSwitch />
              </div>
              <h1
                className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] font-display"
                style={{ textWrap: 'balance' }}
              >
                {t.landing.heroTitle}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                {t.landing.heroDesc}
              </p>
            </div>

            <div className="space-y-4">
              {authError && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                  {authError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {signingIn ? t.landing.connecting : t.landing.ctaOpen}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="text-xs text-slate-500">
                  {t.landing.ctaSubtext}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Ledger Preview (Single-elevation surface, 1px hairline border) */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {t.landing.previewHeader}
                  </p>
                  <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                    {t.landing.previewQuotaName}
                  </h2>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <span className="text-2xl font-semibold text-slate-900">
                    {formatAmount(previewRemaining, lang)} lt
                  </span>
                  <p className="text-xs text-slate-500">{t.landing.previewRemainingOf}</p>
                </div>
              </div>

              {/* Clean interactive subtraction slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">
                    {t.landing.previewSliderLabel}
                  </span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    -{demoFillAmount} lt
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={75}
                  step={1}
                  value={demoFillAmount}
                  onChange={(e) => setDemoFillAmount(Number(e.target.value))}
                  aria-label={t.landing.previewSliderLabel}
                  className="w-full accent-slate-900 cursor-pointer"
                />
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      previewPct >= 95
                        ? 'bg-red-600'
                        : previewPct >= 80
                          ? 'bg-amber-600'
                          : 'bg-emerald-600'
                    }`}
                    style={{ width: `${previewPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                  <span>
                    {t.landing.previewUsedLabel}: {formatAmount(baseUsed + demoFillAmount, lang)} lt
                  </span>
                  <span>
                    {previewPct.toFixed(1)}% {t.landing.previewOfLimit}
                  </span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t.landing.previewSampleReport}</span>
                <span>{t.landing.previewSampleMonth}</span>
              </div>
              <div className="grid grid-cols-3 gap-4 pt-1 font-mono tabular-nums">
                <div>
                  <p className="text-xs text-slate-500 font-sans">{t.landing.previewTotalUsed}</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {formatAmount(134.5, lang)} lt
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-sans">{t.landing.previewRemaining}</p>
                  <p className="text-sm font-semibold text-emerald-700">
                    {formatAmount(15.5, lang)} lt
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-sans">{t.landing.previewEntriesCount}</p>
                  <p className="text-sm font-semibold text-slate-900">3</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Mechanism-to-Outcome Strip */}
        <section id="how-it-works" className="border-t border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-14 grid md:grid-cols-3 gap-10">
            <div className="space-y-2">
              <p className="text-xs font-mono text-slate-500">01.</p>
              <h3 className="text-base font-semibold text-slate-900">
                {t.landing.step1Title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t.landing.step1Desc}
              </p>
            </div>

            <div id="auto-reset" className="space-y-2">
              <p className="text-xs font-mono text-slate-500">02.</p>
              <h3 className="text-base font-semibold text-slate-900">
                {t.landing.step2Title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t.landing.step2Desc}
              </p>
            </div>

            <div id="reports" className="space-y-2">
              <p className="text-xs font-mono text-slate-500">03.</p>
              <h3 className="text-base font-semibold text-slate-900">
                {t.landing.step3Title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {t.landing.step3Desc}
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>{t.landing.footerLeft}</span>
          <span className="inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            {t.landing.footerRight}
          </span>
        </div>
      </footer>
    </div>
  );
}
