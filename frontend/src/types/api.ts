export interface PageMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface ApiResponse<T> {
  data: T;
  meta?: PageMeta;
  requestId?: string;
}

export interface FieldError {
  field: string;
  message: string;
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
  q?: string;
  sort?: string;
  [key: string]: string | number | boolean | undefined | null;
}

export function buildQueryString(params: PaginationQuery): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text === '') continue;
    search.set(key, text);
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}
