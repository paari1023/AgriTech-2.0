import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  diagnosticBadgeVariant,
  formatExtentUnit,
  formatExtentWithUnit,
  formatPersonContact,
  resolveUserRegionLabel,
} from '@/features/cropland/lib/format';
import {
  estimateDataUrlBytes,
  prepareLeafPhotoForUpload,
} from '@/features/cropland/lib/image-compression';
import type { CroplandWorkspaceSnapshot } from '@/types/cropland';

const USER_ID = '10000000-0000-4000-8000-000000000801';
const OTHER_ID = '10000000-0000-4000-8000-000000000802';

function makeBaseSnapshot(): CroplandWorkspaceSnapshot {
  return {
    regions: [
      {
        id: 'reg-anuradhapura',
        regionName: 'Anuradhapura',
        season: 'Maha',
        phLevel: 6.4,
        nutrientProfile: {},
        avgYieldKgPerAcre: 2100,
        localDemandQtyKg: 40000,
        agroEcologicalZone: 'Dry Zone',
        climateSummary: 'Dry zone.',
      },
      {
        id: 'reg-kandy',
        regionName: 'Kandy',
        season: 'Yala',
        phLevel: 6.1,
        nutrientProfile: {},
        avgYieldKgPerAcre: 1850,
        localDemandQtyKg: 35000,
        agroEcologicalZone: 'Mid Country Wet Zone',
        climateSummary: 'Wet zone.',
      },
    ],
    cropProfiles: [],
    plots: [
      {
        id: 'plot-kandy',
        ownerId: USER_ID,
        regionId: 'reg-kandy',
        regionName: 'Kandy',
        title: 'Peradeniya Terrace',
        parcelReference: 'KDY-01',
        deedReference: 'LR-KDY-01',
        locationAddress: 'Peradeniya, Kandy',
        extent: 1.75,
        extentUnit: 'hectares',
        soilType: 'loamy',
        irrigationSource: 'rainfed',
        description: '',
        ownershipStatus: 'verified',
        ownershipNotes: '',
        suitabilityStatus: 'approved',
        suitabilityNotes: '',
        verificationStatus: 'verified',
        availability: true,
        leaseRateLkr: 55000,
        minLeaseMonths: 4,
        maxLeaseMonths: 12,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    marketPlots: [],
    agreements: [],
    plans: [],
    crops: [],
    alerts: [],
  };
}

describe('cropland formatting & region helpers', () => {
  it('formats acres, hectares, and perches accurately', () => {
    expect(formatExtentUnit('acres')).toBe('Acres');
    expect(formatExtentUnit('hectares')).toBe('Hectares');
    expect(formatExtentUnit('perches')).toBe('Perches');
    expect(formatExtentWithUnit(2.5, 'hectares')).toBe('2.5 Hectares');
    expect(formatExtentWithUnit(40, 'perches')).toBe('40 Perches');
    expect(formatExtentWithUnit(1, 'acres')).toBe('1 Acres');
  });

  it('resolves the user actual region instead of always picking regions[0]', () => {
    const snapshot = makeBaseSnapshot();
    expect(resolveUserRegionLabel(snapshot, USER_ID, 'landowner')).toBe('Kandy · Yala');
    expect(resolveUserRegionLabel(snapshot, OTHER_ID, 'farmer')).toBe('Anuradhapura · Maha');
  });

  it('formats person contacts without exposing UUIDs', () => {
    expect(formatPersonContact('Kamal Silva', '+94 77 123 4567', 'Verified Farmer')).toBe(
      'Kamal Silva · +94 77 123 4567',
    );
    expect(formatPersonContact('Kamal Silva', undefined, 'Verified Farmer')).toBe('Kamal Silva');
    expect(formatPersonContact(undefined, undefined, 'Verified Farmer')).toBe('Verified Farmer');
  });

  it('maps diagnostic severities to appropriate Badge variants', () => {
    expect(diagnosticBadgeVariant('healthy', 'none')).toBe('success');
    expect(diagnosticBadgeVariant('nutrient_deficiency', 'low')).toBe('warning');
    expect(diagnosticBadgeVariant('pest_damage', 'moderate')).toBe('warning');
    expect(diagnosticBadgeVariant('fungal_blight', 'high')).toBe('danger');
    expect(diagnosticBadgeVariant('fungal_blight', 'critical')).toBe('danger');
  });
});

describe('AI leaf photo validation and compression', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unsupported file types before upload', async () => {
    const pdfFile = new File(['%PDF-1.4 sample'], 'notes.pdf', { type: 'application/pdf' });
    await expect(prepareLeafPhotoForUpload(pdfFile)).rejects.toThrow(
      /Please select a JPEG, PNG, or WebP leaf image/i,
    );
  });

  it('rejects files larger than 15 MB', async () => {
    const huge = new File([new Uint8Array(64)], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(huge, 'size', { value: 16 * 1024 * 1024 });
    await expect(prepareLeafPhotoForUpload(huge)).rejects.toThrow(/15 MB/i);
  });

  it('passes through valid small JPEG files without unnecessary compression', async () => {
    const smallBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array(128).fill(0x2a)]);
    const file = new File([smallBytes], 'leaf-small.jpg', { type: 'image/jpeg' });
    const result = await prepareLeafPhotoForUpload(file);

    expect(result.wasCompressed).toBe(false);
    expect(result.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(estimateDataUrlBytes(result.dataUrl)).toBe(smallBytes.length);
  });

  it('resizes and compresses oversized mobile photos to fit under the 350 KB upload cap', async () => {
    const largePayload = new Uint8Array(420 * 1024);
    largePayload.set([0xff, 0xd8, 0xff, 0xe0], 0);
    const largeFile = new File([largePayload], 'mobile-leaf.jpg', { type: 'image/jpeg' });

    const fakeCompactDataUrl = `data:image/jpeg;base64,${btoa('compact-jpeg-bytes-for-ai-scan')}`;
    const drawImage = vi.fn();
    const clearRect = vi.fn();
    const mockCtx = {
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      clearRect,
      drawImage,
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(fakeCompactDataUrl);

    class MockImage {
      naturalWidth = 4032;
      naturalHeight = 3024;
      width = 4032;
      height = 3024;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    const result = await prepareLeafPhotoForUpload(largeFile, 350 * 1024);
    expect(result.wasCompressed).toBe(true);
    expect(result.compressedBytes).toBeLessThanOrEqual(350 * 1024);
    expect(result.originalBytes).toBe(largePayload.length);
    expect(drawImage).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
