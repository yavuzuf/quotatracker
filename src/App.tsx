/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DashboardWorkspace } from './components/DashboardWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingView } from './components/LandingView';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { QuotaProvider, useQuotaContext } from './context/QuotaContext';

function AppShell() {
  const { authReady, user, authError, signInWithGoogle } = useQuotaContext();
  const { t } = useLanguage();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 text-sm text-slate-600">
          {t.common.loadingWorkspace}
        </div>
      </div>
    );
  }

  if (!user) {
    return <LandingView onSignIn={signInWithGoogle} authError={authError} />;
  }

  return <DashboardWorkspace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <QuotaProvider>
          <AppShell />
        </QuotaProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
