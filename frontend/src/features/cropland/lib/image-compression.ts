import { MAX_PHOTO_BYTES } from '../schemas';

const SUPPORTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB safety guard before client resize

export type PreparedLeafPhoto = {
  dataUrl: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  wasCompressed: boolean;
};

export function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const base64Part = dataUrl.slice(comma + 1);
  const padding = base64Part.endsWith('==') ? 2 : base64Part.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64Part.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Selected image could not be decoded for resizing.'));
    img.src = src;
  });
}

/**
 * Validates file type and compresses/resizes large mobile photos onto a canvas
 * so they fit cleanly under the backend's 350 KB limit while preserving leaf detail.
 */
export async function prepareLeafPhotoForUpload(
  file: File,
  maxBytes = MAX_PHOTO_BYTES,
): Promise<PreparedLeafPhoto> {
  if (!SUPPORTED_MIME_TYPES.has(file.type)) {
    throw new Error('Please select a JPEG, PNG, or WebP leaf image.');
  }
  if (file.size < 16) {
    throw new Error('Selected photo is too small to be a valid image.');
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('Selected photo is larger than 15 MB. Please choose a smaller image.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const rawBytes = estimateDataUrlBytes(rawDataUrl);
  if (rawBytes <= maxBytes) {
    return {
      dataUrl: rawDataUrl,
      mimeType: file.type,
      originalBytes: file.size,
      compressedBytes: rawBytes,
      wasCompressed: false,
    };
  }

  if (typeof document === 'undefined') {
    throw new Error(
      `Leaf photo must be ${Math.round(maxBytes / 1024)} KB or smaller for diagnostic upload.`,
    );
  }

  const img = await loadImage(rawDataUrl);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (naturalW <= 0 || naturalH <= 0) {
    throw new Error('Unable to read image dimensions for compression.');
  }

  const dimensionCaps = [1280, 960, 720, 540];
  const qualitySteps = [0.86, 0.78, 0.7, 0.62, 0.52, 0.42];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(
      `Browser cannot resize this photo automatically. Please upload an image under ${Math.round(maxBytes / 1024)} KB.`,
    );
  }

  for (const maxDim of dimensionCaps) {
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    canvas.width = Math.max(1, Math.round(naturalW * scale));
    canvas.height = Math.max(1, Math.round(naturalH * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const quality of qualitySteps) {
      const encoded = canvas.toDataURL('image/jpeg', quality);
      const bytes = estimateDataUrlBytes(encoded);
      if (bytes >= 16 && bytes <= maxBytes) {
        return {
          dataUrl: encoded,
          mimeType: 'image/jpeg',
          originalBytes: file.size,
          compressedBytes: bytes,
          wasCompressed: true,
        };
      }
    }
  }

  throw new Error(
    `Could not compress leaf photo below ${Math.round(maxBytes / 1024)} KB. Please crop or choose a smaller image.`,
  );
}
