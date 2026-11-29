import type { GeoLocation } from '../../shared/schemas/domain';

const locationErrors: Record<number, string> = {
  1: 'Location permission was denied. Allow location for this site in your browser settings to retry.',
  2: 'Your device could not determine your location. Check that location services are enabled for your browser.',
  3: 'Getting your location timed out. Check that location services are enabled for your browser, then try again.',
};

export async function getApproximateBrowserLocation(): Promise<GeoLocation> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Browser location is unavailable here.');
  }
  const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, (error) => {
      reject(new Error(locationErrors[error.code] ?? 'Your browser could not get your location.'));
    }, { enableHighAccuracy: false, timeout: 30_000, maximumAge: 600_000 });
  });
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
