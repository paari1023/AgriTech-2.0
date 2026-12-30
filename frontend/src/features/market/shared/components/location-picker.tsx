'use client';

import { SRI_LANKAN_DISTRICTS } from '@/features/market/shared/types';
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


import { GoogleAddressPicker, type SharedLocationValue } from '@/components/maps/google-address-picker';

export type MapTestHandle = {
  selectPoint: (lat: number, lng: number) => void;
  hasMarker: () => boolean;
  getMarkerLatLng: () => { lat: number; lng: number } | null;
  simulateMapClick: (lat: number, lng: number) => void;
  simulateMarkerDrag: (lat: number, lng: number) => void;
  getCenter: () => { lat: number; lng: number };
  getZoom: () => number;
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
  required = false,
}: LocationPickerProps) {
  function handleAddressChange(next: SharedLocationValue) {
    const district =
      findSriLankanDistrict(next.address, value.nearestTown, value.district) || value.district;
    onChange({
      ...value,
      address: next.address,
      district,
      lat: typeof next.lat === 'number' ? next.lat : value.lat,
      lng: typeof next.lng === 'number' ? next.lng : value.lng,
    });
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div>
        <label style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>{townLabel}</label>
        <input
          type="text"
          value={value.nearestTown}
          placeholder={townPlaceholder}
          required={required}
          onChange={(e) => onChange({ ...value, nearestTown: e.target.value })}
          style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
        />
      </div>
      <GoogleAddressPicker
        id="market-location-picker-address"
        label={exactLabel}
        value={value.address}
        placeholder={exactPlaceholder}
        required={required}
        showMapPin
        onChange={handleAddressChange}
      />
    </div>
  );
}
