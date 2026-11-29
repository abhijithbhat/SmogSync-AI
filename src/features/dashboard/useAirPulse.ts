import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AirQualitySnapshot, GeoLocation, WorkspaceStateV1 } from '../../../shared/schemas/domain';
import { coordinateKey } from '../../../shared/forecastTime';
import { getDemoScenarioById } from '../../data/fixtures/shantiDemo';
import { getEnvironmentalContext, unavailableForecast } from '../../domain/exposure/environment';
import { fetchAirQualityApi } from '../../services/api/client';
import { createLatestRequestGate } from '../../services/api/latestRequest';
import { getApproximateBrowserLocation } from '../../services/browserLocation';
import { loadCachedAirQualitySnapshot, saveCachedAirQualitySnapshot } from '../../storage/workspaceStorage';

export type ForecastRequest =
  | { status: 'idle' }
  | { status: 'locating' | 'loading' | 'updated' | 'location-error' | 'forecast-error'; message: string };

export function forecastForWorkspace(workspace: WorkspaceStateV1): AirQualitySnapshot {
  const selection = workspace.forecastSelection;
  if (selection?.kind === 'live') return loadCachedAirQualitySnapshot(selection.location) ?? unavailableForecast(selection.location);
  if (selection?.kind === 'personal') return unavailableForecast({
    id: 'unselected', name: 'Select your location', country: 'India', latitude: 0, longitude: 0, timezone: 'Asia/Kolkata',
  });
  return getDemoScenarioById(selection?.scenarioId ?? workspace.activeScenarioId).forecast;
}

export function useAirPulse(
  initialWorkspace: WorkspaceStateV1,
  dashboardActive: boolean,
  saveLocation: (location: GeoLocation) => boolean,
) {
  const [snapshot, setAirQuality] = useState(() => forecastForWorkspace(initialWorkspace));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const environmentClock = snapshot.dataState === 'demo' ? 0 : now;
  const environment = useMemo(() => getEnvironmentalContext(snapshot, environmentClock), [snapshot, environmentClock]);
  const airQuality = useMemo(() => environment.stale ? {
    ...snapshot, dataState: 'cached' as const, isStale: true,
    notice: 'Stored forecast expired. Refresh this location before using it to plan.',
  } : snapshot, [environment.stale, snapshot]);
  const [forecastRequest, setForecastRequest] = useState<ForecastRequest>({ status: 'idle' });
  const forecastGate = useMemo(createLatestRequestGate, []);

  useEffect(() => () => forecastGate.cancel(), [forecastGate]);

  const cancelForecastRequest = useCallback(() => {
    forecastGate.cancel();
    setForecastRequest({ status: 'idle' });
  }, [forecastGate]);

  useEffect(() => {
    if (!dashboardActive && (forecastRequest.status === 'locating' || forecastRequest.status === 'location-error')) {
      cancelForecastRequest();
    }
  }, [dashboardActive, forecastRequest.status, cancelForecastRequest]);

  const switchForecast = useCallback((next: AirQualitySnapshot) => {
    cancelForecastRequest();
    setAirQuality(next);
    setNow(Date.now());
  }, [cancelForecastRequest]);

  const selectLiveLocation = useCallback(async (selection: GeoLocation | 'device') => {
    const request = forecastGate.begin();
    const fromDevice = selection === 'device';
    let location: GeoLocation;
    if (fromDevice) {
      setForecastRequest({
        status: 'locating',
        message: 'Finding your approximate location. Allow access if your browser asks.',
      });
      try {
        location = await getApproximateBrowserLocation(request.signal);
      } catch (err) {
        if (forecastGate.isCurrent(request)) {
          const message = err instanceof Error ? err.message : 'Your browser could not get your location.';
          setForecastRequest({ status: 'location-error', message });
        }
        return;
      }
      if (!forecastGate.isCurrent(request)) return;
    } else {
      location = selection;
    }
    const resolveTimeZone = location.id.startsWith('geo-');
    const fallback = loadCachedAirQualitySnapshot(location);
    if (!saveLocation(location)) {
      setForecastRequest({ status: 'forecast-error', message: 'The selected location could not be saved. Select a city and try again.' });
      return;
    }
    setAirQuality(fallback ?? unavailableForecast(location));
    setForecastRequest({
      status: 'loading',
      message: fromDevice ? 'Approximate location found. Loading AirPulse forecast…' : 'Loading AirPulse forecast…',
    });
    try {
      const result = await fetchAirQualityApi(location, request.signal, resolveTimeZone);
      if (!forecastGate.isCurrent(request)) return;
      const expected = resolveTimeZone ? { ...location, timezone: result.location.timezone } : location;
      if (coordinateKey(result.location) !== coordinateKey(expected)) throw new Error('AirPulse returned a forecast for a different location. Retry or select a city.');
      const forecast = { ...result, location: expected };
      if (expected.timezone !== location.timezone && !saveLocation(expected)) {
        throw new Error('The selected time zone could not be saved. Select a city and try again.');
      }
      setAirQuality(forecast);
      setNow(Date.now());
      if (result.isStale) {
        setForecastRequest({
          status: 'forecast-error',
          message: 'Open-Meteo did not provide a fresh forecast. Showing stale cached data. Try again shortly.',
        });
      } else {
        const message = result.dataState === 'live' ? 'AirPulse live forecast updated.' : 'AirPulse loaded a recent cached forecast.';
        setForecastRequest({ status: 'updated', message });
      }
      saveCachedAirQualitySnapshot(forecast);
    } catch (err) {
      if (!forecastGate.isCurrent(request)) return;
      const message = err instanceof Error ? err.message : 'Unable to load the forecast.';
      setForecastRequest({
        status: 'forecast-error',
        message: fromDevice ? `Approximate location found, but the forecast could not load. ${message}` : message,
      });
      setAirQuality(fallback ?? unavailableForecast(location));
    }
  }, [forecastGate, saveLocation]);

  const canConfirmForecast = useCallback(() => {
    const current = getEnvironmentalContext(snapshot);
    if (current.stale || current.planningDate !== environment.planningDate) {
      setNow(Date.now());
      return false;
    }
    return true;
  }, [environment.planningDate, snapshot]);

  return {
    snapshot, airQuality, environment, environmentClock, forecastRequest, cancelForecastRequest,
    selectLiveLocation, switchForecast, canConfirmForecast,
  };
}
