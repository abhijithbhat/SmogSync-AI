import React, { lazy, Suspense, useEffect, useState } from 'react';
import { AppProvider, useAppContext } from './app/AppContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { ServiceWorkerUpdateToast } from './components/layout/PWAInstallButton';
import { OnboardingModal } from './features/onboarding/OnboardingModal';
const DashboardView = lazy(() => import('./features/dashboard/DashboardView').then((module) => ({ default: module.DashboardView })));
const HouseholdView = lazy(() => import('./features/household/HouseholdView').then((module) => ({ default: module.HouseholdView })));
const SmartRoutineView = lazy(() => import('./features/routines/SmartRoutineView').then((module) => ({ default: module.SmartRoutineView })));
const CommunitySyncView = lazy(() => import('./features/community/CommunitySyncView').then((module) => ({ default: module.CommunitySyncView })));
const IndoorShieldView = lazy(() => import('./features/indoor/IndoorShieldView').then((module) => ({ default: module.IndoorShieldView })));
const ImpactLedgerView = lazy(() => import('./features/impact/ImpactLedgerView').then((module) => ({ default: module.ImpactLedgerView })));
const SyncMindView = lazy(() => import('./features/assistant/SyncMindView').then((module) => ({ default: module.SyncMindView })));
const AboutMethodologyView = lazy(() => import('./features/about/AboutMethodologyView').then((module) => ({ default: module.AboutMethodologyView })));

const ActiveViewRenderer: React.FC = () => {
  const { activeView } = useAppContext();

  switch (activeView) {
    case 'dashboard':
      return <DashboardView />;
    case 'household':
      return <HouseholdView />;
    case 'routine':
      return <SmartRoutineView />;
    case 'community':
      return <CommunitySyncView />;
    case 'indoor':
      return <IndoorShieldView />;
    case 'impact':
      return <ImpactLedgerView />;
    case 'assistant':
      return <SyncMindView />;
    case 'about':
      return <AboutMethodologyView />;
    default:
      return <DashboardView />;
  }
};

export default function App() {
  const [offlineReady, setOfflineReady] = useState(false);
  const [swNeedRefresh, setSwNeedRefresh] = useState(false);
  const [swUpdater, setSwUpdater] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let active = true;
    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        if (!active) return;
        const updateSW = registerSW({
          onNeedRefresh() {
            if (active) setSwNeedRefresh(true);
          },
          onOfflineReady() {
            if (active) setOfflineReady(true);
          },
        });
        setSwUpdater(() => () => updateSW(true));
      })
      .catch(() => {
        // Safe no-op in test or non-SW browser contexts
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell>
          <Suspense fallback={<p role="status">Loading workspace view…</p>}><ActiveViewRenderer /></Suspense>
        </AppShell>
        <OnboardingModal />
        <p className="sr-only" role="status">{offlineReady ? 'App shell ready for offline use.' : ''}</p>
        <ServiceWorkerUpdateToast
          needRefresh={swNeedRefresh}
          onUpdate={() => {
            if (swUpdater) void swUpdater();
          }}
          onDismiss={() => setSwNeedRefresh(false)}
        />
      </AppProvider>
    </ErrorBoundary>
  );
}
