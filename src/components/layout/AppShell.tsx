import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarClock,
  Home,
  Menu,
  MessageSquareText,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAppContext, type AppViewId } from '../../app/AppContext';
import { OfflineConnectivityBanner, PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: AppViewId;
  icon: React.ComponentType<{ className?: string }>;
  labelKey: keyof ReturnType<typeof useAppContext>['t']['nav'];
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', icon: Activity, labelKey: 'dashboard' },
  { id: 'household', icon: Home, labelKey: 'household' },
  { id: 'routine', icon: CalendarClock, labelKey: 'routine' },
  { id: 'community', icon: Users, labelKey: 'community' },
  { id: 'indoor', icon: ShieldCheck, labelKey: 'indoor' },
  { id: 'impact', icon: BarChart3, labelKey: 'impact' },
  { id: 'assistant', icon: MessageSquareText, labelKey: 'assistant' },
  { id: 'about', icon: BookOpen, labelKey: 'about' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeView,
    setActiveView,
    workspace,
    t,
    setLanguage,
    activeHousehold,
    setActiveHouseholdId,
    loadDemoScenario,
    corruptionNotice,
    dismissCorruptionNotice,
  } = useAppContext();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentHeadingMap: Record<AppViewId, string> = {
    dashboard: t.headings.dashboardTitle,
    household: t.headings.householdTitle,
    routine: t.headings.routineTitle,
    community: t.headings.communityTitle,
    indoor: t.headings.indoorTitle,
    impact: t.headings.impactTitle,
    assistant: t.headings.assistantTitle,
    about: t.headings.aboutTitle,
  };

  const handleSelectNav = (view: AppViewId) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#172B28] flex flex-col lg:flex-row">
      {/* Skip-to-content accessibility link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#103B36] focus:text-white focus:rounded-lg focus:text-sm focus:font-medium"
      >
        {t.skipToContent}
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary workspace navigation"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#103B36] text-slate-100 border-r border-[#0A2623]"
      >
        <div className="px-6 py-5 border-b border-white/10">
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            className="text-left focus-visible:outline-white rounded"
          >
            <span className="block text-lg font-semibold tracking-tight text-white">
              {t.brandName}
            </span>
            <span className="mt-1 block text-xs text-slate-300 leading-snug">
              {t.tagline}
            </span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Modules">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.nav[item.labelKey]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div>
            <label htmlFor="sidebar-household-select" className="block text-xs text-slate-300 mb-1">
              Active Household Profile
            </label>
            <select
              id="sidebar-household-select"
              value={activeHousehold.id}
              onChange={(e) => setActiveHouseholdId(e.target.value)}
              className="w-full rounded-lg bg-[#0A2623] border border-white/15 px-2.5 py-2 text-xs text-white focus:border-[#5EEAD4]"
            >
              {workspace.households.map((hh) => (
                <option key={hh.id} value={hh.id}>
                  {hh.anonymousLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-slate-300">Language</span>
            <div className="inline-flex rounded-lg bg-[#0A2623] p-0.5 border border-white/15">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                aria-pressed={workspace.language === 'en'}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                  workspace.language === 'en'
                    ? 'bg-[#0F766E] text-white font-medium'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                aria-pressed={workspace.language === 'hi'}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                  workspace.language === 'hi'
                    ? 'bg-[#0F766E] text-white font-medium'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                हिन्दी
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header (kept compact <= 64px so mobile sticky height stays well under 15%) */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 -ml-1 rounded-lg text-[#103B36] hover:bg-slate-100 min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-[#52625F] truncate">
                <span className="lg:hidden font-semibold text-[#103B36] mr-1.5">SmogSync AI ·</span>
                {activeHousehold.anonymousLabel} · {activeHousehold.city}
              </p>
              <h1 className="text-sm sm:text-base font-semibold text-[#103B36] truncate">
                {currentHeadingMap[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton label={t.actions.installApp} />
            <button
              type="button"
              onClick={() => loadDemoScenario()}
              className="px-2.5 sm:px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] transition-colors whitespace-nowrap shrink-0"
            >
              {t.actions.tryDemo}
            </button>
          </div>
        </header>

        <OfflineConnectivityBanner message={t.states.offlineBanner} />

        {corruptionNotice && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 px-4 lg:px-8 py-2.5 text-xs text-amber-950 flex items-center justify-between gap-4"
          >
            <span>{corruptionNotice}</span>
            <button
              type="button"
              onClick={dismissCorruptionNotice}
              className="font-medium underline whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {children}
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 lg:px-8 py-4 text-xs text-[#52625F] flex flex-wrap items-center justify-between gap-3">
          <span>
            SmogSync AI · Local-first planning workspace · Air quality data attribution: Open-Meteo
            &amp; CAMS
          </span>
          <button
            type="button"
            onClick={() => setActiveView('about')}
            className="text-[#0F766E] hover:underline font-medium"
          >
            Privacy, Scientific Limitations &amp; Responsible AI
          </button>
        </footer>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-[#103B36] text-white flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <span className="text-base font-semibold">{t.brandName}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-200 hover:text-white rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                      isActive ? 'bg-[#0F766E] text-white' : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.nav[item.labelKey]}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10 space-y-3">
              <label htmlFor="mobile-hh-select" className="block text-xs text-slate-300">
                Active Household
              </label>
              <select
                id="mobile-hh-select"
                value={activeHousehold.id}
                onChange={(e) => setActiveHouseholdId(e.target.value)}
                className="w-full rounded-lg bg-[#0A2623] border border-white/15 px-3 py-2 text-xs text-white"
              >
                {workspace.households.map((hh) => (
                  <option key={hh.id} value={hh.id}>
                    {hh.anonymousLabel}
                  </option>
                ))}
              </select>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-300">Language</span>
                <div className="inline-flex rounded-lg bg-[#0A2623] p-0.5 border border-white/15">
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    aria-pressed={workspace.language === 'en'}
                    className={`px-3 py-1.5 text-xs rounded-md ${
                      workspace.language === 'en' ? 'bg-[#0F766E] text-white' : 'text-slate-300'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('hi')}
                    aria-pressed={workspace.language === 'hi'}
                    className={`px-3 py-1.5 text-xs rounded-md ${
                      workspace.language === 'hi' ? 'bg-[#0F766E] text-white' : 'text-slate-300'
                    }`}
                  >
                    हिन्दी
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
