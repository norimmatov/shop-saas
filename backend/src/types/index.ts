export type TenantPlan = 'free' | 'pro' | 'enterprise';
export type TenantStatus = 'active' | 'suspended' | 'pending';

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  bot_token_encrypted?: string | null;
  owner_telegram_id: string;
  plan: TenantPlan;
  status: TenantStatus;
  settings_json: Record<string, unknown>;
  created_at: Date | string;
  updated_at: Date | string;
}

export type UserRole = 'owner' | 'admin' | 'customer';

export interface User {
  id: string;
  tenant_id: string;
  telegram_id: string;
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  role: UserRole;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface Product {
  id: string;
  tenant_id: string;
  sku: string;
  title: string;
  description?: string | null;
  price_cents: number;
  currency: string;
  stock_quantity: number;
  category?: string | null;
  image_url?: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export type OrderStatus = 'pending' | 'confirmed' | 'paid' | 'shipped' | 'cancelled';

export interface Order {
  id: string;
  tenant_id: string;
  user_id: string | null;
  order_number: string;
  status: OrderStatus;
  total_cents: number;
  currency: string;
  customer_note?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface OrderItem {
  id: string;
  tenant_id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price_cents: number;
  created_at: Date | string;
}
