import type { GeoLocation } from '../../shared/schemas/domain';

const locationErrors: Record<number, string> = {
  1: 'Location permission was denied. Allow location for this site in your browser settings to retry.',
  2: 'Your device could not determine your location after retrying. Check that Location Services are on and that your browser can use them, or search for your city.',
  3: 'Getting your location timed out. Check that location services are enabled for your browser, then try again.',
};

class BrowserLocationError extends Error {
  constructor(readonly code: number) {
    super(locationErrors[code] ?? 'Your browser could not get your location.');
  }
}

async function readPosition(
  geolocation: Geolocation,
  signal: AbortSignal,
  options: PositionOptions,
): Promise<GeolocationPosition> {
  signal.throwIfAborted();
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise<GeolocationPosition>((resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
      geolocation.getCurrentPosition(resolve, (error) => reject(new BrowserLocationError(error.code)), options);
    });
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

export async function getApproximateBrowserLocation(signal: AbortSignal): Promise<GeoLocation> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Browser location is unavailable here.');
  }
  const geolocation = navigator.geolocation;
  let position: GeolocationPosition;
  try {
    position = await readPosition(geolocation, signal, { enableHighAccuracy: false, timeout: 30_000, maximumAge: 600_000 });
  } catch (error) {
    if (!(error instanceof BrowserLocationError) || error.code !== 2) throw error;
    // A provider can report POSITION_UNAVAILABLE before producing its first fix.
    // Retry once with a fresh reading. A denied permission never reaches this path.
    await new Promise<void>((resolve) => setTimeout(resolve, 600));
    position = await readPosition(geolocation, signal, { enableHighAccuracy: false, timeout: 8_000, maximumAge: 0 });
  }
  const { coords } = position;
  const latitude = coords.latitude.toFixed(2);
  const longitude = coords.longitude.toFixed(2);
  return {
    id: `geo-${latitude}-${longitude}`,
    name: `My Approximate Location (${latitude}°, ${longitude}°)`,
    country: 'Local Browser Coordinates',
    latitude: Number(latitude),
    longitude: Number(longitude),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  };
}
