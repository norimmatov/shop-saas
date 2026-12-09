export interface Tenant {
  id: string;
  slug: string;
  name: string;
  plan: 'free' | 'pro' | 'enterprise';
  status: 'active' | 'suspended' | 'pending';
  settings_json: Record<string, any>;
}

export interface User {
  id: string;
  tenant_id: string;
  telegram_id: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  role: 'owner' | 'admin' | 'customer';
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

export interface Order {
  id: string;
  tenant_id: string;
  user_id: string;
  order_number: string;
  status: 'pending' | 'confirmed' | 'paid' | 'shipped' | 'cancelled';
  total_cents: number;
  currency: string;
  customer_note?: string;
  items?: OrderItem[];
  created_at: string;
}
