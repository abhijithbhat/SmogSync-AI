import React from 'react';
import { useAppContext } from '../../app/AppContext';

export const OnboardingModal: React.FC = () => {
  const { workspace, completeOnboarding, setActiveView } = useAppContext();

  if (workspace.onboardingCompleted) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <p className="text-xs font-medium text-[#0F766E]">
          Local-First Urban Air Quality Assistant · No Account Required
        </p>
        <h2 id="onboarding-title" className="mt-2 text-2xl font-semibold text-[#103B36]">
          Welcome to SmogSync AI
        </h2>
        <p className="mt-3 text-sm text-[#52625F] leading-relaxed">
          SmogSync helps families and residential communities reduce outdoor smog exposure and
          avoidable routine vehicle emissions using deterministic constraint optimisation and
          mandatory FairAir fairness checks.
        </p>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-b border-slate-200 py-4 text-xs">
          <div>
            <p className="font-semibold text-[#103B36]">1. Privacy-First Local Storage</p>
            <p className="mt-1 text-[#52625F]">
              No names, home addresses, or medical records needed. Profiles stay in your browser.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#103B36]">2. Deterministic Math + FairAir</p>
            <p className="mt-1 text-[#52625F]">
              Exposure proxies, trip savings, and hard fairness limits are computed deterministically
              — AI never overrides constraints.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#103B36]">3. Honest Data Provenance</p>
            <p className="mt-1 text-[#52625F]">
              Live Open-Meteo/CAMS forecasts, cached data, and synthetic demo fixtures are always
              explicitly labelled.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => completeOnboarding(true)}
            className="px-4 py-2.5 text-sm font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] transition-colors"
          >
            Start with Delhi Winter Smog Demo
          </button>
          <button
            type="button"
            onClick={() => {
              completeOnboarding(false);
              setActiveView('household');
            }}
            className="px-4 py-2.5 text-sm font-medium bg-white border border-slate-300 text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors"
          >
            Configure My Household First
          </button>
        </div>
      </div>
    </div>
  );
};
