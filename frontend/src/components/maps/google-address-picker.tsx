'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { loadGoogleMapsScript } from '@/lib/google-maps-loader';

const SRI_LANKA_BOUNDS = { north: 9.9, south: 5.8, west: 79.4, east: 82.0 };
const GOOGLE_MAP_ID = '7ca47484e4ebcc91a69b3aef';

export type SharedLocationValue = {
  address: string;
  placeId?: string;
  lat?: number;
  lng?: number;
  fetchedAt?: string;
};

type Suggestion = {
  placeId: string;
  description: string;
  mainText?: string;
  secondaryText?: string;
};

export type GoogleAddressPickerProps = {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  required?: boolean;
  showMapPin?: boolean;
  onChange: (next: SharedLocationValue) => void;
};

function makeSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Shared Google Maps address search & pin-drop component usable by any module
 * (logistics, marketplace, storage, and the upcoming checkout page).
 *
 * - Calls the Go backend only (`/api/maps/autocomplete` and `/api/maps/place-details`).
 * - Starts at 3 letters, waits 400 ms, cancels stale requests.
 * - Uses classic `google.maps.Marker` (no Map ID required).
 * - Typing an address manually ALWAYS works when Google is unavailable or quota is reached.
 */
export function GoogleAddressPicker({
  id,
  label,
  value,
  placeholder = 'Start typing an address in Sri Lanka...',
  required,
  showMapPin = true,
  onChange,
}: GoogleAddressPickerProps) {
  const listboxId = useId();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [unavailable, setUnavailable] = useState(false);
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  const sessionTokenRef = useRef<string>(makeSessionToken());
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!showMapPin || !showMap || !mapContainerRef.current) return;
    let cancelled = false;
    const center = selectedCoords ?? { lat: 7.8731, lng: 80.7718 };
    const zoom = selectedCoords ? 15 : 8;

    void loadGoogleMapsScript()
      .then((maps) => {
        if (cancelled || !mapContainerRef.current) return;
        if (!maps) {
          setMapFailed(true);
          return;
        }
        setMapFailed(false);
        const map = new maps.Map(mapContainerRef.current, {
          center,
          zoom,
          mapId: GOOGLE_MAP_ID,
          restriction: {
            latLngBounds: SRI_LANKA_BOUNDS,
            strictBounds: false,
          },
          streetViewControl: false,
          mapTypeControl: false,
        });
        const marker = new maps.Marker({
          map,
          position: center,
          draggable: true,
          title: label,
        });
        marker.addListener('dragend', () => {
          const pos = marker.getPosition();
          if (!pos) return;
          const next = { lat: pos.lat(), lng: pos.lng() };
          setSelectedCoords(next);
          void fetch('/api/maps/geocode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lat: next.lat, lng: next.lng }),
          })
            .then(async (res) => {
              if (!res.ok) {
                onChange({
                  address: value,
                  lat: next.lat,
                  lng: next.lng,
                  fetchedAt: new Date().toISOString(),
                });
                return;
              }
              const data = (await res.json()) as {
                formattedAddress?: string;
                placeId?: string;
                fetchedAt?: string;
              };
              onChange({
                address: data.formattedAddress || value,
                placeId: data.placeId,
                lat: next.lat,
                lng: next.lng,
                fetchedAt: data.fetchedAt || new Date().toISOString(),
              });
            })
            .catch(() => {
              onChange({
                address: value,
                lat: next.lat,
                lng: next.lng,
                fetchedAt: new Date().toISOString(),
              });
            });
        });
      })
      .catch(() => {
        if (!cancelled) setMapFailed(true);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMapPin, showMap, selectedCoords?.lat, selectedCoords?.lng]);

  function handleInputChange(nextText: string) {
    onChange({ address: nextText });
    setActiveIndex(-1);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();

    const trimmed = nextText.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    debounceRef.current = setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      setSearching(true);

      void fetch('/api/maps/autocomplete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: trimmed, sessionToken: sessionTokenRef.current }),
        signal: controller.signal,
      })
        .then(async (res) => {
          setSearching(false);
          if (!res.ok) {
            setUnavailable(true);
            setSuggestions([]);
            setOpen(false);
            return;
          }
          const data = (await res.json()) as { suggestions?: Suggestion[] };
          setUnavailable(false);
          setSuggestions(data.suggestions ?? []);
          setOpen((data.suggestions ?? []).length > 0);
        })
        .catch((err: unknown) => {
          setSearching(false);
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setUnavailable(true);
          setSuggestions([]);
          setOpen(false);
        });
    }, 400);
  }

  async function handleSelect(suggestion: Suggestion) {
    setOpen(false);
    setSuggestions([]);
    setActiveIndex(-1);
    onChange({ address: suggestion.description, placeId: suggestion.placeId });

    try {
      const res = await fetch('/api/maps/place-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          placeId: suggestion.placeId,
          sessionToken: sessionTokenRef.current,
        }),
      });
      sessionTokenRef.current = makeSessionToken();

      if (!res.ok) {
        setUnavailable(true);
        return;
      }
      const details = (await res.json()) as {
        placeId: string;
        formattedAddress: string;
        location: { lat: number; lng: number };
        fetchedAt: string;
      };
      setSelectedCoords(details.location);
      onChange({
        address: details.formattedAddress || suggestion.description,
        placeId: details.placeId,
        lat: details.location.lat,
        lng: details.location.lng,
        fetchedAt: details.fetchedAt,
      });
    } catch {
      setUnavailable(true);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      const picked = suggestions[activeIndex];
      if (picked) void handleSelect(picked);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <label htmlFor={id} style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
        required={required}
        value={value}
        placeholder={placeholder}
        onChange={(e) => handleInputChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
      />
      {open && suggestions.length > 0 ? (
        <ul
          id={listboxId}
          role="listbox"
          style={{
            position: 'absolute',
            zIndex: 40,
            left: 0,
            right: 0,
            margin: '4px 0 0',
            padding: 0,
            listStyle: 'none',
            background: '#fff',
            border: '1px solid #cbd5e1',
            borderRadius: 6,
            maxHeight: 220,
            overflowY: 'auto',
          }}
        >
          {suggestions.map((s, idx) => (
            <li
              key={s.placeId}
              id={`${listboxId}-${idx}`}
              role="option"
              aria-selected={idx === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                void handleSelect(s);
              }}
              style={{
                padding: '8px 10px',
                cursor: 'pointer',
                background: idx === activeIndex ? '#eef6ee' : '#fff',
                fontSize: 13,
              }}
            >
              {s.description}
            </li>
          ))}
        </ul>
      ) : null}
      {searching ? (
        <p style={{ margin: '4px 0 0', fontSize: 12, color: '#4d6552' }}>Searching addresses...</p>
      ) : null}
      {unavailable ? (
        <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
          Address search unavailable — you can still type the address manually or select on the map.
        </p>
      ) : null}
      {showMapPin ? (
        <div style={{ marginTop: 8 }}>
          <button
            type="button"
            onClick={() => setShowMap((prev) => !prev)}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid #2e7d32',
              background: showMap ? '#eef6ee' : '#fff',
              color: '#2e7d32',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {showMap ? 'Hide Map' : 'Search & Drop Pin on Map'}
          </button>
          {selectedCoords && value ? (
            <span style={{ marginLeft: 10, fontSize: 12, color: '#4d6552' }}>
              Selected: {value}
            </span>
          ) : null}
        </div>
      ) : null}
      {showMapPin && showMap && !mapFailed ? (
        <div
          ref={mapContainerRef}
          aria-label={`Adjust pin for ${label}`}
          style={{
            marginTop: 8,
            height: 240,
            width: '100%',
            borderRadius: 8,
            overflow: 'hidden',
            border: '1px solid #cbd5e1',
            background: '#eef2ee',
          }}
        />
      ) : null}
      {showMapPin && showMap && mapFailed ? (
        <p style={{ margin: '8px 0 0', fontSize: 12.5, color: '#b45309' }}>
          Interactive map could not load. Please check that NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is
          set and allowed for http://localhost:3000/*, or type your address manually above.
        </p>
      ) : null}
    </div>
  );
}
