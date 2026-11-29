import { useEffect, useRef, useState } from 'react';
import { Compass, RefreshCw, Search } from 'lucide-react';
import type { GeoLocation } from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';
import { searchCitiesApi } from '../../services/api/client';

function forecastRetrievalLabel(value: string, timeZone: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString(undefined, { timeZone, timeZoneName: 'short' }) : 'Not available';
}

type CitySearch =
  | { query: string; status: 'loading' }
  | { query: string; status: 'matched'; locations: GeoLocation[] }
  | { query: string; status: 'error'; message: string };

export function AirPulseLocationPanel() {
  const { airQuality, environment, forecastRequest, cancelForecastRequest,
    selectLiveLocation, useSyntheticForecast, t } = useAppContext();
  const [cityQuery, setCityQuery] = useState('');
  const [search, setSearch] = useState<CitySearch | null>(null);
  const cityInputRef = useRef<HTMLInputElement>(null);
  const query = cityQuery.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearch({ query, status: 'loading' });
      try {
        const { locations } = await searchCitiesApi(query, controller.signal);
        if (!controller.signal.aborted) setSearch(locations.length
          ? { query, status: 'matched', locations }
          : { query, status: 'error', message: `No cities matched “${query}”. Try New Delhi, Mumbai, Bengaluru, or Pune.` });
      } catch (error) {
        if (!controller.signal.aborted) setSearch({
          query, status: 'error', message: error instanceof Error ? error.message : 'City search failed.',
        });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const currentSearch = search?.query === query ? search : null;
  const searchingCities = currentSearch?.status === 'loading';
  const searchError = currentSearch?.status === 'error' ? currentSearch.message : null;
  const cityResults = currentSearch?.status === 'matched' ? currentSearch.locations : [];

  const loadingForecast = forecastRequest.status === 'loading';
  const locatingDevice = forecastRequest.status === 'locating';
  const locationFailed = forecastRequest.status === 'location-error';
  const dataStateLabel = loadingForecast ? 'Loading forecast' : t.states[airQuality.dataState];
  const statusMessage = locatingDevice || loadingForecast || (forecastRequest.status === 'updated' && !environment.stale)
    ? forecastRequest.message : '';
  const errorMessage = locationFailed || forecastRequest.status === 'forecast-error' ? forecastRequest.message : '';
  const displayedForecast = { live: 'forecast', cached: 'cached forecast', demo: 'demo', unavailable: '' }[airQuality.dataState];
  const refreshLabel = locationFailed && airQuality.dataState === 'demo'
    ? `Load live forecast for ${airQuality.location.name}` : t.actions.fetchLive;

  return (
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
          {(!loadingForecast || airQuality.dataState !== 'unavailable') && (
            <p className="mt-1.5 text-sm text-[#52625F] leading-relaxed">{airQuality.notice}</p>
          )}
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
              ref={cityInputRef}
              type="search"
              value={cityQuery}
              onChange={(event) => {
                if (locatingDevice || locationFailed) cancelForecastRequest();
                setCityQuery(event.target.value);
              }}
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
                      setCityQuery('');
                      setSearch(null);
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
              disabled={loadingForecast || airQuality.location.id === 'unselected'}
              onClick={() => void selectLiveLocation(airQuality.location)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#103B36] text-white rounded-lg hover:bg-[#0A2623] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingForecast ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {loadingForecast ? 'Loading Live...' : refreshLabel}
            </button>
            <button
              type="button"
              disabled={locatingDevice}
              onClick={() => void selectLiveLocation('device')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              Use My Location
            </button>
            {airQuality.dataState !== 'demo' && (
              <button
                type="button"
                onClick={useSyntheticForecast}
                className="px-3 py-1.5 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
              >
                Use Demo Fixture
              </button>
            )}
          </div>
          <p className="text-xs text-[#52625F]">Use approximate browser coordinates or search for a city. Forecast times follow the selected location.</p>
          <p className="text-xs text-[#52625F]" role="status">{statusMessage}</p>
          {errorMessage && (
            <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2" role="alert">
              {errorMessage}
              {locationFailed && displayedForecast && ` Still showing the ${displayedForecast} for ${airQuality.location.name}.`}
            </p>
          )}
          {(locatingDevice || locationFailed) && (
            <button
              type="button"
              className="text-xs font-medium text-[#0F766E] underline"
              onClick={() => {
                cancelForecastRequest();
                cityInputRef.current?.focus();
              }}
            >
              Search by city
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
