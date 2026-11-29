import React from 'react';

export const AboutMethodologyView: React.FC = () => {
  return (
    <div className="space-y-8 max-w-4xl">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <p className="text-xs font-medium text-[#0F766E]">
          PromptWars Virtual Challenge 06 · Urban Air Quality Assistant
        </p>
        <h2 className="text-2xl font-semibold text-[#103B36]">
          SmogSync AI — Collective Clean-Air Orchestration Engine
        </h2>
        <p className="text-sm text-[#52625F] leading-relaxed">
          Conventional air quality applications monitor pollution and advise individuals on how to
          avoid it. SmogSync AI addresses two connected challenges simultaneously: lowering
          household exposure to severe winter smog and eliminating avoidable routine vehicle
          emissions through constraint-aware, fairness-checked community coordination.
        </p>
        <p className="text-xs text-[#52625F]">
          <strong className="text-[#103B36]">Provisional Persona (pending organizer vertical confirmation):</strong>{' '}
          An adult household coordinator in an urban residential community in India (with secondary
          relevance to families, apartment associations, and Resident Welfare Associations).
        </p>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#103B36]">
          Architecture &amp; Separation of Deterministic Math from GenAI
        </h3>
        <p className="text-sm text-[#52625F] leading-relaxed">
          SmogSync follows a modular monolith architecture where every mathematical calculation and
          hard-constraint check executes deterministically in pure TypeScript modules without
          relying on generative AI:
        </p>
        <ul className="list-disc list-inside space-y-1.5 text-sm text-[#52625F]">
          <li>
            <strong className="text-[#172B28]">Deterministic Engines:</strong> Exposure proxy
            integration (E = Σ PM2.5_h × overlap_h in µg·h/m³), RoutineShift schedule search,
            CommunitySync bounded greedy matching, FairAir mandatory hard-constraint validation,
            IndoorShield catalogue eligibility, and ImpactLedger counterfactual accounting.
          </li>
          <li>
            <strong className="text-[#172B28]">SyncMind GenAI Layer (@google/genai):</strong>{' '}
            Restricted strictly to natural-language constraint extraction (always reviewed and
            confirmed by the user before applying) and plain-language explanation of validated
            engine decisions. Falls back transparently to rule-based logic when API keys or quotas
            are unavailable.
          </li>
        </ul>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#103B36]">
          Environmental Data Sources &amp; Scientific Limitations
        </h3>
        <ul className="list-disc list-inside space-y-2 text-sm text-[#52625F]">
          <li>
            <strong className="text-[#172B28]">Data Sources:</strong> Live city search uses the
            Open-Meteo Geocoding API. Live air quality forecasts use the Open-Meteo Air Quality API
            backed by Copernicus Atmosphere Monitoring Service (CAMS) modelled forecasts.
          </li>
          <li>
            <strong className="text-[#172B28]">US AQI vs Indian CPCB AQI:</strong> All AQI values
            from Open-Meteo&apos;s <code className="font-mono text-xs">us_aqi</code> field are
            strictly labelled as <strong>US AQI</strong> and never relabelled as Indian CPCB AQI.
            RoutineShift optimises directly on modelled PM2.5 (µg/m³).
          </li>
          <li>
            <strong className="text-[#172B28]">Modelled vs Direct Sensors:</strong> Regional
            atmospheric forecasts cannot capture hyper-local street dust, localized open burning, or
            indoor air concentrations. Indoor PM2.5 is never inferred from outdoor PM2.5 alone.
          </li>
          <li>
            <strong className="text-[#172B28]">Not Clinically Validated:</strong> Guidance is
            educational and informational, not medical diagnosis or clinical advice. Relatively
            lower-pollution windows are never labelled as guaranteed safe.
          </li>
          <li>
            <strong className="text-[#172B28]">Tailpipe CO2 vs Local Smog:</strong> Illustrative
            tailpipe CO2 estimates are strictly distinguished from PM2.5/PM10 and are never
            converted into predicted neighbourhood AQI improvements.
          </li>
        </ul>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="text-base font-semibold text-[#103B36]">Privacy &amp; Data Policy</h3>
          <ul className="list-disc list-inside space-y-1.5 text-xs text-[#52625F] leading-relaxed">
            <li>No mandatory user accounts, no cloud database, and no hidden analytics or ads.</li>
            <li>Household profiles use anonymous identifiers (e.g., HH-A101) — never collect names, street addresses, phone numbers, medical records, or children&apos;s schedules.</li>
            <li>All plans persist locally in versioned browser <code className="font-mono">localStorage</code> and can be exported or erased with one click.</li>
            <li>External calls send only city search strings/approximate coordinates to Open-Meteo and anonymized constraint summaries to SyncMind when explicitly triggered.</li>
          </ul>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="text-base font-semibold text-[#103B36]">
            Responsible AI &amp; Accessibility (WCAG 2.2 AA Target)
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-xs text-[#52625F] leading-relaxed">
            <li>Untrusted user notes are isolated as data and validated with strict Zod schemas.</li>
            <li>AI responses cannot override FairAir violations, alter numeric totals, or cite unapproved indoor source URLs.</li>
            <li>Semantic HTML landmarks, skip-to-content navigation, visible keyboard focus, non-color-only status messaging, reduced-motion support, and accessible tabular equivalents for all charts.</li>
            <li>Automated axe-core checks supplement (and do not replace) manual keyboard and screen-reader testing.</li>
          </ul>
        </div>
      </section>
    </div>
  );
};
