import React, { useEffect, useState } from 'react';
import { AppProvider, useAppContext } from './app/AppContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { ServiceWorkerUpdateToast } from './components/layout/PWAInstallButton';
import { OnboardingModal } from './features/onboarding/OnboardingModal';
import { DashboardView } from './features/dashboard/DashboardView';
import { HouseholdView } from './features/household/HouseholdView';
import { SmartRoutineView } from './features/routines/SmartRoutineView';
import { CommunitySyncView } from './features/community/CommunitySyncView';
import { IndoorShieldView } from './features/indoor/IndoorShieldView';
import { ImpactLedgerView } from './features/impact/ImpactLedgerView';
import { SyncMindView } from './features/assistant/SyncMindView';
import { AboutMethodologyView } from './features/about/AboutMethodologyView';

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
            // App shell cached safely for offline access to saved local plans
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
          <ActiveViewRenderer />
        </AppShell>
        <OnboardingModal />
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
