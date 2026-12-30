'use client';

type GoogleMapsGlobal = {
  maps?: {
    Map: new (
      el: HTMLElement,
      opts: Record<string, unknown>,
    ) => {
      fitBounds: (bounds: unknown, padding?: number) => void;
      setCenter: (center: { lat: number; lng: number }) => void;
      setZoom: (zoom: number) => void;
      getZoom: () => number | undefined;
    };
    Marker: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown | null) => void;
      setPosition: (pos: { lat: number; lng: number }) => void;
      getPosition: () => { lat: () => number; lng: () => number } | null;
      addListener: (event: string, handler: () => void) => void;
    };
    Polyline: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown | null) => void;
    };
    LatLngBounds: new () => {
      extend: (point: { lat: number; lng: number }) => void;
    };
    InfoWindow: new (opts: { content: string }) => {
      open: (opts: { map: unknown; anchor: unknown }) => void;
    };
  };
};

let loadPromise: Promise<GoogleMapsGlobal['maps'] | null> | null = null;

export function getGoogleMapsBrowserKey(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? '').trim();
}

export function isGoogleMapsConfigured(): boolean {
  return getGoogleMapsBrowserKey().length > 0;
}

/**
 * Loads the Google Maps JavaScript API script ONCE globally, only when called
 * on a screen that actually renders a map.
 * Returns null cleanly when the browser key is empty.
 */
export function loadGoogleMapsScript(): Promise<GoogleMapsGlobal['maps'] | null> {
  if (typeof window === 'undefined') {
    return Promise.resolve(null);
  }
  const win = window as unknown as { google?: GoogleMapsGlobal };
  if (win.google?.maps) {
    return Promise.resolve(win.google.maps);
  }
  const apiKey = getGoogleMapsBrowserKey();
  if (!apiKey) {
    return Promise.resolve(null);
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps-loader]');
    if (existing) {
      existing.addEventListener('load', () => resolve(win.google?.maps ?? null), { once: true });
      existing.addEventListener('error', () => reject(new Error('Google Maps failed to load')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async`;
    script.async = true;
    script.defer = true;
    script.dataset.googleMapsLoader = 'true';
    script.onload = () => resolve(win.google?.maps ?? null);
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Google Maps failed to load'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

/**
 * Decodes a Google encoded polyline string into lat/lng coordinates.
 */
export function decodeEncodedPolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index <= encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index <= encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}
