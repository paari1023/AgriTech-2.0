'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type * as Leaflet from 'leaflet';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Crosshair,
  Loader2,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { SRI_LANKAN_DISTRICTS } from '@/features/market/shared/types';

const SRI_LANKA_CENTER: [number, number] = [7.8731, 80.7718];
const DEFAULT_ZOOM = 8;
const TOWN_HINT_ZOOM = 13;
const FOCUSED_ZOOM = 16;
const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org';

export type LocationValue = {
  locationName?: string;
  nearestTown: string;
  address: string;
  district?: string;
  lat: number | null;
  lng: number | null;
};

export type NominatimAddress = {
  amenity?: string;
  university?: string;
  college?: string;
  school?: string;
  hospital?: string;
  building?: string;
  shop?: string;
  office?: string;
  tourism?: string;
  historic?: string;
  leisure?: string;
  industrial?: string;
  commercial?: string;
  farm?: string;
  road?: string;
  pedestrian?: string;
  neighbourhood?: string;
  quarter?: string;
  hamlet?: string;
  suburb?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  city_district?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
  country_code?: string;
};

export type NominatimResult = {
  place_id: number | string;
  display_name: string;
  lat: string | number;
  lon: string | number;
  name?: string;
  category?: string;
  type?: string;
  namedetails?: Record<string, string | undefined>;
  address?: NominatimAddress;
};

export type ParsedLocationSuggestion = {
  id: string;
  locationName: string;
  address: string;
  town: string;
  district: string;
  lat: number;
  lng: number;
};

type SelectedPickupPoint = {
  lat: number;
  lng: number;
  locationName: string;
  address: string;
  district: string;
  town: string;
};

type LocationPickerProps = {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  townLabel?: string;
  townPlaceholder?: string;
  exactLabel?: string;
  exactPlaceholder?: string;
  selectButtonLabel?: string;
  confirmLabel?: string;
  required?: boolean;
};

const DISTRICT_ALIASES: Record<string, string> = {
  moneragala: 'Monaragala',
  mulativu: 'Mullaitivu',
  nuwaraeliya: 'Nuwara Eliya',
};

function roundCoord(value: number): number {
  return Number(value.toFixed(6));
}

export function isValidCoordinates(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function parseCoordinates(
  rawLat: unknown,
  rawLng: unknown,
): { lat: number; lng: number } | null {
  if (
    rawLat === null ||
    rawLat === undefined ||
    rawLng === null ||
    rawLng === undefined ||
    String(rawLat).trim() === '' ||
    String(rawLng).trim() === ''
  ) {
    return null;
  }
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!isValidCoordinates(lat, lng)) {
    return null;
  }
  return { lat: roundCoord(lat), lng: roundCoord(lng) };
}

export function findSriLankanDistrict(...candidates: Array<string | undefined | null>): string {
  for (const raw of candidates) {
    if (!raw) continue;
    const segments = raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    // First pass: check explicit "<Name> District" or exact segment match
    for (const seg of segments) {
      if (/\bprovince$/i.test(seg)) continue;
      const cleaned = seg.replace(/\s+district$/i, '').trim();
      const lower = cleaned.toLowerCase();
      const compact = lower.replace(/\s+/g, '');
      if (DISTRICT_ALIASES[compact]) {
        return DISTRICT_ALIASES[compact]!;
      }
      const exact = SRI_LANKAN_DISTRICTS.find((d) => d.toLowerCase() === lower);
      if (exact) return exact;
    }

    // Second pass: word-boundary scan for a known Sri Lankan district name
    for (const district of SRI_LANKAN_DISTRICTS) {
      const escaped = district.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(raw)) {
        return district;
      }
    }
  }
  return '';
}

export function extractLocationName(result: NominatimResult): string {
  const englishName = result.namedetails?.['name:en']?.trim();
  const explicitName = englishName || result.name?.trim() || result.namedetails?.name?.trim();
  if (explicitName) return explicitName;

  const addr = result.address;
  if (addr) {
    const specific =
      addr.amenity ||
      addr.university ||
      addr.college ||
      addr.school ||
      addr.hospital ||
      addr.shop ||
      addr.office ||
      addr.tourism ||
      addr.historic ||
      addr.leisure ||
      addr.building ||
      addr.industrial ||
      addr.commercial ||
      addr.farm ||
      addr.road ||
      addr.pedestrian ||
      addr.neighbourhood ||
      addr.quarter ||
      addr.hamlet ||
      addr.suburb ||
      addr.village ||
      addr.town ||
      addr.city ||
      addr.municipality;
    if (specific?.trim()) return specific.trim();
  }

  return result.display_name?.split(',')[0]?.trim() || result.display_name?.trim() || '';
}

export function extractTownName(result: NominatimResult): string {
  const addr = result.address;
  if (addr) {
    const locality =
      addr.town ||
      addr.city ||
      addr.municipality ||
      addr.village ||
      addr.suburb ||
      addr.hamlet ||
      addr.neighbourhood;
    if (locality?.trim()) return locality.trim();

    if (addr.county && !/\b(province|district)\b/i.test(addr.county)) {
      return addr.county.trim();
    }
  }
  return extractLocationName(result);
}

export function extractDistrict(result: NominatimResult): string {
  const addr = result.address;
  const matched = findSriLankanDistrict(
    addr?.state_district,
    addr?.county,
    addr?.city_district,
    result.display_name,
    addr?.city,
    addr?.town,
  );
  if (matched) return matched;

  if (addr?.state_district && !/\bprovince$/i.test(addr.state_district.trim())) {
    return addr.state_district.replace(/\s+District$/i, '').trim();
  }
  return '';
}

export function normalizeAndDeduplicateResults(
  results: NominatimResult[],
): ParsedLocationSuggestion[] {
  const seenIds = new Set<string>();
  const seenNameAddress = new Set<string>();
  const seenNameProximity = new Set<string>();
  const output: ParsedLocationSuggestion[] = [];

  for (const item of results) {
    if (!item || typeof item !== 'object') continue;
    const countryCode = item.address?.country_code?.toLowerCase();
    if (countryCode && countryCode !== 'lk') continue;

    const coords = parseCoordinates(item.lat, item.lon);
    if (!coords) continue;

    const locationName = extractLocationName(item);
    const address = (item.display_name || locationName).trim();
    if (!locationName && !address) continue;

    const effectiveName = locationName || address.split(',')[0]?.trim() || 'Selected Location';
    const id = String(item.place_id ?? `${effectiveName}-${coords.lat}-${coords.lng}`);
    const town = extractTownName(item) || effectiveName;
    const district = extractDistrict(item);
    const normName = effectiveName.toLowerCase().replace(/\s+/g, ' ').trim();
    const normAddress = address
      .toLowerCase()
      .replace(/\b\d{5}\b/g, '')
      .replace(/\s*,\s*/g, ',')
      .replace(/,+/g, ',')
      .replace(/\s+/g, ' ')
      .trim();
    const nameAddressKey = `${normName}|${normAddress}`;
    const proximityKey = `${normName}|${coords.lat.toFixed(3)}|${coords.lng.toFixed(3)}`;
    const localityNorm = (town || district).toLowerCase().replace(/\s+/g, ' ').trim();

    const isSameLandmarkDuplicate = output.some((existing) => {
      const existingName = existing.locationName.toLowerCase().replace(/\s+/g, ' ').trim();
      if (existingName !== normName) return false;
      const latDiff = Math.abs(existing.lat - coords.lat);
      const lngDiff = Math.abs(existing.lng - coords.lng);
      if (latDiff <= 0.0025 && lngDiff <= 0.0025) return true;
      const existingLocality = (existing.town || existing.district)
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
      return (
        Boolean(localityNorm) &&
        existingLocality === localityNorm &&
        latDiff <= 0.02 &&
        lngDiff <= 0.02
      );
    });

    if (
      seenIds.has(id) ||
      seenNameAddress.has(nameAddressKey) ||
      seenNameProximity.has(proximityKey) ||
      isSameLandmarkDuplicate
    ) {
      continue;
    }

    seenIds.add(id);
    seenNameAddress.add(nameAddressKey);
    seenNameProximity.add(proximityKey);

    output.push({
      id,
      locationName: effectiveName,
      address,
      town,
      district,
      lat: coords.lat,
      lng: coords.lng,
    });
  }

  return output;
}

function getLocationApiBaseUrl(): string {
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin !== 'null'
  ) {
    return `${window.location.origin}/api/v1/market/locations`;
  }
  return NOMINATIM_BASE_URL;
}

function buildSearchUrl(query: string, limit = 10): string {
  const baseUrl = getLocationApiBaseUrl();
  if (baseUrl !== NOMINATIM_BASE_URL) {
    const params = new URLSearchParams({
      limit: String(limit),
      q: query,
    });
    return `${baseUrl}/search?${params.toString()}`;
  }
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    namedetails: '1',
    dedupe: '1',
    countrycodes: 'lk',
    'accept-language': 'en',
    limit: String(limit),
    q: query,
  });
  return `${NOMINATIM_BASE_URL}/search?${params.toString()}`;
}

function buildReverseUrl(lat: number, lng: number): string {
  const baseUrl = getLocationApiBaseUrl();
  if (baseUrl !== NOMINATIM_BASE_URL) {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
    });
    return `${baseUrl}/reverse?${params.toString()}`;
  }
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    namedetails: '1',
    'accept-language': 'en',
    lat: String(lat),
    lon: String(lng),
  });
  return `${NOMINATIM_BASE_URL}/reverse?${params.toString()}`;
}

function derivePrimaryNameFromValue(value: LocationValue): string {
  if (value.locationName?.trim()) return value.locationName.trim();
  if (value.address?.trim()) {
    const first = value.address.split(',')[0]?.trim();
    if (first) return first;
  }
  return value.nearestTown?.trim() || '';
}

function createGreenPickupMarkerIcon(L: typeof Leaflet): Leaflet.DivIcon {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-testid', 'pickup-map-marker');
  wrapper.style.width = '44px';
  wrapper.style.height = '56px';
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.alignItems = 'center';
  wrapper.style.cursor = 'grab';
  wrapper.style.userSelect = 'none';
  wrapper.style.touchAction = 'none';

  const head = document.createElement('div');
  head.style.width = '40px';
  head.style.height = '40px';
  head.style.borderRadius = '9999px';
  head.style.border = '4px solid #ffffff';
  head.style.backgroundColor = '#047857';
  head.style.boxShadow = '0 8px 18px rgba(4, 120, 87, 0.38)';
  head.style.display = 'flex';
  head.style.alignItems = 'center';
  head.style.justifyContent = 'center';

  const dot = document.createElement('div');
  dot.style.width = '10px';
  dot.style.height = '10px';
  dot.style.borderRadius = '9999px';
  dot.style.backgroundColor = '#ffffff';
  head.appendChild(dot);

  const stem = document.createElement('div');
  stem.style.width = '4px';
  stem.style.height = '12px';
  stem.style.marginTop = '-1px';
  stem.style.backgroundColor = '#065f46';
  stem.style.borderBottomLeftRadius = '9999px';
  stem.style.borderBottomRightRadius = '9999px';

  const shadow = document.createElement('div');
  shadow.style.width = '16px';
  shadow.style.height = '4px';
  shadow.style.marginTop = '1px';
  shadow.style.borderRadius = '9999px';
  shadow.style.backgroundColor = 'rgba(15, 23, 42, 0.24)';

  wrapper.appendChild(head);
  wrapper.appendChild(stem);
  wrapper.appendChild(shadow);

  return L.divIcon({
    html: wrapper,
    className: 'agritech-pickup-marker-icon',
    iconSize: [44, 56],
    iconAnchor: [22, 52],
  });
}

function focusMapOnPoint(map: Leaflet.Map, lat: number, lng: number, zoom = FOCUSED_ZOOM): void {
  if (typeof map.stop === 'function') {
    map.stop();
  }
  const size = map.getSize();
  if (size.x > 0 && size.y > 0 && typeof map.flyTo === 'function') {
    map.flyTo([lat, lng], zoom, { animate: true, duration: 0.75 });
  } else {
    map.setView([lat, lng], zoom, { animate: false });
  }
}

export type MapTestHandle = {
  getCenter: () => { lat: number; lng: number };
  getZoom: () => number;
  getMarkerLatLng: () => { lat: number; lng: number } | null;
  simulateMapClick: (lat: number, lng: number) => void;
  simulateMarkerDrag: (lat: number, lng: number) => void;
};

declare global {
  interface HTMLElement {
    __agritechPickupMap?: MapTestHandle;
  }
}

export function LocationPicker({
  value,
  onChange,
  townLabel = 'Nearest Town',
  townPlaceholder = 'Search your nearest town',
  exactLabel = 'Pickup Location',
  exactPlaceholder = 'Search villages, towns, addresses or landmarks',
  selectButtonLabel = 'Select Pickup Location',
  confirmLabel = 'Confirm Location',
  required = false,
}: LocationPickerProps) {
  const townInputId = useId();
  const townListboxId = useId();
  const mapSearchInputId = useId();
  const mapSearchListboxId = useId();

  // Inline Nearest Town autocomplete state
  const [townQuery, setTownQuery] = useState(value.nearestTown);
  const [prevNearestTown, setPrevNearestTown] = useState(value.nearestTown);
  if (prevNearestTown !== value.nearestTown) {
    setPrevNearestTown(value.nearestTown);
    setTownQuery(value.nearestTown);
  }
  const [townResults, setTownResults] = useState<ParsedLocationSuggestion[]>([]);
  const [townLoading, setTownLoading] = useState(false);
  const [townOpen, setTownOpen] = useState(false);
  const [townError, setTownError] = useState('');
  const [townHintCoords, setTownHintCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [townHintSuggestion, setTownHintSuggestion] = useState<ParsedLocationSuggestion | null>(
    null,
  );
  const townContainerRef = useRef<HTMLDivElement>(null);
  const townRequestIdRef = useRef(0);

  // Full-screen PickMe-style map modal & search state
  const [mapOpen, setMapOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ParsedLocationSuggestion[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const mapSearchContainerRef = useRef<HTMLDivElement>(null);
  const mapSearchInputRef = useRef<HTMLInputElement>(null);
  const searchRequestIdRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Single source of truth for selected pickup coordinates & resolved location details
  const [selectedPoint, setSelectedPointState] = useState<SelectedPickupPoint | null>(null);
  const selectedPointRef = useRef<SelectedPickupPoint | null>(null);

  const setSelectedPoint = useCallback(
    (
      next:
        | SelectedPickupPoint
        | null
        | ((current: SelectedPickupPoint | null) => SelectedPickupPoint | null),
    ) => {
      setSelectedPointState((current) => {
        const resolved = typeof next === 'function' ? next(current) : next;
        selectedPointRef.current = resolved;
        return resolved;
      });
    },
    [],
  );

  const [isDraggingMarker, setIsDraggingMarker] = useState(false);
  const [reverseLoading, setReverseLoading] = useState(false);
  const [mapActionError, setMapActionError] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNotice, setGpsNotice] = useState('');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const markerRef = useRef<Leaflet.Marker | null>(null);
  const reverseRequestIdRef = useRef(0);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const reverseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gpsRequestIdRef = useRef(0);

  const cancelPendingSearch = useCallback(() => {
    searchRequestIdRef.current += 1;
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
      searchAbortRef.current = null;
    }
    setSearchLoading(false);
  }, []);

  const cancelPendingReverseGeocode = useCallback(() => {
    reverseRequestIdRef.current += 1;
    if (reverseTimerRef.current) {
      clearTimeout(reverseTimerRef.current);
      reverseTimerRef.current = null;
    }
    if (reverseAbortRef.current) {
      reverseAbortRef.current.abort();
      reverseAbortRef.current = null;
    }
    setReverseLoading(false);
  }, []);

  const scheduleReverseGeocode = useCallback(
    (lat: number, lng: number) => {
      cancelPendingReverseGeocode();
      const requestId = reverseRequestIdRef.current;

      reverseTimerRef.current = setTimeout(async () => {
        const controller = new AbortController();
        reverseAbortRef.current = controller;
        setReverseLoading(true);
        try {
          const res = await fetch(buildReverseUrl(lat, lng), {
            signal: controller.signal,
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          });
          if (requestId !== reverseRequestIdRef.current) return;
          if (!res.ok) {
            throw new Error(`Reverse geocoding failed (${res.status})`);
          }
          const data = (await res.json()) as NominatimResult & { error?: string };
          if (requestId !== reverseRequestIdRef.current) return;

          if (data && !data.error && data.display_name) {
            const resolvedName = extractLocationName(data);
            const resolvedTown = extractTownName(data);
            const resolvedDistrict = extractDistrict(data);
            setSelectedPoint((current) => {
              const targetLat = current ? current.lat : roundCoord(lat);
              const targetLng = current ? current.lng : roundCoord(lng);
              return {
                lat: targetLat,
                lng: targetLng,
                locationName: resolvedName || resolvedTown || 'Pinned Pickup Location',
                address: data.display_name.trim(),
                district: resolvedDistrict,
                town: resolvedTown || resolvedName || current?.town || '',
              };
            });
            setMapActionError('');
          } else {
            setSelectedPoint((current) =>
              current
                ? {
                    ...current,
                    locationName: current.locationName || 'Pinned Pickup Location',
                    address:
                      current.address || `${current.lat.toFixed(6)}, ${current.lng.toFixed(6)}`,
                  }
                : null,
            );
          }
        } catch (err) {
          if (requestId !== reverseRequestIdRef.current) return;
          if ((err as Error).name !== 'AbortError') {
            setSelectedPoint((current) =>
              current
                ? {
                    ...current,
                    locationName: current.locationName || 'Pinned Pickup Location',
                    address:
                      current.address || `${current.lat.toFixed(6)}, ${current.lng.toFixed(6)}`,
                  }
                : null,
            );
            setMapActionError(
              'Address lookup unavailable right now. Exact pin coordinates will still be saved.',
            );
          }
        } finally {
          if (requestId === reverseRequestIdRef.current) {
            setReverseLoading(false);
          }
        }
      }, 220);
    },
    [cancelPendingReverseGeocode, setSelectedPoint],
  );

  const placeOrReplacePickupMarker = useCallback(
    (map: Leaflet.Map, L: typeof Leaflet, lat: number, lng: number) => {
      // Explicitly remove any previous selected marker before placing the new marker
      if (markerRef.current) {
        markerRef.current.off();
        markerRef.current.remove();
        markerRef.current = null;
      }

      const marker = L.marker([lat, lng], {
        icon: createGreenPickupMarkerIcon(L),
        draggable: true,
        autoPan: true,
        keyboard: true,
        title: 'Selected pickup location (drag to adjust)',
        alt: 'Selected pickup location marker',
      }).addTo(map);

      marker.on('dragstart', () => {
        gpsRequestIdRef.current += 1;
        cancelPendingReverseGeocode();
        setIsDraggingMarker(true);
        setSearchOpen(false);
        setMapActionError('');
      });

      marker.on('drag', () => {
        const pos = marker.getLatLng();
        if (!isValidCoordinates(pos.lat, pos.lng)) return;
        const nextLat = roundCoord(pos.lat);
        const nextLng = roundCoord(pos.lng);
        setSelectedPoint((current) => ({
          lat: nextLat,
          lng: nextLng,
          locationName: current?.locationName || 'Pinned Pickup Location',
          address: current?.address || `${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}`,
          district: current?.district || '',
          town: current?.town || '',
        }));
      });

      marker.on('dragend', () => {
        setIsDraggingMarker(false);
        const pos = marker.getLatLng();
        if (!isValidCoordinates(pos.lat, pos.lng)) {
          setMapActionError('Invalid marker coordinates. Please place the pin inside Sri Lanka.');
          return;
        }
        const finalLat = roundCoord(pos.lat);
        const finalLng = roundCoord(pos.lng);
        setSelectedPoint((current) => ({
          lat: finalLat,
          lng: finalLng,
          locationName: current?.locationName || 'Pinned Pickup Location',
          address: `${finalLat.toFixed(6)}, ${finalLng.toFixed(6)}`,
          district: current?.district || '',
          town: current?.town || '',
        }));
        scheduleReverseGeocode(finalLat, finalLng);
      });

      markerRef.current = marker;
      return marker;
    },
    [cancelPendingReverseGeocode, scheduleReverseGeocode, setSelectedPoint],
  );

  const applyMapPointFromInteraction = useCallback(
    (lat: number, lng: number, shouldRecenter = false) => {
      if (!isValidCoordinates(lat, lng)) {
        setMapActionError('Selected coordinates are invalid. Please choose a valid map point.');
        return;
      }
      gpsRequestIdRef.current += 1;
      const cleanLat = roundCoord(lat);
      const cleanLng = roundCoord(lng);
      setSearchOpen(false);
      setMapActionError('');
      setGpsNotice('');

      setSelectedPoint((current) => ({
        lat: cleanLat,
        lng: cleanLng,
        locationName: 'Pinned Pickup Location',
        address: `${cleanLat.toFixed(6)}, ${cleanLng.toFixed(6)}`,
        district: current?.district || '',
        town: current?.town || '',
      }));

      if (mapRef.current && leafletRef.current) {
        placeOrReplacePickupMarker(mapRef.current, leafletRef.current, cleanLat, cleanLng);
        if (shouldRecenter) {
          focusMapOnPoint(mapRef.current, cleanLat, cleanLng, FOCUSED_ZOOM);
        }
      }

      scheduleReverseGeocode(cleanLat, cleanLng);
    },
    [placeOrReplacePickupMarker, scheduleReverseGeocode, setSelectedPoint],
  );

  // Close dropdowns on outside click
  useEffect(() => {
    function handleOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (townContainerRef.current && !townContainerRef.current.contains(target)) {
        setTownOpen(false);
      }
      if (mapSearchContainerRef.current && !mapSearchContainerRef.current.contains(target)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  // Debounced inline Nearest Town autocomplete with stale-response protection
  useEffect(() => {
    const trimmed = townQuery.trim();
    if (!townOpen || trimmed.length < 2) {
      return;
    }

    const requestId = ++townRequestIdRef.current;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setTownLoading(true);
      setTownError('');
      try {
        const res = await fetch(buildSearchUrl(trimmed, 8), {
          signal: controller.signal,
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        });
        if (requestId !== townRequestIdRef.current) return;
        if (!res.ok) throw new Error('Search failed');
        const raw = (await res.json()) as NominatimResult[];
        if (requestId !== townRequestIdRef.current) return;
        setTownResults(normalizeAndDeduplicateResults(Array.isArray(raw) ? raw : []).slice(0, 6));
      } catch (err) {
        if (requestId !== townRequestIdRef.current) return;
        if ((err as Error).name !== 'AbortError') {
          setTownError('Unable to load town suggestions. Please try again.');
          setTownResults([]);
        }
      } finally {
        if (requestId === townRequestIdRef.current) {
          setTownLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [townQuery, townOpen]);

  // Debounced map search bar autocomplete with stale-response protection
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!mapOpen || !searchOpen || trimmed.length < 2) {
      return;
    }

    const requestId = ++searchRequestIdRef.current;
    const controller = new AbortController();
    searchAbortRef.current = controller;

    const timer = setTimeout(async () => {
      setSearchLoading(true);
      setSearchError('');
      try {
        const res = await fetch(buildSearchUrl(trimmed, 10), {
          signal: controller.signal,
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        });
        if (requestId !== searchRequestIdRef.current) return;
        if (!res.ok) throw new Error(`Search failed (${res.status})`);
        const raw = (await res.json()) as NominatimResult[];
        if (requestId !== searchRequestIdRef.current) return;

        const deduplicated = normalizeAndDeduplicateResults(Array.isArray(raw) ? raw : []).slice(
          0,
          7,
        );
        setSearchResults(deduplicated);
        setHighlightedIndex(deduplicated.length > 0 ? 0 : -1);
      } catch (err) {
        if (requestId !== searchRequestIdRef.current) return;
        if ((err as Error).name !== 'AbortError') {
          setSearchError(
            'Location search is temporarily unavailable. You can still click on the map to drop your pickup pin.',
          );
          setSearchResults([]);
          setHighlightedIndex(-1);
        }
      } finally {
        if (requestId === searchRequestIdRef.current) {
          setSearchLoading(false);
        }
      }
    }, 280);
    searchTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchOpen, mapOpen]);

  // Initialize interactive Leaflet map when modal opens
  useEffect(() => {
    if (!mapOpen || !mapContainerRef.current) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const containerEl = mapContainerRef.current;

    async function initMap() {
      const leafletModule = await import('leaflet');
      const L = (leafletModule.default ?? leafletModule) as typeof Leaflet;
      if (cancelled || !mapContainerRef.current) return;

      leafletRef.current = L;

      const initialPoint = selectedPointRef.current;
      const startCenter: [number, number] = initialPoint
        ? [initialPoint.lat, initialPoint.lng]
        : townHintCoords
          ? [townHintCoords.lat, townHintCoords.lng]
          : SRI_LANKA_CENTER;
      const startZoom = initialPoint
        ? FOCUSED_ZOOM
        : townHintCoords
          ? TOWN_HINT_ZOOM
          : DEFAULT_ZOOM;

      const map = L.map(containerEl, {
        center: startCenter,
        zoom: startZoom,
        zoomControl: false,
        attributionControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      map.on('click', (event: Leaflet.LeafletMouseEvent) => {
        applyMapPointFromInteraction(event.latlng.lat, event.latlng.lng, false);
      });

      mapRef.current = map;

      // If a point is already selected (either saved value or selected before map finished loading), drop the pin
      const latestPoint = selectedPointRef.current;
      if (latestPoint && isValidCoordinates(latestPoint.lat, latestPoint.lng)) {
        placeOrReplacePickupMarker(map, L, latestPoint.lat, latestPoint.lng);
        focusMapOnPoint(map, latestPoint.lat, latestPoint.lng, FOCUSED_ZOOM);
        if (!latestPoint.address) {
          scheduleReverseGeocode(latestPoint.lat, latestPoint.lng);
        }
      }

      // Attach deterministic test/inspection handle on the map container element
      containerEl.__agritechPickupMap = {
        getCenter: () => {
          const c = map.getCenter();
          return { lat: roundCoord(c.lat), lng: roundCoord(c.lng) };
        },
        getZoom: () => map.getZoom(),
        getMarkerLatLng: () => {
          if (!markerRef.current) return null;
          const pos = markerRef.current.getLatLng();
          return { lat: roundCoord(pos.lat), lng: roundCoord(pos.lng) };
        },
        simulateMapClick: (lat: number, lng: number) => {
          map.fire('click', { latlng: L.latLng(lat, lng) });
        },
        simulateMarkerDrag: (lat: number, lng: number) => {
          if (!markerRef.current) return;
          markerRef.current.fire('dragstart');
          markerRef.current.setLatLng([lat, lng]);
          markerRef.current.fire('drag');
          markerRef.current.fire('dragend');
        },
      };

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          if (!cancelled && mapRef.current) {
            mapRef.current.invalidateSize({ pan: false });
          }
        });
        resizeObserver.observe(containerEl);
      }

      setTimeout(() => {
        if (!cancelled && mapRef.current) {
          mapRef.current.invalidateSize({ pan: false });
        }
      }, 60);
    }

    void initMap();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      delete containerEl.__agritechPickupMap;
      cancelPendingSearch();
      cancelPendingReverseGeocode();
      gpsRequestIdRef.current += 1;
      if (markerRef.current) {
        markerRef.current.off();
        markerRef.current.remove();
        markerRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOpen]);

  function openFullScreenMap() {
    const savedCoords = parseCoordinates(value.lat, value.lng);
    if (savedCoords) {
      const initialSaved: SelectedPickupPoint = {
        lat: savedCoords.lat,
        lng: savedCoords.lng,
        locationName: derivePrimaryNameFromValue(value) || 'Selected Pickup Location',
        address:
          value.address?.trim() || `${savedCoords.lat.toFixed(6)}, ${savedCoords.lng.toFixed(6)}`,
        district:
          findSriLankanDistrict(value.district, value.address) || (value.district || '').trim(),
        town: value.nearestTown?.trim() || derivePrimaryNameFromValue(value),
      };
      selectedPointRef.current = initialSaved;
      setSelectedPointState(initialSaved);
      setSearchQuery(derivePrimaryNameFromValue(value));
    } else if (
      townHintSuggestion &&
      isValidCoordinates(townHintSuggestion.lat, townHintSuggestion.lng)
    ) {
      const hintedPoint: SelectedPickupPoint = {
        lat: roundCoord(townHintSuggestion.lat),
        lng: roundCoord(townHintSuggestion.lng),
        locationName: townHintSuggestion.locationName,
        address: townHintSuggestion.address,
        district: townHintSuggestion.district,
        town: townHintSuggestion.town || townHintSuggestion.locationName,
      };
      selectedPointRef.current = hintedPoint;
      setSelectedPointState(hintedPoint);
      setSearchQuery(townHintSuggestion.locationName);
    } else {
      selectedPointRef.current = null;
      setSelectedPointState(null);
      setSearchQuery('');
    }

    setSearchResults([]);
    setSearchOpen(false);
    setSearchError('');
    setHighlightedIndex(-1);
    setMapActionError('');
    setGpsNotice('');
    setIsDraggingMarker(false);
    setMapOpen(true);
  }

  function closeFullScreenMap() {
    cancelPendingSearch();
    cancelPendingReverseGeocode();
    gpsRequestIdRef.current += 1;
    setMapOpen(false);
  }

  function selectTown(suggestion: ParsedLocationSuggestion) {
    townRequestIdRef.current += 1;
    const town = suggestion.town || suggestion.locationName;
    const dist = suggestion.district;
    setTownQuery(town);
    setTownOpen(false);
    setTownResults([]);
    setTownError('');
    setTownHintCoords({ lat: suggestion.lat, lng: suggestion.lng });
    setTownHintSuggestion(suggestion);
    onChange({
      ...value,
      nearestTown: town,
      district: dist || value.district,
    });
  }

  function selectSearchResult(suggestion: ParsedLocationSuggestion) {
    if (!isValidCoordinates(suggestion.lat, suggestion.lng)) {
      setSearchError(
        'The selected search result returned invalid coordinates. Please pick another suggestion or click on the map.',
      );
      return;
    }

    // Cancel any in-flight search, reverse-geocode, or GPS callbacks so nothing stale can override this selection
    cancelPendingSearch();
    cancelPendingReverseGeocode();
    gpsRequestIdRef.current += 1;

    const cleanLat = roundCoord(suggestion.lat);
    const cleanLng = roundCoord(suggestion.lng);

    const nextPoint: SelectedPickupPoint = {
      lat: cleanLat,
      lng: cleanLng,
      locationName: suggestion.locationName,
      address: suggestion.address,
      district: suggestion.district,
      town: suggestion.town || suggestion.locationName,
    };

    selectedPointRef.current = nextPoint;
    setSearchQuery(suggestion.locationName);
    setSearchOpen(false);
    setSearchResults([]);
    setHighlightedIndex(-1);
    setSearchError('');
    setMapActionError('');
    setGpsNotice('');
    setIsDraggingMarker(false);
    setSelectedPoint(nextPoint);

    if (mapRef.current && leafletRef.current) {
      placeOrReplacePickupMarker(mapRef.current, leafletRef.current, cleanLat, cleanLng);
      focusMapOnPoint(mapRef.current, cleanLat, cleanLng, FOCUSED_ZOOM);
    }
  }

  function moveToCurrentGPS() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice('GPS geolocation is not supported on this browser.');
      return;
    }
    const gpsReqId = ++gpsRequestIdRef.current;
    setGpsLoading(true);
    setGpsNotice('');
    setMapActionError('');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (gpsReqId !== gpsRequestIdRef.current) return;
        setGpsLoading(false);
        const coords = parseCoordinates(position.coords.latitude, position.coords.longitude);
        if (!coords) {
          setGpsNotice('Received invalid GPS coordinates. Search or click on the map instead.');
          return;
        }
        applyMapPointFromInteraction(coords.lat, coords.lng, true);
      },
      () => {
        if (gpsReqId !== gpsRequestIdRef.current) return;
        setGpsLoading(false);
        setGpsNotice('Location permission denied. Search above or click on the map to set pickup.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (searchOpen && (searchResults.length > 0 || searchQuery.trim().length > 0)) {
        setSearchOpen(false);
      } else {
        closeFullScreenMap();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      if (searchResults.length > 0) {
        event.preventDefault();
        setSearchOpen(true);
        setHighlightedIndex((prev) => (prev + 1) % searchResults.length);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      if (searchResults.length > 0) {
        event.preventDefault();
        setSearchOpen(true);
        setHighlightedIndex((prev) => (prev <= 0 ? searchResults.length - 1 : prev - 1));
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (searchOpen && searchResults.length > 0) {
        const chosen =
          highlightedIndex >= 0 && highlightedIndex < searchResults.length
            ? searchResults[highlightedIndex]
            : searchResults[0];
        if (chosen) {
          selectSearchResult(chosen);
        }
      }
    }
  }

  function handleConfirm() {
    if (!selectedPoint || isDraggingMarker) {
      setMapActionError('Select a pickup location on the map before confirming.');
      return;
    }

    // Always read the marker's actual final position if present so saved coordinates match 100%
    const markerPos = markerRef.current ? markerRef.current.getLatLng() : null;
    const finalCoords = markerPos
      ? parseCoordinates(markerPos.lat, markerPos.lng)
      : parseCoordinates(selectedPoint.lat, selectedPoint.lng);

    if (!finalCoords) {
      setMapActionError('Selected coordinates are invalid. Please reposition the green marker.');
      return;
    }

    const finalLocationName =
      selectedPoint.locationName.trim() || selectedPoint.town.trim() || 'Selected Pickup Location';
    const rawAddress =
      selectedPoint.address.trim() ||
      `${finalCoords.lat.toFixed(6)}, ${finalCoords.lng.toFixed(6)}`;
    const shouldPrefixName =
      finalLocationName !== 'Selected Pickup Location' &&
      finalLocationName !== 'Pinned Pickup Location' &&
      !rawAddress.toLowerCase().includes(finalLocationName.toLowerCase());
    const finalAddress = (
      shouldPrefixName ? `${finalLocationName}, ${rawAddress}` : rawAddress
    ).slice(0, 500);

    const finalTown = (selectedPoint.town.trim() || townQuery.trim() || finalLocationName).slice(
      0,
      140,
    );
    const finalDistrict =
      selectedPoint.district.trim() || findSriLankanDistrict(finalAddress, value.district);

    setTownQuery(finalTown);
    onChange({
      locationName: finalLocationName,
      nearestTown: finalTown,
      address: finalAddress,
      district: finalDistrict,
      lat: finalCoords.lat,
      lng: finalCoords.lng,
    });
    closeFullScreenMap();
  }

  const confirmedCoords = parseCoordinates(value.lat, value.lng);
  const hasConfirmed = confirmedCoords !== null && Boolean(value.address?.trim());
  const confirmedName = derivePrimaryNameFromValue(value) || 'Selected Pickup Location';
  const confirmedDistrict = findSriLankanDistrict(value.district, value.address);

  const mapModal =
    mapOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[1000] flex flex-col overflow-hidden bg-slate-100"
            style={{ height: '100dvh' }}
            role="dialog"
            aria-modal="true"
            aria-label="Select Pickup Location"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                if (searchOpen) {
                  setSearchOpen(false);
                } else {
                  closeFullScreenMap();
                }
              }
            }}
          >
            {/* Interactive Full-Screen Leaflet Map Canvas */}
            <div className="absolute inset-0 z-0">
              <div
                ref={mapContainerRef}
                data-testid="pickup-leaflet-map"
                className="h-full w-full"
                style={{ width: '100%', height: '100%' }}
                aria-label="Interactive pickup location map"
              />
            </div>

            {/* Floating Top PickMe-Style Search Bar */}
            <div
              ref={mapSearchContainerRef}
              className="pointer-events-auto relative z-[1010] mx-auto w-full max-w-2xl px-3 pt-3 sm:px-4 sm:pt-4"
            >
              <div className="flex items-center gap-2 rounded-2xl border border-solid border-slate-200 bg-white px-2.5 py-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={closeFullScreenMap}
                  aria-label="Close map"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent text-slate-700 transition hover:bg-slate-100"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <Search className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <div className="relative flex-1">
                  <input
                    ref={mapSearchInputRef}
                    id={mapSearchInputId}
                    type="text"
                    role="combobox"
                    aria-label="Search pickup location"
                    aria-expanded={searchOpen && searchResults.length > 0}
                    aria-controls={mapSearchListboxId}
                    aria-autocomplete="list"
                    autoComplete="off"
                    value={searchQuery}
                    onFocus={() => setSearchOpen(true)}
                    onKeyDown={handleSearchKeyDown}
                    onChange={(event) => {
                      const next = event.target.value;
                      setSearchQuery(next);
                      setSearchOpen(true);
                      if (next.trim().length < 2) {
                        cancelPendingSearch();
                        setSearchResults([]);
                        setSearchError('');
                        setHighlightedIndex(-1);
                      }
                    }}
                    placeholder={exactPlaceholder}
                    className="w-full border-0 bg-transparent py-2 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                  {searchLoading && (
                    <Loader2
                      aria-label="Searching locations"
                      className="absolute right-1.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-emerald-600"
                    />
                  )}
                  {!searchLoading && searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        cancelPendingSearch();
                        setSearchQuery('');
                        setSearchResults([]);
                        setSearchError('');
                        setHighlightedIndex(-1);
                        mapSearchInputRef.current?.focus();
                      }}
                      aria-label="Clear location search"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded border-0 bg-transparent p-0.5 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {searchError && (
                <div
                  role="alert"
                  className="mt-2 flex items-center gap-2 rounded-xl border border-solid border-amber-200 bg-amber-50/95 px-3.5 py-2 text-xs text-amber-800 shadow"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>{searchError}</span>
                </div>
              )}

              {gpsNotice && (
                <p className="m-0 mt-2 rounded-xl border border-solid border-slate-200 bg-white/95 px-3.5 py-2 text-xs text-slate-700 shadow">
                  {gpsNotice}
                </p>
              )}

              {searchOpen &&
                !searchLoading &&
                !searchError &&
                searchQuery.trim().length >= 2 &&
                searchResults.length === 0 && (
                  <div
                    role="status"
                    className="mt-2 rounded-2xl border border-solid border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xl"
                  >
                    No matching Sri Lankan locations found for &ldquo;{searchQuery.trim()}&rdquo;.
                    Try another landmark, road, or town, or click directly on the map.
                  </div>
                )}

              {searchOpen && searchResults.length > 0 && (
                <ul
                  id={mapSearchListboxId}
                  role="listbox"
                  aria-label="Location suggestions"
                  className="m-0 mt-2 max-h-64 w-full list-none overflow-auto rounded-2xl border border-solid border-slate-200 bg-white p-0 shadow-2xl"
                >
                  {searchResults.map((item, index) => {
                    const isHighlighted = index === highlightedIndex;
                    return (
                      <li
                        key={item.id}
                        role="option"
                        aria-selected={isHighlighted}
                        className="m-0 list-none border-0 border-b border-solid border-slate-100 p-0 last:border-b-0"
                      >
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseEnter={() => setHighlightedIndex(index)}
                          onClick={() => selectSearchResult(item)}
                          className={`flex w-full cursor-pointer items-start gap-3 border-0 px-4 py-3 text-left text-sm transition ${
                            isHighlighted
                              ? 'bg-emerald-50'
                              : 'bg-transparent hover:bg-emerald-50/70'
                          }`}
                        >
                          <MapPin
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="m-0 truncate font-semibold text-slate-900">
                              {item.locationName}
                            </p>
                            <p className="m-0 mt-0.5 line-clamp-2 text-xs text-slate-500">
                              {item.address}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Floating Map Zoom & GPS Controls */}
            <div className="pointer-events-auto fixed bottom-64 right-3 z-[1010] flex flex-col gap-2 sm:bottom-60 sm:right-6">
              <div className="flex flex-col overflow-hidden rounded-2xl border border-solid border-slate-200 bg-white shadow-lg">
                <button
                  type="button"
                  onClick={() => mapRef.current?.zoomIn()}
                  aria-label="Zoom in"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center border-0 border-b border-solid border-slate-100 bg-white text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => mapRef.current?.zoomOut()}
                  aria-label="Zoom out"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center border-0 bg-white text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                disabled={gpsLoading}
                onClick={moveToCurrentGPS}
                aria-label="Move to current GPS location"
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-solid border-slate-200 bg-white text-emerald-700 shadow-lg transition hover:bg-emerald-50 disabled:opacity-60"
              >
                {gpsLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Crosshair className="h-5 w-5" />
                )}
              </button>
            </div>

            {/* PickMe-Style Bottom Location Details Card & Confirmation */}
            <div
              data-testid="pickup-location-details-card"
              className="pointer-events-auto relative z-[1010] mx-auto mt-auto w-full max-w-2xl rounded-t-3xl border-0 border-t border-solid border-slate-200 bg-white px-4 pb-5 pt-3 shadow-[0_-8px_30px_rgba(0,0,0,0.16)] sm:px-6 sm:pb-6"
            >
              <div
                className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-300"
                aria-hidden="true"
              />

              {selectedPoint ? (
                <div className="mb-3.5 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                      {reverseLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <MapPin className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          data-testid="selected-location-name"
                          className="m-0 text-base font-bold text-slate-900"
                        >
                          {isDraggingMarker
                            ? 'Release pin to set pickup point…'
                            : selectedPoint.locationName}
                        </p>
                        {reverseLoading && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            Updating address…
                          </span>
                        )}
                      </div>
                      <p
                        data-testid="selected-location-address"
                        className="m-0 mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600"
                      >
                        {selectedPoint.address}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-solid border-slate-100 bg-slate-50/90 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        District
                      </span>
                      <span
                        data-testid="selected-location-district"
                        className="block truncate font-semibold text-slate-800"
                      >
                        {selectedPoint.district || '—'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Latitude
                      </span>
                      <span
                        data-testid="selected-location-lat"
                        className="block truncate font-mono font-semibold text-slate-800"
                      >
                        {selectedPoint.lat.toFixed(6)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Longitude
                      </span>
                      <span
                        data-testid="selected-location-lng"
                        className="block truncate font-mono font-semibold text-slate-800"
                      >
                        {selectedPoint.lng.toFixed(6)}
                      </span>
                    </div>
                  </div>

                  <p className="m-0 text-[11px] text-slate-500">
                    Drag the green marker or click anywhere on the map to fine-tune the exact pickup
                    point.
                  </p>
                </div>
              ) : (
                <div className="mb-3.5 flex items-start gap-3 py-1">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-sm font-bold text-slate-900">
                      Select a pickup location on the map
                    </p>
                    <p className="m-0 mt-0.5 text-xs text-slate-500">
                      Search for a Sri Lankan town, landmark, road, university, or business above,
                      or click anywhere on the map to drop the green pickup pin.
                    </p>
                  </div>
                </div>
              )}

              {mapActionError && (
                <p role="alert" className="m-0 mb-2.5 text-xs font-medium text-amber-700">
                  {mapActionError}
                </p>
              )}

              <button
                type="button"
                disabled={!selectedPoint || isDraggingMarker}
                onClick={handleConfirm}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-0 bg-emerald-700 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Check className="h-4 w-4" />
                {confirmLabel}
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="space-y-4">
      {/* Inline Nearest Town Autocomplete */}
      <div className="relative" ref={townContainerRef}>
        <label htmlFor={townInputId} className="mb-1.5 block text-sm font-medium text-slate-700">
          {townLabel} {required && <span className="text-red-500">*</span>}
        </label>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
          <input
            id={townInputId}
            type="text"
            role="combobox"
            aria-expanded={townOpen && townResults.length > 0}
            aria-controls={townListboxId}
            aria-autocomplete="list"
            autoComplete="off"
            value={townQuery}
            onFocus={() => setTownOpen(true)}
            onChange={(event) => {
              const next = event.target.value;
              setTownQuery(next);
              setTownOpen(true);
              if (next.trim().length < 2) {
                townRequestIdRef.current += 1;
                setTownLoading(false);
                setTownResults([]);
                setTownError('');
              }
              onChange({ ...value, nearestTown: next });
            }}
            placeholder={townPlaceholder}
            required={required}
            style={{ paddingLeft: '2.5rem', paddingRight: '2.5rem' }}
            className="w-full rounded-lg border border-solid border-slate-300 bg-white py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          {townLoading && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />
          )}
          {!townLoading && townQuery && (
            <button
              type="button"
              onClick={() => {
                townRequestIdRef.current += 1;
                setTownQuery('');
                setTownResults([]);
                setTownError('');
                setTownHintCoords(null);
                setTownHintSuggestion(null);
                onChange({ ...value, nearestTown: '' });
              }}
              aria-label="Clear nearest town"
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer border-0 bg-transparent p-0 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {townError && <p className="mt-1 text-xs text-amber-700">{townError}</p>}
        {townOpen &&
          !townLoading &&
          townQuery.trim().length >= 2 &&
          townResults.length === 0 &&
          !townError && (
            <div className="absolute z-30 mt-1 w-full rounded-lg border border-solid border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-500 shadow-lg">
              No matching Sri Lankan towns found.
            </div>
          )}
        {townOpen && townResults.length > 0 && (
          <ul
            id={townListboxId}
            role="listbox"
            className="absolute z-30 m-0 mt-1 max-h-56 w-full list-none overflow-auto rounded-lg border border-solid border-slate-200 bg-white p-0 shadow-lg"
          >
            {townResults.map((item) => (
              <li key={item.id} role="option" aria-selected={false} className="m-0 list-none p-0">
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectTown(item)}
                  className="flex w-full cursor-pointer items-start gap-2.5 border-0 bg-transparent px-3 py-2 text-left text-sm hover:bg-emerald-50"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="line-clamp-2 text-slate-700">
                    <strong className="font-medium text-slate-900">{item.locationName}</strong>
                    <span className="ml-1 text-xs text-slate-500">{item.address}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Inline Pickup Location Summary / Button */}
      <div>
        <span className="mb-1.5 block text-sm font-medium text-slate-700">
          {exactLabel} {required && <span className="text-red-500">*</span>}
        </span>

        {hasConfirmed && confirmedCoords ? (
          <div
            data-testid="confirmed-pickup-summary"
            className="flex flex-col gap-3 rounded-xl border border-solid border-emerald-200 bg-emerald-50/50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="min-w-0 space-y-0.5">
                <p className="m-0 truncate text-sm font-semibold text-slate-900">{confirmedName}</p>
                <p className="m-0 line-clamp-2 text-xs text-slate-600">{value.address}</p>
                <p className="m-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-medium text-slate-500">
                  {confirmedDistrict ? <span>{confirmedDistrict} District</span> : null}
                  <span className="font-mono">
                    {confirmedCoords.lat.toFixed(6)}, {confirmedCoords.lng.toFixed(6)}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openFullScreenMap}
              className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-solid border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Location
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={openFullScreenMap}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-400 bg-emerald-50/40 px-4 py-3 text-sm font-semibold text-emerald-800 transition hover:border-emerald-600 hover:bg-emerald-50"
          >
            <MapPin className="h-4 w-4" />
            {selectButtonLabel}
          </button>
        )}
      </div>

      {mapModal}
    </div>
  );
}
