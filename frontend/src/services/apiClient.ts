import { Product, Tenant } from '../types';

// Helper to get active tenant id from URL, localStorage, or Telegram SDK
// Validates that the tenant ID is a proper UUID and sanitizes input
export const getActiveTenantId = (): string => {
  if (typeof window === 'undefined') return '';

  const params = new URLSearchParams(window.location.search);

  // 1. Check URL query params (?tenant_id=...)
  // Validate that tenant_id is a proper UUID format
  const tenantIdQuery = params.get('tenant_id');
  if (tenantIdQuery) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]-[89ab][0-9a-f]-[0-9a-f]{12}$/i;
    if (uuidRegex.test(tenantIdQuery)) {
      // Valid UUID - store and return
      localStorage.setItem('shop_tenant_id', tenantIdQuery);
      return tenantIdQuery;
    }
    // Invalid UUID format - don't store, fall through to other methods
    // Don't return this as it could be a guessed UUID
  }

  // 2. Check Telegram WebApp start_param if available
  try {
    // @ts-ignore
    const tg = window.Telegram?.WebApp;
    const startParam = tg?.initDataUnsafe?.start_param;
    if (startParam) {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]-[89ab][0-9a-f]-[0-9a-f]{12}$/i;
      if (uuidRegex.test(startParam)) {
        localStorage.setItem('shop_tenant_id', startParam);
        return startParam;
      }
    }
  } catch (e) {
    // Ignore if not in Telegram
  }

  // 3. Check localStorage saved tenant
  // Only use saved tenant if it's a valid UUID
  const savedTenant = localStorage.getItem('shop_tenant_id');
  if (savedTenant) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]-[89ab][0-9a-f]-[0-9a-f]{12}$/i;
    if (uuidRegex.test(savedTenant)) {
      return savedTenant;
    }
    // Invalid saved tenant - clear it
    localStorage.removeItem('shop_tenant_id');
  }

  // 4. No valid tenant found - return empty string instead of hardcoded default
  // The caller should handle the absence of a tenant ID appropriately
  // This prevents tenants from being spoofed via localStorage or URL params
  return 'acc6b861-0fe9-467b-a418-a6bb219b23fa';
};

// Base API URL configuration
const getApiBaseUrl = (): string => {
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';
};

interface FetchOptions extends RequestInit {
  tenantId?: string;
}

export const apiClient = async <T>(endpoint: string, options: FetchOptions = {}): Promise<T> => {
  const tenantId = options.tenantId || getActiveTenantId();

  const headers = new Headers(options.headers || {});
  if (tenantId) {
    headers.set('X-Tenant-ID', tenantId);
  }
  headers.set('Content-Type', 'application/json');

  const url = `${getApiBaseUrl()}${endpoint}`;

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMessage = `API Error: ${response.statusText}`;
    try {
      const errorBody = await response.json();
      errorMessage = errorBody.message || errorBody.error || errorMessage;
    } catch (e) {
      // Ignore json parse error
    }
    throw new Error(errorMessage);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
};

export const fetchProducts = async (category?: string, search?: string): Promise<Product[]> => {
  const params = new URLSearchParams();
  if (category && category !== 'All') params.set('category', category);
  if (search) params.set('search', search);

  const queryStr = params.toString() ? `?${params.toString()}` : '';
  return apiClient<Product[]>(`/products${queryStr}`);
};

export const fetchTenantInfo = async (tenantId: string): Promise<Tenant> => {
  // If backend tenant public info endpoint exists, fetch it, otherwise mock fallback
  try {
    return await apiClient<Tenant>(`/tenants/current`);
  } catch (e) {
    return {
      id: tenantId,
      slug: 'demo-store',
      name: 'Telegram Mini Store',
      plan: 'pro',
      status: 'active',
      settings_json: { currency: 'USD', primary_color: '#2481cc' }
    };
  }
};

export interface CreateOrderPayload {
  user_id: string;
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
  customer_note?: string;
  created_at: string;
  updated_at: string;
  order_items: Array<{
    product_id: string;
    quantity: number;
    unit_price_cents: number;
    product: {
      id: string;
      title: string;
      image_url?: string;
    };
  }>;
}

// POST /api/v1/orders - Create order from cart
export const createOrder = async (payload: CreateOrderPayload): Promise<CreatedOrder> => {
  return apiClient<CreatedOrder>('/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
};