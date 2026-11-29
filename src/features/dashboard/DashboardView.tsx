import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Compass, MapPin, RefreshCw, Search } from 'lucide-react';
import type { GeoLocation } from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';
import { DEMO_SCENARIOS } from '../../data/fixtures/shantiDemo';
import { classifyUsAqi, formatMinuteOfDay } from '../../domain/exposure/exposureProxy';
import { searchCitiesApi } from '../../services/api/client';
import { Pm25ForecastChart } from '../../components/charts/Pm25ForecastChart';

function forecastRetrievalLabel(value: string, timeZone: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString(undefined, { timeZone, timeZoneName: 'short' }) : 'Not available';
}

const geolocationFailures: Record<number, string> = {
  1: 'Location permission was denied. Allow location in your browser settings and retry, or search for a city.',
  2: 'Your device could not determine your location. Check your device’s location services or search for a city.',
  3: 'Getting your location timed out. Try again or search for a city.',
};

export const DashboardView: React.FC = () => {
  const {
    workspace,
    t,
    activeHousehold,
    airQuality,
    airQualityLoading,
    airQualityUpdate,
    environment,
    airQualityError,
    lowerPollutionWindows,
    activeRoutineTraces,
    effectivePlan,
    communityProposals,
    indoorRecommendations,
    impactLedger,
    loadDemoScenario,
    selectLiveLocation,
    useSyntheticForecast,
    setActiveView,
  } = useAppContext();

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeoLocation[]>([]);
  const [searchingCities, setSearchingCities] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [geoConsentStatus, setGeoConsentStatus] = useState<string | null>(null);
  const [geoPending, setGeoPending] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const geoRequestRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => { geoRequestRef.current++; }, []);

  const clearGeolocation = () => {
    geoRequestRef.current++;
    setGeoPending(false);
    setGeoConsentStatus(null);
    setGeoError(null);
  };

  // Debounced city search with stale-request cancellation
  useEffect(() => {
    searchAbortRef.current?.abort();
    const trimmed = cityQuery.trim();
    if (trimmed.length < 2) {
      setCityResults([]);
      setSearchError(null);
      setSearchingCities(false);
      return;
    }

    const timer = setTimeout(async () => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearchingCities(true);
      setSearchError(null);
      try {
        const res = await searchCitiesApi(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        setCityResults(res.locations);
        if (res.locations.length === 0) {
          setSearchError(`No cities matched "${trimmed}". Try New Delhi, Mumbai, Bengaluru, or Pune.`);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setSearchError(err instanceof Error ? err.message : 'City search failed.');
      } finally {
        if (!controller.signal.aborted) setSearchingCities(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      searchAbortRef.current?.abort();
    };
  }, [cityQuery]);

  const handleRequestBrowserLocation = () => {
    clearGeolocation();
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser location is unavailable here. Search for a city instead.');
      return;
    }
    const request = geoRequestRef.current;
    setGeoPending(true);
    setGeoConsentStatus('Requesting one-time approximate coordinates from your browser...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (request !== geoRequestRef.current) return;
        setGeoPending(false);
        setGeoConsentStatus('Approximate location found.');
        void selectLiveLocation({
          id: `geo-${pos.coords.latitude.toFixed(2)}-${pos.coords.longitude.toFixed(2)}`,
          name: `My Approximate Location (${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°)`,
          country: 'Local Browser Coordinates',
          latitude: Math.round(pos.coords.latitude * 100) / 100,
          longitude: Math.round(pos.coords.longitude * 100) / 100,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        });
      },
      (error) => {
        if (request !== geoRequestRef.current) return;
        setGeoPending(false);
        setGeoConsentStatus(null);
        setGeoError(geolocationFailures[error.code] ?? 'Could not get your location. Search for a city instead.');
      },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 600_000 },
    );
  };

  const currentReading = environment.current;
  const usAqiMeta = classifyUsAqi(currentReading?.usAqi ?? null);

  const currentRevisions = new Set(effectivePlan.potential.activities.map(({ revision }) => revision));
  const rescheduledCount = activeRoutineTraces.filter((trace) =>
    trace.status === 'rescheduled' && trace.revision && currentRevisions.has(trace.revision)).length;
  const eligibleProposals = communityProposals.filter((p) => p.scope === 'community' && p.status === 'accepted_eligible' && p.localConfirmation !== 'declined');
  const rejectedProposals = communityProposals.filter((p) => p.status !== 'accepted_eligible');

  const dataStateLabel = airQualityLoading ? 'Loading forecast' : t.states[airQuality.dataState];

  return (
    <div className="space-y-8">
      {/* AirPulse Location & Data Freshness Header */}
      <section aria-label="AirPulse environmental controls" className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52625F]">
              <span className="font-semibold text-[#103B36]">{dataStateLabel}</span>
              <span aria-hidden="true">·</span>
              <span>Source: {airQuality.source}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Retrieved: {forecastRetrievalLabel(airQuality.retrievedAt, airQuality.location.timezone)}
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-semibold text-[#103B36]">
              {airQuality.location.name}
              {airQuality.location.admin1 ? `, ${airQuality.location.admin1}` : ''}
            </h2>
            <p className="mt-1.5 text-sm text-[#52625F] leading-relaxed">{airQuality.notice}</p>
          </div>

          {/* City search & live fetch controls */}
          <div className="w-full lg:w-96 space-y-2.5">
            <label htmlFor="airpulse-city-search" className="block text-xs font-medium text-[#103B36]">
              Search Indian City (Open-Meteo Geocoding)
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#52625F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="airpulse-city-search"
                type="search"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="e.g. New Delhi, Mumbai, Gurugram, Lucknow"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#172B28] placeholder:text-slate-400"
              />
            </div>

            {searchingCities && (
              <p className="text-xs text-[#52625F]" role="status">
                Searching Open-Meteo geocoding directory...
              </p>
            )}
            {searchError && (
              <p className="text-xs text-amber-800" role="alert">
                {searchError}
              </p>
            )}
            {cityResults.length > 0 && (
              <ul
                aria-label="Matching cities"
                className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white max-h-48 overflow-y-auto"
              >
                {cityResults.map((loc) => (
                  <li key={loc.id}>
                    <button
                      type="button"
                      onClick={() => {
                        clearGeolocation();
                        setCityQuery('');
                        setCityResults([]);
                        void selectLiveLocation(loc);
                      }}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-[#172B28]">
                        {loc.name}
                        {loc.admin1 ? `, ${loc.admin1}` : ''}, {loc.country}
                      </span>
                      <span className="font-mono text-[#52625F] shrink-0">
                        {loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={airQualityLoading || airQuality.location.id === 'unselected'}
                onClick={() => {
                  clearGeolocation();
                  void selectLiveLocation(airQuality.location);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#103B36] text-white rounded-lg hover:bg-[#0A2623] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${airQualityLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {airQualityLoading ? 'Loading Live...' : t.actions.fetchLive}
              </button>
              <button
                type="button"
                disabled={geoPending}
                onClick={handleRequestBrowserLocation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                Use My Location
              </button>
              {airQuality.dataState !== 'demo' && (
                <button
                  type="button"
                  onClick={() => {
                    clearGeolocation();
                    useSyntheticForecast();
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
                >
                  Use Demo Fixture
                </button>
              )}
            </div>
            <p className="text-xs text-[#52625F]">Use approximate browser coordinates or search for a city. Forecast times follow the selected location.</p>
            <p className="text-xs text-[#52625F]" role="status">
              {airQualityLoading ? `${geoConsentStatus ? `${geoConsentStatus} ` : ''}Loading AirPulse forecast…`
                : geoPending ? geoConsentStatus
                : !environment.stale && airQualityUpdate === 'live' ? 'AirPulse live forecast updated.'
                : !environment.stale && airQualityUpdate === 'cached' ? 'AirPulse loaded a recent cached forecast.' : null}
            </p>
            {geoError && (
              <p className="text-xs text-red-800" role="alert">{geoError}</p>
            )}
            {(airQualityError || airQualityUpdate === 'stale') && (
              <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2" role="alert">
                {airQualityError
                  ? `${geoConsentStatus ? 'Approximate location found, but the forecast could not load. ' : ''}${airQualityError}`
                  : 'Open-Meteo did not provide a fresh forecast. Showing stale cached data. Try again shortly.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip (Tabular Numerals, Single Elevation) */}
      <section aria-label="Key environmental and plan indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">Modelled Outdoor PM2.5</p>
          <p className="mt-2 text-3xl font-semibold text-[#103B36] font-mono tabular-nums">
            {currentReading?.pm25 !== null && currentReading?.pm25 !== undefined
              ? `${currentReading.pm25}`
              : '—'}
            <span className="text-sm font-normal text-[#52625F] ml-1.5">µg/m³</span>
          </p>
          <p className="mt-2 text-xs text-[#52625F] tabular-nums">
            PM10: {currentReading?.pm10 ?? '—'} µg/m³ · Hour{' '}
            {currentReading ? `${String(currentReading.hourOfDay).padStart(2, '0')}:00` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">US AQI (EPA Scale — Not CPCB)</p>
          <p className="mt-2 text-3xl font-semibold text-[#103B36] font-mono tabular-nums">
            {currentReading?.usAqi ?? '—'}
          </p>
          <p
            className={`mt-2 text-xs font-medium ${
              usAqiMeta.severity === 'hazardous' || usAqiMeta.severity === 'very_unhealthy'
                ? 'text-red-800'
                : usAqiMeta.severity === 'unhealthy' || usAqiMeta.severity === 'sensitive'
                  ? 'text-amber-800'
                  : 'text-[#0F766E]'
            }`}
          >
            {usAqiMeta.label}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">Potential Vehicle Distance Avoided</p>
          <p className="mt-2 text-3xl font-semibold text-[#0F766E] font-mono tabular-nums">
            {impactLedger.potential.distanceDifferenceKm}
            <span className="text-sm font-normal text-[#52625F] ml-1.5">km</span>
          </p>
          <p className="mt-2 text-xs text-[#52625F] tabular-nums">
            Confirmed locally: {impactLedger.confirmed.distanceDifferenceKm} km ·{' '}
            {impactLedger.potential.tripsAvoided} trip(s) eligible
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">Potential Outdoor Exposure Delta</p>
          <p className="mt-2 text-3xl font-semibold text-[#103B36] font-mono tabular-nums">
            {impactLedger.potential.exposureDifferenceUgH !== null
              ? `${impactLedger.potential.exposureDifferenceUgH > 0 ? '+' : ''}${impactLedger.potential.exposureDifferenceUgH}`
              : 'N/A'}
            <span className="text-sm font-normal text-[#52625F] ml-1.5">µg·h/m³</span>
          </p>
          <p className="mt-2 text-xs text-[#52625F] tabular-nums">
            {impactLedger.potential.exposurePercentChange !== null
              ? `${impactLedger.potential.exposurePercentChange}% vs baseline`
              : 'Insufficient forecast coverage'}
          </p>
        </div>
      </section>

      {/* Main 24-Hour PM2.5 Forecast + Lower-Pollution Windows */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <Pm25ForecastChart
            hourly={environment.planning}
            lowerWindows={lowerPollutionWindows}
            locationName={airQuality.location.name}
          />
          <p className="mt-3 text-xs text-[#52625F] border-t border-slate-100 pt-3">
            {airQuality.attribution}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h3 className="text-base font-semibold text-[#103B36]">
              Relatively Lower-Pollution Windows
            </h3>
            <p className="mt-1 text-xs text-[#52625F]">
              Lowest modelled 2-hour PM2.5 windows today. Relative minima reduce exposure proxy but
              are not guaranteed safe air during severe winter smog.
            </p>

            {lowerPollutionWindows.length > 0 ? (
              <ol className="mt-4 divide-y divide-slate-100 border-t border-b border-slate-100">
                {lowerPollutionWindows.map((win, idx) => (
                  <li key={win.label} className="py-3 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <span className="font-mono font-semibold text-[#103B36] tabular-nums">
                        {idx + 1}. {win.label}
                      </span>
                      <p className="text-xs text-[#52625F]">
                        Range {win.minPm25}–{win.maxPm25} µg/m³
                      </p>
                    </div>
                    <span className="font-mono text-sm font-medium text-[#0F766E] tabular-nums">
                      {win.meanPm25} µg/m³ avg
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-xs text-amber-800">
                Insufficient contiguous forecast data to identify lower-pollution windows.
              </p>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <p className="text-xs font-semibold text-[#103B36]">
              Scenario Comparison Presets
            </p>
            <div className="space-y-1.5">
              {DEMO_SCENARIOS.map((preset) => {
                const isActive = workspace.activeScenarioId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      clearGeolocation();
                      loadDemoScenario(preset.id);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                      isActive
                        ? 'border-[#0F766E] bg-[#0F766E]/5 text-[#103B36] font-medium'
                        : 'border-slate-200 bg-white text-[#52625F] hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-[#103B36] font-medium">{preset.name}</span>
                    <span className="block mt-0.5 text-[11px] text-[#52625F]">
                      {preset.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Actionable Workflow Summaries */}
      <section aria-label="Module workflow summaries" className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52625F]">RoutineShift · {activeHousehold.anonymousLabel}</p>
            <h3 className="mt-1 text-base font-semibold text-[#103B36]">
              {rescheduledCount} Feasible Routine Shift(s)
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-[#52625F]">
              {activeRoutineTraces.slice(0, 3).map((tr) => (
                <li key={tr.activityId} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[#172B28]">{tr.title}</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {tr.status === 'rescheduled'
                      ? `${formatMinuteOfDay(tr.baselineStartMinute)} → ${formatMinuteOfDay(tr.proposedStartMinute)}`
                      : tr.status === 'kept_fixed'
                        ? 'Fixed'
                        : 'Kept'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('routine')}
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Inspect Smart Routine
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52625F]">CommunitySync &amp; FairAir</p>
            <h3 className="mt-1 text-base font-semibold text-[#103B36]">
              {eligibleProposals.length} Eligible · {rejectedProposals.length} Rejected by FairAir
            </h3>
            <p className="mt-2 text-xs text-[#52625F] leading-relaxed">
              Evaluated {workspace.households.length} anonymous households. Every consolidation must
              satisfy voluntary consent, carrying capacity, additional time, and exposure limits.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('community')}
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Review Proposals &amp; Fairness Guard
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52625F]">IndoorShield · {activeHousehold.budgetCategory.replace('_', ' ')}</p>
            <h3 className="mt-1 text-base font-semibold text-[#103B36]">
              {indoorRecommendations.filter((r) => r.usesExistingResources).length} Zero-Cost / Existing-Resource Actions
            </h3>
            <p className="mt-2 text-xs text-[#52625F] leading-relaxed">
              Top priority: {indoorRecommendations[0]?.title ?? 'Review indoor air controls.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('indoor')}
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Open IndoorShield Guidance
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Household Profile Completion & Quick Navigation */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <MapPin className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
          <div className="text-xs text-[#52625F]">
            <span className="font-semibold text-[#103B36]">
              Workspace Status: {workspace.households.length} anonymous household profiles
            </span>
            {' · '}
            <span>
              {activeHousehold.activities.length} routines configured for {activeHousehold.anonymousLabel}
            </span>
            {' · '}
            <span>{workspace.savedPlans.length} saved plan snapshot(s)</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveView('household')}
            className="text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Edit Household Constraints
          </button>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => setActiveView('impact')}
            className="text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Open ImpactLedger &amp; Export
          </button>
        </div>
      </section>
    </div>
  );
};
