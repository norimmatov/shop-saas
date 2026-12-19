import React, { useState, useEffect, useCallback } from 'react';
import { Store, ShieldCheck, ShoppingBag } from 'lucide-react';
import { Product, Tenant } from './types';
import {
  fetchProducts,
  fetchTenantInfo,
  getActiveTenantContext,
  setActiveTenantContext,
} from './services/apiClient';
import { CartProvider, useCart } from './context/CartContext';
import { AdminDashboard } from './components/AdminDashboard';
import { Catalog } from './components/Catalog';
import { CartDrawer } from './components/CartDrawer';

interface StorefrontMainProps {
  tenantId: string;
  tenantSlug: string;
  onTenantResolved: (id: string, slug?: string) => void;
  onSwitchToAdmin: () => void;
}

const StorefrontMain: React.FC<StorefrontMainProps> = ({
  tenantId,
  tenantSlug,
  onTenantResolved,
  onSwitchToAdmin,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<string[]>(['All']);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const { totalItems, subtotalCents, setIsCartOpen, syncCartWithProducts } = useCart();

  useEffect(() => {
    try {
      const tg = (window as unknown as {
        Telegram?: { WebApp?: { ready?: () => void; expand?: () => void } };
      }).Telegram?.WebApp;
      tg?.ready?.();
      tg?.expand?.();
    } catch {
      // Running outside Telegram
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      setLoading(true);
      setError(null);

      try {
        const identifier = tenantId || tenantSlug;
        if (!identifier) {
          throw new Error('Active tenant ID or slug is missing');
        }

        const tenantData = await fetchTenantInfo(identifier);
        if (cancelled) return;

        setTenant(tenantData);
        if (tenantData.id && tenantData.id !== tenantId) {
          onTenantResolved(tenantData.id, tenantData.slug);
        }

        const productData = await fetchProducts(
          selectedCategory === 'All' ? undefined : selectedCategory,
          searchQuery || undefined,
          { tenantId: tenantData.id, tenantSlug: tenantData.slug }
        );
        if (cancelled) return;

        const safeProducts = Array.isArray(productData) ? productData : [];
        setProducts(safeProducts);
        syncCartWithProducts(safeProducts);

        setAllCategories((prev) => {
          const merged = new Set<string>(['All', ...prev]);
          for (const p of safeProducts) {
            merged.add(p.category || 'General');
          }
          return Array.from(merged);
        });
      } catch (err: any) {
        if (cancelled) return;
        console.error('Failed to load store data:', err);
        setError(err?.message || 'Failed to connect to store backend');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [tenantId, tenantSlug, selectedCategory, searchQuery, onTenantResolved, syncCartWithProducts]);

  const formatPrice = (cents: number, currency = 'UZS') => {
    const amount = (Number(cents) || 0) / 100;
    const code = (currency || 'UZS').toUpperCase();
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: code,
      }).format(amount);
    } catch {
      return `${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code}`;
    }
  };

  const activeCurrency = products[0]?.currency || 'UZS';

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans antialiased text-gray-900">
      <header className="bg-white border-b border-gray-100 px-4 py-3.5 sticky top-0 z-20 shadow-xs flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-md shadow-blue-500/20">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-1.5">
              <h1 className="font-bold text-gray-900 text-sm sm:text-base">
                {tenant?.name || 'Telegram Mini Store'}
              </h1>
              <ShieldCheck className="w-4 h-4 text-blue-600" />
            </div>
            <p className="text-[11px] text-gray-400">
              <span>Verified Store • Powered by SaaS</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={onSwitchToAdmin}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 transition"
          >
            Admin
          </button>

          <button
            onClick={() => setIsCartOpen(true)}
            className="relative bg-gray-100 hover:bg-gray-200 p-2.5 rounded-xl transition flex items-center space-x-2 text-gray-700"
          >
            <ShoppingBag className="w-5 h-5" />
            <span className="sr-only">Open Cart</span>
            {totalItems > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-blue-600 text-white text-[11px] font-bold w-5 h-5 rounded-full flex items-center justify-center shadow-md animate-bounce">
                {totalItems}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto">
        <Catalog
          products={products}
          categories={allCategories}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          loading={loading}
          error={error}
        />
      </main>

      {totalItems > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-4 bg-white/90 backdrop-blur-md border-t border-gray-100 shadow-lg max-w-2xl mx-auto">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] text-gray-400 block">
                {totalItems} {totalItems === 1 ? 'item' : 'items'} in cart
              </span>
              <span className="font-bold text-gray-900 text-base">
                {formatPrice(subtotalCents, activeCurrency)}
              </span>
            </div>
            <button
              onClick={() => setIsCartOpen(true)}
              className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold text-xs sm:text-sm hover:bg-blue-700 shadow-md shadow-blue-500/25 active:scale-95 transition flex items-center space-x-2"
            >
              <span>View Cart & Checkout</span>
            </button>
          </div>
        </div>
      )}

      <CartDrawer />
    </div>
  );
};

export const App: React.FC = () => {
  const initialCtx = getActiveTenantContext();
  const [tenantId, setTenantId] = useState<string>(initialCtx.tenantId);
  const [tenantSlug, setTenantSlug] = useState<string>(initialCtx.tenantSlug);

  const [mode, setMode] = useState<'storefront' | 'admin'>(() => {
    if (typeof window === 'undefined') return 'storefront';
    try {
      const saved = localStorage.getItem('admin_mode');
      return saved === 'admin' ? 'admin' : 'storefront';
    } catch {
      return 'storefront';
    }
  });

  const handleTenantResolved = useCallback((id: string, slug?: string) => {
    setActiveTenantContext({ tenantId: id, tenantSlug: slug });
    setTenantId(id);
    if (slug) {
      setTenantSlug(slug);
    }
  }, []);

  const handleModeChange = (newMode: 'storefront' | 'admin') => {
    setMode(newMode);
    try {
      localStorage.setItem('admin_mode', newMode);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <CartProvider tenantId={tenantId || tenantSlug || null}>
      {mode === 'storefront' ? (
        <StorefrontMain
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          onTenantResolved={handleTenantResolved}
          onSwitchToAdmin={() => handleModeChange('admin')}
        />
      ) : (
        <AdminDashboard mode={mode} setMode={handleModeChange} />
      )}
    </CartProvider>
  );
};

export default App;
