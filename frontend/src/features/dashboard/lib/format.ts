export function money(value: number | string | null | undefined): string {
  return (
    'LKR ' +
    Number(value || 0).toLocaleString('en-LK', {
      maximumFractionDigits: 2,
    })
  );
}

export function date(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const parsed = new Date(value.length <= 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return 'Not set';
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function localDateTime(value: string | null | undefined): string {
  if (!value) return 'Not received';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Not received';
  return parsed.toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function pickupDate(value: string | null | undefined): string {
  if (!value) return 'Not set';
  const parsed = new Date(`${value}+05:30`);
  if (Number.isNaN(parsed.getTime())) return 'Not set';
  return parsed.toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function tonnes(kg: number): string {
  return (
    Number(kg / 1000).toLocaleString('en-LK', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 6,
    }) + ' t'
  );
}

export function todayInColombo(): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en', {
      timeZone: 'Asia/Colombo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formValues(form: HTMLFormElement): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of new FormData(form).entries()) {
    if (typeof value === 'string') values[key] = value;
  }
  return values;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function downloadText(filename: string, text: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const quote = (value: string | number) => '"' + String(value).replaceAll('"', '""') + '"';
  downloadText(
    filename,
    '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  );
}

export async function optimizePhoto(file: File): Promise<string> {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  ) {
    throw new Error('Choose a JPEG, PNG or WebP photo smaller than 10 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 50_000_000) {
      throw new Error('This photo is too large. Choose a smaller image.');
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not process the photo.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const photo = canvas.toDataURL('image/jpeg', 0.75);
    if (photo.length > 450_000) {
      throw new Error('This photo is still too large. Choose a smaller image.');
    }
    return photo;
  } finally {
    bitmap.close();
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unable to read the selected file.'));
    reader.readAsDataURL(file);
  });
}
