'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Crosshair, Minus, Plus } from 'lucide-react';
import type { GeoPoint, RouteStop } from '@/types/driver';

const SRI_LANKA_CENTER: [number, number] = [7.8731, 80.7718];
const DEFAULT_ZOOM = 8;

type DriverMapProps = {
  stops?: RouteStop[];
  currentPosition?: GeoPoint | null;
  currentLabel?: string;
  overlayTitle?: string;
  overlaySubtitle?: string;
  ariaLabel: string;
};

function createPinElement(label: string, status: string): HTMLElement {
  const el = document.createElement('div');
  el.className =
    status === 'completed'
      ? 'drv-leaflet-pin completed'
      : status === 'in_transit' || status === 'arrived'
        ? 'drv-leaflet-pin'
        : 'drv-leaflet-pin pending';
  el.textContent = label;
  return el;
}

function createVehicleElement(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'drv-leaflet-vehicle';
  el.textContent = 'GPS';
  return el;
}

function createPopupElement(title: string, lines: string[]): HTMLElement {
  const wrap = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = title;
  wrap.appendChild(strong);
  for (const line of lines) {
    if (!line) continue;
    const p = document.createElement('div');
    p.style.fontSize = '12px';
    p.style.marginTop = '2px';
    p.textContent = line;
    wrap.appendChild(p);
  }
  return wrap;
}

export function DriverMap({
  stops = [],
  currentPosition,
  currentLabel = 'Current Location',
  overlayTitle,
  overlaySubtitle,
  ariaLabel,
}: DriverMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const boundsRef = useRef<L.LatLngBounds | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: SRI_LANKA_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const coords: [number, number][] = [];

    stops.forEach((stop, index) => {
      const point =
        index === 0 ? (stop.pickupPoint ?? stop.dropPoint) : (stop.dropPoint ?? stop.pickupPoint);
      if (!point) return;

      const latLng: [number, number] = [point.lat, point.lng];
      coords.push(latLng);

      const icon = L.divIcon({
        html: createPinElement(String(stop.stopOrder || index + 1), stop.status),
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker(latLng, { icon });
      marker.bindPopup(
        createPopupElement(stop.locationLabel || stop.dropLabel, [
          stop.shipmentCode,
          `${stop.produceSummary} · ${stop.cargoQty} kg`,
        ]),
      );
      marker.addTo(group);
    });

    if (coords.length >= 2) {
      L.polyline(coords, {
        color: '#2e7d32',
        weight: 4,
        opacity: 0.9,
      }).addTo(group);
    }

    if (currentPosition) {
      const liveLatLng: [number, number] = [currentPosition.lat, currentPosition.lng];
      coords.push(liveLatLng);

      const vehicleIcon = L.divIcon({
        html: createVehicleElement(),
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      const marker = L.marker(liveLatLng, { icon: vehicleIcon });
      marker.bindTooltip(currentLabel, {
        permanent: true,
        direction: 'right',
        offset: [14, 0],
      });
      marker.addTo(group);
    }

    if (coords.length >= 2) {
      const bounds = L.latLngBounds(coords);
      boundsRef.current = bounds;
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13 });
    } else if (coords.length === 1) {
      boundsRef.current = null;
      map.setView(coords[0]!, 12);
    } else {
      boundsRef.current = null;
      map.setView(SRI_LANKA_CENTER, DEFAULT_ZOOM);
    }
  }, [stops, currentPosition, currentLabel]);

  function handleZoomIn() {
    mapRef.current?.zoomIn();
  }

  function handleZoomOut() {
    mapRef.current?.zoomOut();
  }

  function handleRecenter() {
    const map = mapRef.current;
    if (!map) return;
    if (currentPosition) {
      map.setView([currentPosition.lat, currentPosition.lng], 12);
    } else if (boundsRef.current) {
      map.fitBounds(boundsRef.current, { padding: [44, 44], maxZoom: 13 });
    } else {
      map.setView(SRI_LANKA_CENTER, DEFAULT_ZOOM);
    }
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
