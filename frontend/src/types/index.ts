export type TenantPlan = 'free' | 'pro' | 'enterprise';
export type TenantStatus = 'active' | 'suspended' | 'pending';

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  plan: TenantPlan;
  status: TenantStatus;
  settings_json: Record<string, unknown>;
}

export type UserRole = 'owner' | 'admin' | 'customer';

export interface User {
  id: string;
  tenant_id: string;
  telegram_id: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  role: UserRole;
}

export interface Product {
  id: string;
  tenant_id: string;
  sku: string;
  title: string;
  description?: string;
  price_cents: number;
  currency: string;
  stock_quantity: number;
  category?: string;
  image_url?: string;
  is_active: boolean;
}

export interface OrderItem {
  id: string;
  product_id: string;
  quantity: number;
  unit_price_cents: number;
  product?: Product;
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
  order_items?: OrderItem[];
  items?: OrderItem[];
  created_at: string;
}
