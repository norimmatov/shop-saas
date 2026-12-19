import { Product, Tenant } from '../types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const TENANT_ID_STORAGE_KEY = 'shop_tenant_id';
const TENANT_SLUG_STORAGE_KEY = 'shop_tenant_slug';

export const isValidTenantUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_REGEX.test(value.trim());

export const isValidTenantSlug = (value: unknown): value is string =>
  typeof value === 'string' && SLUG_REGEX.test(value.trim().toLowerCase());

export interface ActiveTenantContext {
  tenantId: string;
  tenantSlug: string;
}

export const setActiveTenantContext = (ctx: {
  tenantId?: string | null;
  tenantSlug?: string | null;
}): void => {
  if (typeof window === 'undefined') return;
  try {
    const id = ctx.tenantId?.trim() ?? '';
    const slug = ctx.tenantSlug?.trim().toLowerCase() ?? '';

    if (id && UUID_REGEX.test(id)) {
      localStorage.setItem(TENANT_ID_STORAGE_KEY, id);
    } else if (ctx.tenantId === null) {
      localStorage.removeItem(TENANT_ID_STORAGE_KEY);
    }

    if (slug && SLUG_REGEX.test(slug)) {
      localStorage.setItem(TENANT_SLUG_STORAGE_KEY, slug);
    } else if (ctx.tenantSlug === null) {
      localStorage.removeItem(TENANT_SLUG_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
};

export const getActiveTenantContext = (): ActiveTenantContext => {
  if (typeof window === 'undefined') {
    return { tenantId: '', tenantSlug: '' };
  }

  let tenantId = '';
  let tenantSlug = '';

  const params = new URLSearchParams(window.location.search);
  const idQuery = params.get('tenant_id')?.trim() ?? '';
  const slugQuery = params.get('tenant_slug')?.trim().toLowerCase() ?? '';

  if (idQuery && UUID_REGEX.test(idQuery)) {
    tenantId = idQuery;
  }
  if (slugQuery && SLUG_REGEX.test(slugQuery)) {
    tenantSlug = slugQuery;
  }

  try {
    const tg = (window as unknown as {
      Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } };
    }).Telegram?.WebApp;
    const startParam = tg?.initDataUnsafe?.start_param?.trim() ?? '';
    if (startParam) {
      if (UUID_REGEX.test(startParam) && !tenantId) {
        tenantId = startParam;
      } else if (SLUG_REGEX.test(startParam.toLowerCase()) && !tenantSlug) {
        tenantSlug = startParam.toLowerCase();
      }
    }
  } catch {
    // Ignore outside Telegram
  }

  try {
    const savedId = localStorage.getItem(TENANT_ID_STORAGE_KEY)?.trim() ?? '';
    if (!tenantId && savedId) {
      if (UUID_REGEX.test(savedId)) {
        tenantId = savedId;
      } else {
        localStorage.removeItem(TENANT_ID_STORAGE_KEY);
      }
    }

    const savedSlug = localStorage.getItem(TENANT_SLUG_STORAGE_KEY)?.trim().toLowerCase() ?? '';
    if (!tenantSlug && savedSlug && SLUG_REGEX.test(savedSlug)) {
      tenantSlug = savedSlug;
    }
  } catch {
    // Ignore storage errors
  }

  if (tenantId || tenantSlug) {
    setActiveTenantContext({ tenantId: tenantId || undefined, tenantSlug: tenantSlug || undefined });
  }

  return { tenantId, tenantSlug };
};

export const getActiveTenantId = (): string => getActiveTenantContext().tenantId;

const getTelegramInitData = (): string => {
  if (typeof window === 'undefined') return '';
  try {
    const tg = (window as unknown as {
      Telegram?: { WebApp?: { initData?: string } };
    }).Telegram?.WebApp;
    return typeof tg?.initData === 'string' ? tg.initData.trim() : '';
  } catch {
    return '';
  }
};

const getApiBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (typeof envUrl === 'string' && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:5000/api/v1';
};

interface FetchOptions extends RequestInit {
  tenantId?: string;
  tenantSlug?: string;
}

export const apiClient = async <T>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> => {
  const active = getActiveTenantContext();
  const tenantId = (options.tenantId ?? active.tenantId).trim();
  const tenantSlug = (options.tenantSlug ?? active.tenantSlug).trim().toLowerCase();
  const initData = getTelegramInitData();

  const headers = new Headers(options.headers || {});
  if (tenantId && UUID_REGEX.test(tenantId)) {
    headers.set('X-Tenant-ID', tenantId);
  }
  if (tenantSlug && SLUG_REGEX.test(tenantSlug) && !headers.has('X-Tenant-Slug')) {
    headers.set('X-Tenant-Slug', tenantSlug);
  }
  if (initData && !headers.has('X-Telegram-Init-Data')) {
    headers.set('X-Telegram-Init-Data', initData);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${getApiBaseUrl()}${normalizedEndpoint}`;

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const resolvedId = response.headers.get('X-Tenant-ID')?.trim();
  if (resolvedId && UUID_REGEX.test(resolvedId)) {
    setActiveTenantContext({ tenantId: resolvedId });
  }

  if (!response.ok) {
    let errorMessage = `API Error: ${response.status} ${response.statusText}`;
    try {
      const errorBody = await response.json();
      errorMessage = errorBody?.message || errorBody?.error || errorMessage;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errorMessage);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
};

export const fetchProducts = async (
  category?: string,
  search?: string,
  tenantOverride?: { tenantId?: string; tenantSlug?: string }
): Promise<Product[]> => {
  const params = new URLSearchParams();
  if (category && category !== 'All') {
    params.set('category', category);
  }
  if (search && search.trim()) {
    params.set('query', search.trim());
  }

  const queryStr = params.toString() ? `?${params.toString()}` : '';
  return apiClient<Product[]>(`/products${queryStr}`, {
    tenantId: tenantOverride?.tenantId,
    tenantSlug: tenantOverride?.tenantSlug,
  });
};

export const fetchTenantInfo = async (slugOrId: string): Promise<Tenant> => {
  const trimmed = (slugOrId || '').trim();
  if (!trimmed) {
    throw new Error('Tenant ID or slug is required');
  }

  const isUuid = UUID_REGEX.test(trimmed);
  const payload = await apiClient<{ data?: Tenant } | Tenant>(
    `/tenants/${encodeURIComponent(trimmed)}`,
    isUuid ? { tenantId: trimmed } : { tenantSlug: trimmed.toLowerCase() }
  );

  const tenant =
    payload && typeof payload === 'object' && 'data' in payload && payload.data
      ? payload.data
      : (payload as Tenant);

  if (tenant?.id || tenant?.slug) {
    setActiveTenantContext({ tenantId: tenant.id, tenantSlug: tenant.slug });
  }

  return tenant;
};

export interface CreateOrderPayload {
  user_id?: string;
  product_ids: string[];
  quantities?: number[];
  customer_note?: string;
}

export interface CreatedOrder {
  id: string;
  order_number: string;
  status: string;
  total_cents: number;
  currency: string;
  customer_note?: string | null;
  created_at: string;
  updated_at: string;
  order_items: Array<{
    id?: string;
    product_id: string;
    quantity: number;
    unit_price_cents: number;
    product?: {
      id: string;
      title: string;
      image_url?: string;
    };
  }>;
}

export const createOrder = async (
  payload: CreateOrderPayload,
  tenantOverride?: { tenantId?: string; tenantSlug?: string }
): Promise<CreatedOrder> => {
  return apiClient<CreatedOrder>('/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
    tenantId: tenantOverride?.tenantId,
    tenantSlug: tenantOverride?.tenantSlug,
  });
};
