import { Product, Tenant } from '../types';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isValidTenantUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_REGEX.test(value.trim());

export const getActiveTenantId = (): string => {
  if (typeof window === 'undefined') return '';

  const params = new URLSearchParams(window.location.search);

  const tenantIdQuery = params.get('tenant_id')?.trim();
  if (tenantIdQuery && UUID_REGEX.test(tenantIdQuery)) {
    try {
      localStorage.setItem('shop_tenant_id', tenantIdQuery);
    } catch {
      // Ignore storage errors
    }
    return tenantIdQuery;
  }

  try {
    const tg = (window as unknown as {
      Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } };
    }).Telegram?.WebApp;
    const startParam = tg?.initDataUnsafe?.start_param?.trim();
    if (startParam && UUID_REGEX.test(startParam)) {
      try {
        localStorage.setItem('shop_tenant_id', startParam);
      } catch {
        // Ignore storage errors
      }
      return startParam;
    }
  } catch {
    // Ignore outside Telegram
  }

  try {
    const savedTenant = localStorage.getItem('shop_tenant_id')?.trim();
    if (savedTenant) {
      if (UUID_REGEX.test(savedTenant)) {
        return savedTenant;
      }
      localStorage.removeItem('shop_tenant_id');
    }
  } catch {
    // Ignore storage errors
  }

  return '';
};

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
}

export const apiClient = async <T>(
  endpoint: string,
  options: FetchOptions = {}
): Promise<T> => {
  const tenantId = (options.tenantId ?? getActiveTenantId()).trim();
  const initData = getTelegramInitData();

  const headers = new Headers(options.headers || {});
  if (tenantId) {
    headers.set('X-Tenant-ID', tenantId);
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
  search?: string
): Promise<Product[]> => {
  const params = new URLSearchParams();
  if (category && category !== 'All') {
    params.set('category', category);
  }
  if (search && search.trim()) {
    params.set('query', search.trim());
  }

  const queryStr = params.toString() ? `?${params.toString()}` : '';
  return apiClient<Product[]>(`/products${queryStr}`);
};

export const fetchTenantInfo = async (tenantId: string): Promise<Tenant> => {
  const trimmedId = (tenantId || '').trim();
  if (!trimmedId) {
    throw new Error('Tenant ID is required');
  }

  const payload = await apiClient<{ data?: Tenant } | Tenant>(
    `/tenants/${encodeURIComponent(trimmedId)}`,
    { tenantId: trimmedId }
  );

  if (payload && typeof payload === 'object' && 'data' in payload && payload.data) {
    return payload.data;
  }

  return payload as Tenant;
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
  payload: CreateOrderPayload
): Promise<CreatedOrder> => {
  return apiClient<CreatedOrder>('/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};
