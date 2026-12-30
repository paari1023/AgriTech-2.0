'use client';

import { useEffect, useRef, useState } from 'react';
import { Crosshair, ExternalLink, Minus, Plus } from 'lucide-react';
import { decodeEncodedPolyline, loadGoogleMapsScript } from '@/lib/google-maps-loader';
import type { GeoPoint, RouteStop } from '@/types/driver';

const SRI_LANKA_CENTER = { lat: 7.8731, lng: 80.7718 };
const SRI_LANKA_BOUNDS = { north: 9.9, south: 5.8, west: 79.4, east: 82.0 };
const GOOGLE_MAP_ID = '7ca47484e4ebcc91a69b3aef';
const DEFAULT_ZOOM = 8;

type DriverMapProps = {
  stops?: RouteStop[];
  currentPosition?: GeoPoint | null;
  currentLabel?: string;
  overlayTitle?: string;
  overlaySubtitle?: string;
  ariaLabel: string;
};

type CachedRoute = {
  encodedPolyline: string;
};

export function DriverMap({
  stops = [],
  currentPosition,
  currentLabel = 'Current Location',
  overlayTitle,
  overlaySubtitle,
  ariaLabel,
}: DriverMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{
    fitBounds: (bounds: unknown, padding?: number) => void;
    setCenter: (center: { lat: number; lng: number }) => void;
    setZoom: (zoom: number) => void;
    getZoom: () => number | undefined;
  } | null>(null);
  const markersRef = useRef<Array<{ setMap: (map: unknown | null) => void }>>([]);
  const polylineRef = useRef<{ setMap: (map: unknown | null) => void } | null>(null);
  const boundsRef = useRef<unknown | null>(null);
  // Tracks deliveries whose route has already been requested in this session.
  // Prevents re-requesting on 30-second refreshes, re-renders, or window refocus.
  const requestedDeliveriesRef = useRef<Set<string>>(new Set());
  const routeCacheRef = useRef<Map<string, CachedRoute>>(new Map());

  const [mapReady, setMapReady] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [activePolyline, setActivePolyline] = useState<string | null>(null);

  const primaryStop = stops[0] ?? null;
  const primaryDeliveryId = primaryStop?.deliveryId ?? '';
  const originPoint = primaryStop?.pickupPoint ?? null;
  const destPoint = primaryStop?.dropPoint ?? null;

  const navigateUrl = destPoint
    ? `https://www.google.com/maps/dir/?api=1&destination=${destPoint.lat},${destPoint.lng}`
    : null;

  // 1. Load Google Maps script ONCE on mount
  useEffect(() => {
    let cancelled = false;
    void loadGoogleMapsScript()
      .then((maps) => {
        if (cancelled) return;
        if (!maps || !containerRef.current) {
          setMapUnavailable(true);
          return;
        }
        if (!mapRef.current) {
          mapRef.current = new maps.Map(containerRef.current, {
            center: SRI_LANKA_CENTER,
            zoom: DEFAULT_ZOOM,
            mapId: GOOGLE_MAP_ID,
            restriction: {
              latLngBounds: SRI_LANKA_BOUNDS,
              strictBounds: false,
            },
            streetViewControl: false,
            mapTypeControl: false,
          });
        }
        setMapUnavailable(false);
        setMapReady(true);
      })
      .catch(() => {
        if (!cancelled) setMapUnavailable(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Request Compute Routes AT MOST ONCE per deliveryId (never on 30s refresh)
  useEffect(() => {
    if (!primaryDeliveryId || !originPoint || !destPoint) return;
    if (requestedDeliveriesRef.current.has(primaryDeliveryId)) {
      const cached = routeCacheRef.current.get(primaryDeliveryId);
      if (cached) setActivePolyline(cached.encodedPolyline);
      return;
    }

    requestedDeliveriesRef.current.add(primaryDeliveryId);
    const controller = new AbortController();

    void fetch('/api/maps/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deliveryId: primaryDeliveryId,
        originLat: originPoint.lat,
        originLng: originPoint.lng,
        destLat: destPoint.lat,
        destLng: destPoint.lng,
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { encodedPolyline?: string };
        if (data.encodedPolyline) {
          routeCacheRef.current.set(primaryDeliveryId, { encodedPolyline: data.encodedPolyline });
          setActivePolyline(data.encodedPolyline);
        }
      })
      .catch(() => {
        // Leave fallback straight line / addresses visible if route API fails
      });

    return () => {
      controller.abort();
    };
    // Depend ONLY on primaryDeliveryId and initial coordinates being present
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryDeliveryId, Boolean(originPoint), Boolean(destPoint)]);

  // 3. Update markers and polyline when data or route changes
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const win = window as unknown as {
      google?: {
        maps?: {
          Marker: new (opts: Record<string, unknown>) => {
            setMap: (map: unknown | null) => void;
          };
          Polyline: new (opts: Record<string, unknown>) => {
            setMap: (map: unknown | null) => void;
          };
          LatLngBounds: new () => {
            extend: (point: { lat: number; lng: number }) => void;
          };
        };
      };
    };
    const maps = win.google?.maps;
    const map = mapRef.current;
    if (!maps || !map) return;

    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];
    polylineRef.current?.setMap(null);
    polylineRef.current = null;

    const bounds = new maps.LatLngBounds();
    const fallbackPath: Array<{ lat: number; lng: number }> = [];
    let hasPoint = false;

    stops.forEach((stop, index) => {
      const point =
        index === 0 ? (stop.pickupPoint ?? stop.dropPoint) : (stop.dropPoint ?? stop.pickupPoint);
      if (!point) return;

      hasPoint = true;
      fallbackPath.push(point);
      bounds.extend(point);
      // Classic Marker does not require a Map ID
      const marker = new maps.Marker({
        map,
        position: point,
        label: String(stop.stopOrder || index + 1),
        title: stop.locationLabel || stop.dropLabel,
      });
      markersRef.current.push(marker);
    });

    if (currentPosition) {
      hasPoint = true;
      bounds.extend(currentPosition);
      const marker = new maps.Marker({
        map,
        position: currentPosition,
        title: currentLabel,
      });
      markersRef.current.push(marker);
    }

    const path = activePolyline ? decodeEncodedPolyline(activePolyline) : fallbackPath;
    if (path.length >= 2) {
      polylineRef.current = new maps.Polyline({
        map,
        path,
        strokeColor: '#2e7d32',
        strokeWeight: 4,
        strokeOpacity: 0.9,
      });
      path.forEach((p) => bounds.extend(p));
    }

    if (hasPoint) {
      boundsRef.current = bounds;
      map.fitBounds(bounds, 44);
    } else {
      boundsRef.current = null;
      map.setCenter(SRI_LANKA_CENTER);
      map.setZoom(DEFAULT_ZOOM);
    }
  }, [mapReady, stops, currentPosition, currentLabel, activePolyline]);

  function handleZoomIn() {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom((map.getZoom() ?? DEFAULT_ZOOM) + 1);
  }

  function handleZoomOut() {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(Math.max(3, (map.getZoom() ?? DEFAULT_ZOOM) - 1));
  }

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;
    if (currentPosition) {
      map.setCenter(currentPosition);
      map.setZoom(12);
    } else if (boundsRef.current) {
      map.fitBounds(boundsRef.current, 44);
    } else {
      map.setCenter(SRI_LANKA_CENTER);
      map.setZoom(DEFAULT_ZOOM);
    }
  }

  if (mapUnavailable) {
    return (
      <div className="drv-map-wrap drv-empty" role="region" aria-label={ariaLabel}>
        <div style={{ display: 'grid', gap: 8, textAlign: 'left', padding: 16, width: '100%' }}>
          <strong>Map unavailable</strong>
          {stops.length > 0 ? (
            <div style={{ fontSize: 13, color: '#46584b', display: 'grid', gap: 4 }}>
              {stops.map((stop) => (
                <div key={stop.deliveryId}>
                  <div>
                    <strong>{stop.shipmentCode}</strong> — {stop.produceSummary}
                  </div>
                  <div>Pickup: {stop.pickupLabel || 'Not provided'}</div>
                  <div>Drop-off: {stop.dropLabel || stop.locationLabel || 'Not provided'}</div>
                </div>
              ))}
            </div>
          ) : (
            <span style={{ fontSize: 13, color: '#5f6f62' }}>
              No delivery stops available yet.
            </span>
          )}
          {navigateUrl ? (
            <a
              href={navigateUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="drv-btn-outline"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                width: 'fit-content',
                padding: '6px 12px',
                fontSize: 12,
                textDecoration: 'none',
              }}
            >
              <span>Navigate</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="drv-map-wrap" role="region" aria-label={ariaLabel}>
      <div ref={containerRef} className="drv-map-canvas" />
      <div className="drv-map-controls">
        <button
          type="button"
          className="drv-map-ctrl-btn"
          aria-label="Zoom in"
          onClick={handleZoomIn}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="drv-map-ctrl-btn"
          aria-label="Zoom out"
          onClick={handleZoomOut}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="drv-map-ctrl-btn"
          aria-label="Recenter map"
          onClick={handleRecenter}
        >
          <Crosshair size={16} aria-hidden="true" />
        </button>
      </div>
      {overlayTitle || overlaySubtitle ? (
        <div className="drv-map-overlay">
          {overlayTitle ? (
            <strong style={{ display: 'block', fontSize: 13 }}>{overlayTitle}</strong>
          ) : null}
          {overlaySubtitle ? (
            <span style={{ display: 'block', fontSize: 11.5, color: '#5f6f62' }}>
              {overlaySubtitle}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
