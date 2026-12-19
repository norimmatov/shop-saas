import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { Product } from '../types';

export interface CartItem {
  id: string;
  product_id: string;
  quantity: number;
  unit_price_cents: number;
  product: Product;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  syncCartWithProducts: (products: Product[]) => void;
  clearCart: () => void;
  totalItems: number;
  subtotalCents: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
}

interface CartProviderProps {
  tenantId?: string | null;
  children: React.ReactNode;
}

const STORAGE_PREFIX = 'shop_cart';
const CartContext = createContext<CartContextType | undefined>(undefined);

function getStorageKey(tenantId?: string | null): string {
  const normalized = typeof tenantId === 'string' && tenantId.trim() ? tenantId.trim() : 'default';
  return `${STORAGE_PREFIX}:${normalized}`;
}

function clampToStock(desiredQty: number, stockQuantity?: number): number {
  const safeDesired = Math.floor(desiredQty);
  if (safeDesired <= 0) return 0;
  if (typeof stockQuantity === 'number' && Number.isFinite(stockQuantity)) {
    return Math.min(safeDesired, Math.max(0, Math.floor(stockQuantity)));
  }
  return safeDesired;
}

function readCartFromStorage(storageKey: string, tenantId?: string | null): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartItem => {
      if (
        !item ||
        typeof item.product_id !== 'string' ||
        typeof item.quantity !== 'number' ||
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0 ||
        typeof item.unit_price_cents !== 'number' ||
        !Number.isFinite(item.unit_price_cents) ||
        !item.product
      ) {
        return false;
      }
      if (tenantId && item.product.tenant_id && item.product.tenant_id !== tenantId) {
        return false;
      }
      return true;
    });
  } catch {
    return [];
  }
}

export const CartProvider: React.FC<CartProviderProps> = ({ tenantId, children }) => {
  const storageKey = useMemo(() => getStorageKey(tenantId), [tenantId]);
  const [cart, setCart] = useState<CartItem[]>(() => readCartFromStorage(storageKey, tenantId));
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Tenant almashganda faqat shu tenantning savatini yuklaydi va drawer'ni yopadi
  useEffect(() => {
    setCart(readCartFromStorage(storageKey, tenantId));
    setIsCartOpen(false);
  }, [storageKey, tenantId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart, storageKey]);

  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      if (!Number.isFinite(quantity) || quantity <= 0) return;
      if (tenantId && product.tenant_id && product.tenant_id !== tenantId) return;
      if (typeof product.stock_quantity === 'number' && product.stock_quantity <= 0) return;

      setCart((prev) => {
        const existingIndex = prev.findIndex((item) => item.product_id === product.id);
        if (existingIndex > -1) {
          const currentItem = prev[existingIndex];
          const nextQty = clampToStock(currentItem.quantity + quantity, product.stock_quantity);
          if (nextQty <= 0) {
            return prev.filter((item) => item.product_id !== product.id);
          }

          const updated = [...prev];
          updated[existingIndex] = {
            ...currentItem,
            quantity: nextQty,
            unit_price_cents: product.price_cents,
            product,
          };
          return updated;
        }

        const initialQty = clampToStock(quantity, product.stock_quantity);
        if (initialQty <= 0) return prev;

        return [
          ...prev,
          {
            id: `cart_${product.id}_${Date.now()}`,
            product_id: product.id,
            quantity: initialQty,
            unit_price_cents: product.price_cents,
            product,
          },
        ];
      });
    },
    [tenantId]
  );

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((item) => item.product_id !== productId));
  }, []);

  const updateQuantity = useCallback((productId: string, quantity: number) => {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setCart((prev) => prev.filter((item) => item.product_id !== productId));
      return;
    }

    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product_id !== productId) return item;
          const nextQty = clampToStock(quantity, item.product?.stock_quantity);
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: nextQty,
          };
        })
        .filter((item): item is CartItem => item !== null)
    );
  }, []);

  // Katalog yangilanganda savatdagi narx va stock qiymatlarini sinxronlaydi
  const syncCartWithProducts = useCallback((products: Product[]) => {
    const byId = new Map(products.map((p) => [p.id, p]));
    setCart((prev) =>
      prev
        .map((item) => {
          const fresh = byId.get(item.product_id);
          if (!fresh || fresh.is_active === false) return null;
          const nextQty = clampToStock(item.quantity, fresh.stock_quantity);
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: nextQty,
            unit_price_cents: fresh.price_cents,
            product: fresh,
          };
        })
        .filter((item): item is CartItem => item !== null)
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const totalItems = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const subtotalCents = useMemo(
    () => cart.reduce((sum, item) => sum + item.unit_price_cents * item.quantity, 0),
    [cart]
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        syncCartWithProducts,
        clearCart,
        totalItems,
        subtotalCents,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
