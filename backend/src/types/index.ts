export interface Tenant {
  id: string;
  slug: string;
  name: string;
  bot_token_encrypted?: string;
  owner_telegram_id: string;
  plan: 'free' | 'pro' | 'enterprise';
  status: 'active' | 'suspended' | 'pending';
  settings_json: Record<string, any>;
  created_at: Date;
  updated_at: Date;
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
  created_at: Date;
  updated_at: Date;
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
  created_at: Date;
  updated_at: Date;
}

export type OrderStatus = 'pending' | 'confirmed' | 'paid' | 'shipped' | 'cancelled';

export interface Order {
  id: string;
  tenant_id: string;
  user_id: string;
  order_number: string;
  status: OrderStatus;
  total_cents: number;
  currency: string;
  customer_note?: string;
  created_at: Date;
  updated_at: Date;
}

export interface OrderItem {
  id: string;
  tenant_id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price_cents: number;
  created_at: Date;
}
