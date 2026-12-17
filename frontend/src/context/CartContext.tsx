import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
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
  clearCart: () => void;
  totalItems: number;
  subtotalCents: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
}

const STORAGE_KEY = 'shop_cart';
const CartContext = createContext<CartContextType | undefined>(undefined);

function clampToStock(desiredQty: number, stockQuantity?: number): number {
  const safeDesired = Math.floor(desiredQty);
  if (safeDesired <= 0) return 0;
  if (typeof stockQuantity === 'number' && Number.isFinite(stockQuantity)) {
    return Math.min(safeDesired, Math.max(0, Math.floor(stockQuantity)));
  }
  return safeDesired;
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cart, setCart] = useState<CartItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is CartItem =>
          item &&
          typeof item.product_id === 'string' &&
          typeof item.quantity === 'number' &&
          item.quantity > 0 &&
          typeof item.unit_price_cents === 'number' &&
          item.product
      );
    } catch {
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  const addToCart = (product: Product, quantity = 1) => {
    if (!Number.isFinite(quantity) || quantity <= 0) return;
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
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product_id !== productId));
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      removeFromCart(productId);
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
  };

  const clearCart = () => {
    setCart([]);
  };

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
