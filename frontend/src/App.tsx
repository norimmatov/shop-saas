import React, { useState, useEffect } from 'react';
import { Store, ShieldCheck, ShoppingBag } from 'lucide-react';
import { Product, Tenant } from './types';
import { fetchProducts, fetchTenantInfo, getActiveTenantId } from './services/apiClient';
import { CartProvider, useCart } from './context/CartContext';
import { AdminDashboard } from './components/AdminDashboard';
import { Catalog } from './components/Catalog';
import { CartDrawer } from './components/CartDrawer';

const StorefrontMain: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [categories, setCategories] = useState<string[]>(['All']);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const tenantId = getActiveTenantId();
  const { totalItems, subtotalCents, setIsCartOpen } = useCart();

  useEffect(() => {
    // Initialize Telegram WebApp theme and readiness if available
    try {
      // @ts-ignore
      const tg = window.Telegram?.WebApp;
      if (tg) {
        tg.ready();
        tg.expand();
      }
    } catch (e) {
      // Running outside Telegram
    }

    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [tenantData, productData] = await Promise.all([
          fetchTenantInfo(tenantId),
          fetchProducts(selectedCategory === 'All' ? undefined : selectedCategory, searchQuery)
        ]);

        setTenant(tenantData);
        setProducts(productData);

        // Extract unique categories
        const cats = ['All', ...Array.from(new Set(productData.map(p => p.category || 'General')))];
        setCategories(cats);
      } catch (err: any) {
        console.error('Failed to load store data:', err);
        setError(err.message || 'Failed to connect to store backend');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [tenantId, selectedCategory, searchQuery]);

  const formatPrice = (cents: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(cents / 100);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans antialiased text-gray-900">
      {/* Top Header / Store Banner */}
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
            <p className="text-[11px] text-gray-400 flex items-center space-x-1">
              <span>Verified Store • Powered by SaaS</span>
            </p>
          </div>
        </div>

        {/* Cart Trigger Badge */}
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
      </header>

      {/* Catalog & Search */}
      <main className="flex-1 max-w-2xl w-full mx-auto">
        <Catalog
          products={products}
          categories={categories}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          loading={loading}
          error={error}
        />
      </main>

      {/* Sticky Bottom Cart Bar (shows when items in cart) */}
      {totalItems > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-4 bg-white/90 backdrop-blur-md border-t border-gray-100 shadow-lg max-w-2xl mx-auto">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] text-gray-400 block">
                {totalItems} {totalItems === 1 ? 'item' : 'items'} in cart
              </span>
              <span className="font-bold text-gray-900 text-base">
                {formatPrice(subtotalCents)}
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

      {/* Cart Slide-Over Drawer */}
      <CartDrawer />
    </div>
  );
};

export const App: React.FC = () => {
  const [mode, setMode] = useState<'storefront' | 'admin'>('storefront');

  const handleModeChange = (newMode: 'storefront' | 'admin') => {
    setMode(newMode);
    localStorage.setItem('admin_mode', newMode);
  };

  return (
    <CartProvider>
      {mode === 'storefront' ? <StorefrontMain /> : <AdminDashboard mode={mode} setMode={handleModeChange} />}
    </CartProvider>
  );
};

export default App;
