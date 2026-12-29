import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LocationPicker,
  normalizeAndDeduplicateResults,
  type LocationValue,
  type NominatimResult,
} from '@/features/market/shared/components/location-picker';

function ControlledLocationPicker({
  initialValue = {
    locationName: '',
    nearestTown: '',
    address: '',
    district: '',
    lat: null,
    lng: null,
  },
  onConfirmed,
}: {
  initialValue?: LocationValue;
  onConfirmed?: (val: LocationValue) => void;
}) {
  const [val, setVal] = useState<LocationValue>(initialValue);
  return (
    <LocationPicker
      required
      value={val}
      onChange={(next) => {
        setVal(next);
        onConfirmed?.(next);
      }}
      townLabel="Nearest Town"
      townPlaceholder="Search your nearest town"
      exactLabel="Pickup Location"
      exactPlaceholder="Search for a location"
      selectButtonLabel="Select Pickup Location"
      confirmLabel="Confirm Pickup Location"
    />
  );
}

const moratuwaResult: NominatimResult = {
  place_id: 1001,
  name: 'University of Moratuwa',
  display_name:
    'University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
  lat: '6.795128',
  lon: '79.900867',
  address: {
    university: 'University of Moratuwa',
    road: 'Bandaranayake Mawatha',
    suburb: 'Katubedda',
    town: 'Moratuwa',
    state_district: 'Colombo District',
    state: 'Western Province',
    country_code: 'lk',
  },
};

const moratuwaDuplicateWayResult: NominatimResult = {
  place_id: 1002,
  name: 'University of Moratuwa',
  display_name:
    'University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
  lat: '6.795095',
  lon: '79.900902',
  address: {
    building: 'University of Moratuwa',
    town: 'Moratuwa',
    state_district: 'Colombo District',
    country_code: 'lk',
  },
};

const moratuwaAdjacentCampusPolygonResult: NominatimResult = {
  place_id: 254339624,
  name: 'University of Moratuwa',
  display_name:
    'University of Moratuwa, Molpe, Moratuwa, Colombo District, Western Province, 10300, Sri Lanka',
  lat: '6.798284',
  lon: '79.902060',
  address: {
    university: 'University of Moratuwa',
    suburb: 'Molpe',
    town: 'Moratuwa',
    state_district: 'Colombo District',
    postcode: '10300',
    country_code: 'lk',
  },
};

const dambullaResult: NominatimResult = {
  place_id: 2001,
  name: 'Dambulla Dedicated Economic Centre',
  display_name:
    'Dambulla Dedicated Economic Centre, Kurunegala Road, Dambulla, Matale District, Central Province, 21100, Sri Lanka',
  lat: '7.874215',
  lon: '80.651123',
  address: {
    amenity: 'Dambulla Dedicated Economic Centre',
    road: 'Kurunegala Road',
    town: 'Dambulla',
    state_district: 'Matale District',
    state: 'Central Province',
    country_code: 'lk',
  },
};

describe('LocationPicker PickMe-style pickup map selection', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deduplicates duplicate OSM entries and filters invalid or non-Sri-Lankan coordinates', () => {
    const cleaned = normalizeAndDeduplicateResults([
      moratuwaResult,
      moratuwaDuplicateWayResult,
      moratuwaAdjacentCampusPolygonResult,
      {
        place_id: 3001,
        name: 'Broken Coords Place',
        display_name: 'Broken Coords Place, Colombo',
        lat: 'not-a-number',
        lon: '79.86',
      },
      {
        place_id: 3002,
        name: 'Out of Range Place',
        display_name: 'Out of Range Place',
        lat: '115.0',
        lon: '79.86',
      },
      {
        place_id: 3003,
        name: 'Foreign Place',
        display_name: 'Foreign Place, India',
        lat: '13.0827',
        lon: '80.2707',
        address: { country_code: 'in' },
      },
    ]);

    expect(cleaned).toHaveLength(1);
    expect(cleaned[0]).toMatchObject({
      locationName: 'University of Moratuwa',
      town: 'Moratuwa',
      district: 'Colombo',
      lat: 6.795128,
      lng: 79.900867,
    });
  });

  it('moves map, zooms in, drops single green marker on search selection, and replaces marker on second search', async () => {
    const user = userEvent.setup();
    const confirmedUpdates: LocationValue[] = [];

    fetchMock.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('/search') && url.includes('University')) {
        return Promise.resolve(
          new Response(JSON.stringify([moratuwaResult, moratuwaDuplicateWayResult]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/search') && url.includes('Dambulla')) {
        return Promise.resolve(
          new Response(JSON.stringify([dambullaResult]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });

    render(<ControlledLocationPicker onConfirmed={(val) => confirmedUpdates.push(val)} />);

    await user.click(screen.getByRole('button', { name: 'Select Pickup Location' }));
    const mapDialog = await screen.findByRole('dialog', { name: 'Select Pickup Location' });
    const mapEl = within(mapDialog).getByTestId('pickup-leaflet-map');

    await waitFor(() => {
      expect(mapEl.__agritechPickupMap).toBeDefined();
    });

    // No marker dropped on unrelated Sri Lanka center initially
    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toBeNull();
    expect(
      within(mapDialog).getByRole('button', { name: 'Confirm Pickup Location' }),
    ).toBeDisabled();

    // Search for "University of Moratuwa"
    const searchInput = within(mapDialog).getByRole('combobox', {
      name: 'Search pickup location',
    });
    await user.type(searchInput, 'University of Moratuwa');

    const listbox = await within(mapDialog).findByRole('listbox', {
      name: 'Location suggestions',
    });
    const options = within(listbox).getAllByRole('option');
    // Duplicate result must be filtered out
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('University of Moratuwa');
    expect(options[0]).toHaveTextContent('Bandaranayake Mawatha, Katubedda, Moratuwa');

    // Select "University of Moratuwa"
    await user.click(within(options[0]!).getByRole('button'));

    // Map automatically moves & zooms to University of Moratuwa and drops green marker at exact coordinates
    expect(mapEl.__agritechPickupMap!.getCenter()).toEqual({
      lat: 6.795128,
      lng: 79.900867,
    });
    expect(mapEl.__agritechPickupMap!.getZoom()).toBe(16);
    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 6.795128,
      lng: 79.900867,
    });
    expect(within(mapDialog).getAllByTestId('pickup-map-marker')).toHaveLength(1);

    // Location Details Card dynamically shows Location Name, Full Address, District, Latitude, and Longitude
    expect(within(mapDialog).getByTestId('selected-location-name')).toHaveTextContent(
      'University of Moratuwa',
    );
    expect(within(mapDialog).getByTestId('selected-location-address')).toHaveTextContent(
      'University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa',
    );
    expect(within(mapDialog).getByTestId('selected-location-district')).toHaveTextContent(
      'Colombo',
    );
    expect(within(mapDialog).getByTestId('selected-location-lat')).toHaveTextContent('6.795128');
    expect(within(mapDialog).getByTestId('selected-location-lng')).toHaveTextContent('79.900867');

    // Search for a second location and verify previous marker is removed and replaced
    await user.click(within(mapDialog).getByRole('button', { name: 'Clear location search' }));
    await user.type(searchInput, 'Dambulla');

    const secondListbox = await within(mapDialog).findByRole('listbox', {
      name: 'Location suggestions',
    });
    await user.click(within(secondListbox).getByRole('button'));

    expect(within(mapDialog).getAllByTestId('pickup-map-marker')).toHaveLength(1);
    expect(mapEl.__agritechPickupMap!.getCenter()).toEqual({
      lat: 7.874215,
      lng: 80.651123,
    });
    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 7.874215,
      lng: 80.651123,
    });
    expect(within(mapDialog).getByTestId('selected-location-name')).toHaveTextContent(
      'Dambulla Dedicated Economic Centre',
    );
    expect(within(mapDialog).getByTestId('selected-location-district')).toHaveTextContent('Matale');
    expect(within(mapDialog).getByTestId('selected-location-lat')).toHaveTextContent('7.874215');
    expect(within(mapDialog).getByTestId('selected-location-lng')).toHaveTextContent('80.651123');
  });

  it('supports clicking anywhere on the map and dragging the green marker to update coordinates and address', async () => {
    const user = userEvent.setup();
    let latestConfirmed: LocationValue | null = null;

    fetchMock.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('/reverse') && url.includes('lat=6.795128')) {
        return Promise.resolve(
          new Response(JSON.stringify(moratuwaResult), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/reverse') && url.includes('lat=6.79645')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              place_id: 1099,
              name: 'University of Moratuwa Main Gate',
              display_name:
                'University of Moratuwa Main Gate, Katubedda Junction, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
              lat: '6.79645',
              lon: '79.90175',
              address: {
                amenity: 'University of Moratuwa Main Gate',
                road: 'Bandaranayake Mawatha',
                town: 'Moratuwa',
                state_district: 'Colombo District',
                country_code: 'lk',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });

    render(<ControlledLocationPicker onConfirmed={(val) => (latestConfirmed = val)} />);

    await user.click(screen.getByRole('button', { name: 'Select Pickup Location' }));
    const mapDialog = await screen.findByRole('dialog', { name: 'Select Pickup Location' });
    const mapEl = within(mapDialog).getByTestId('pickup-leaflet-map');

    await waitFor(() => {
      expect(mapEl.__agritechPickupMap).toBeDefined();
    });

    // 1. Click directly on the map
    act(() => {
      mapEl.__agritechPickupMap!.simulateMapClick(6.795128, 79.900867);
    });

    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 6.795128,
      lng: 79.900867,
    });
    expect(within(mapDialog).getByTestId('selected-location-lat')).toHaveTextContent('6.795128');
    expect(within(mapDialog).getByTestId('selected-location-lng')).toHaveTextContent('79.900867');

    await waitFor(() => {
      expect(within(mapDialog).getByTestId('selected-location-name')).toHaveTextContent(
        'University of Moratuwa',
      );
    });

    // 2. Drag the green marker to adjust the exact pickup spot
    act(() => {
      mapEl.__agritechPickupMap!.simulateMarkerDrag(6.79645, 79.90175);
    });

    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 6.79645,
      lng: 79.90175,
    });
    expect(within(mapDialog).getByTestId('selected-location-lat')).toHaveTextContent('6.796450');
    expect(within(mapDialog).getByTestId('selected-location-lng')).toHaveTextContent('79.901750');

    await waitFor(() => {
      expect(within(mapDialog).getByTestId('selected-location-name')).toHaveTextContent(
        'University of Moratuwa Main Gate',
      );
    });

    // 3. Confirm Pickup Location saves exact final marker coordinates and address
    await user.click(within(mapDialog).getByRole('button', { name: 'Confirm Pickup Location' }));

    expect(
      screen.queryByRole('dialog', { name: 'Select Pickup Location' }),
    ).not.toBeInTheDocument();
    expect(latestConfirmed).toEqual({
      locationName: 'University of Moratuwa Main Gate',
      nearestTown: 'Moratuwa',
      address:
        'University of Moratuwa Main Gate, Katubedda Junction, Moratuwa, Colombo District, Western Province, 10400, Sri Lanka',
      district: 'Colombo',
      lat: 6.79645,
      lng: 79.90175,
    });

    const summary = screen.getByTestId('confirmed-pickup-summary');
    expect(summary).toHaveTextContent('University of Moratuwa Main Gate');
    expect(summary).toHaveTextContent('Colombo District');
    expect(summary).toHaveTextContent('6.796450, 79.901750');
  });

  it('prevents outdated search responses from overriding newer search results and handles no-results and API errors', async () => {
    const user = userEvent.setup();
    let resolveStaleQuery: ((res: Response) => void) | null = null;

    fetchMock.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('q=StaleQuery')) {
        return new Promise<Response>((resolve) => {
          resolveStaleQuery = resolve;
        });
      }
      if (url.includes('q=University')) {
        return Promise.resolve(
          new Response(JSON.stringify([moratuwaResult]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('q=UnknownPlaceXYZ')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('q=FailAPI')) {
        return Promise.resolve(new Response('Service Unavailable', { status: 503 }));
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });

    render(<ControlledLocationPicker />);
    await user.click(screen.getByRole('button', { name: 'Select Pickup Location' }));
    const mapDialog = await screen.findByRole('dialog', { name: 'Select Pickup Location' });
    const searchInput = within(mapDialog).getByRole('combobox', {
      name: 'Search pickup location',
    });

    // Trigger first slow request
    await user.type(searchInput, 'StaleQuery');
    await waitFor(() => {
      expect(resolveStaleQuery).not.toBeNull();
    });

    // Immediately replace with newer query
    await user.clear(searchInput);
    await user.type(searchInput, 'University');

    const listbox = await within(mapDialog).findByRole('listbox', {
      name: 'Location suggestions',
    });
    expect(listbox).toHaveTextContent('University of Moratuwa');

    // Resolve outdated request late — must NOT override "University of Moratuwa"
    await act(async () => {
      resolveStaleQuery!(
        new Response(JSON.stringify([dambullaResult]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    expect(
      within(mapDialog).getByRole('listbox', { name: 'Location suggestions' }),
    ).toHaveTextContent('University of Moratuwa');
    expect(
      within(mapDialog).getByRole('listbox', { name: 'Location suggestions' }),
    ).not.toHaveTextContent('Dambulla');

    // Test empty / no-results state
    await user.clear(searchInput);
    await user.type(searchInput, 'UnknownPlaceXYZ');
    expect(
      await within(mapDialog).findByText(/No matching Sri Lankan locations found/i),
    ).toBeInTheDocument();

    // Test API failure state
    await user.clear(searchInput);
    await user.type(searchInput, 'FailAPI');
    expect(await within(mapDialog).findByRole('alert')).toHaveTextContent(
      /Location search is temporarily unavailable/i,
    );
  });

  it('automatically centers map and drops green marker when a place was selected in inline Nearest Town autocomplete', async () => {
    const user = userEvent.setup();

    fetchMock.mockImplementation((input: string | URL) => {
      const url = String(input);
      if (url.includes('/search') && url.includes('Moratuwa')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([moratuwaResult, moratuwaAdjacentCampusPolygonResult]),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });

    render(<ControlledLocationPicker />);

    const townInput = screen.getByRole('combobox', { name: /Nearest Town/i });
    await user.type(townInput, 'University of Moratuwa');

    const townListbox = await screen.findByRole('listbox');
    const townOptions = within(townListbox).getAllByRole('option');
    expect(townOptions).toHaveLength(1);
    await user.click(within(townOptions[0]!).getByRole('button'));

    await user.click(screen.getByRole('button', { name: 'Select Pickup Location' }));
    const mapDialog = await screen.findByRole('dialog', { name: 'Select Pickup Location' });
    const mapEl = within(mapDialog).getByTestId('pickup-leaflet-map');

    await waitFor(() => {
      expect(mapEl.__agritechPickupMap).toBeDefined();
    });

    expect(mapEl.__agritechPickupMap!.getCenter()).toEqual({
      lat: 6.795128,
      lng: 79.900867,
    });
    expect(mapEl.__agritechPickupMap!.getMarkerLatLng()).toEqual({
      lat: 6.795128,
      lng: 79.900867,
    });
    expect(within(mapDialog).getByTestId('selected-location-name')).toHaveTextContent(
      'University of Moratuwa',
    );
    expect(within(mapDialog).getByTestId('selected-location-district')).toHaveTextContent(
      'Colombo',
    );
  });
});
