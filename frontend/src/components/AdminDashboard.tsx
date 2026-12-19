import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Product, Tenant } from '../types';
import {
  apiClient,
  fetchProducts,
  fetchTenantInfo,
  getActiveTenantContext,
  setActiveTenantContext,
} from '../services/apiClient';
import { useCart } from '../context/CartContext';
import { Catalog } from './Catalog';
import { CartDrawer } from './CartDrawer';

type TenantPlan = 'free' | 'starter' | 'pro' | 'enterprise';

export const AdminDashboard: React.FC<{
  mode: 'storefront' | 'admin';
  setMode: (m: 'storefront' | 'admin') => void;
}> = ({ mode, setMode }) => {
  const initialCtx = getActiveTenantContext();
  const [tenantId, setTenantId] = useState<string>(initialCtx.tenantId);
  const [tenantSlug, setTenantSlug] = useState<string>(initialCtx.tenantSlug);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateTenant, setShowCreateTenant] = useState(false);
  const [newTenant, setNewTenant] = useState<{
    name: string;
    slug: string;
    owner_telegram_id: string;
    plan: TenantPlan;
  }>({
    name: '',
    slug: '',
    owner_telegram_id: '',
    plan: 'free',
  });
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);

  const { totalItems, subtotalCents, setIsCartOpen, syncCartWithProducts } = useCart();

  const loadStoreAndProducts = useCallback(
    async (activeId: string, activeSlug: string, query: string, category: string) => {
      const identifier = activeId || activeSlug;
      if (!identifier) {
        setError('Tenant ID or slug is missing. Open the Mini App via /start <slug>.');
        return;
      }

      setIsLoading(true);
      setError(null);
      try {
        const tenantData = await fetchTenantInfo(identifier);
        setTenant(tenantData);
        if (tenantData.id && tenantData.id !== activeId) {
          setTenantId(tenantData.id);
        }
        if (tenantData.slug && tenantData.slug !== activeSlug) {
          setTenantSlug(tenantData.slug);
        }

        const productData = await fetchProducts(
          category !== 'All' ? category : undefined,
          query || undefined,
          { tenantId: tenantData.id, tenantSlug: tenantData.slug }
        );
        const list = Array.isArray(productData) ? productData : [];
        setProducts(list);
        syncCartWithProducts(list);
      } catch (err: any) {
        console.error('Failed to load store data:', err);
        setError(err?.message || 'Failed to connect to store backend');
      } finally {
        setIsLoading(false);
      }
    },
    [syncCartWithProducts]
  );

  useEffect(() => {
    void loadStoreAndProducts(tenantId, tenantSlug, searchQuery, selectedCategory);
  }, [tenantId, tenantSlug, mode, searchQuery, selectedCategory, loadStoreAndProducts]);

  const categories = useMemo(() => {
    const unique = new Set<string>(['All']);
    for (const p of products) {
      unique.add(p.category || 'General');
    }
    return Array.from(unique);
  }, [products]);

  const handleSaveTenant = async () => {
    if (!newTenant.name.trim() || !newTenant.slug.trim()) {
      setError('name and slug are required');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const data = await apiClient<{ data?: Tenant }>('/tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: newTenant.name.trim(),
          slug: newTenant.slug.trim().toLowerCase(),
          // Agar initData bo'lsa, backend baribir owner_telegram_id ni initData dan oladi
          owner_telegram_id: newTenant.owner_telegram_id.trim() || undefined,
          plan: newTenant.plan || 'free',
          settings_json: {},
        }),
      });

      const created = data?.data;
      setShowCreateTenant(false);
      setNewTenant({ name: '', slug: '', owner_telegram_id: '', plan: 'free' });

      if (created?.id) {
        setActiveTenantContext({ tenantId: created.id, tenantSlug: created.slug });
        setTenantId(created.id);
        setTenantSlug(created.slug ?? '');
      } else {
        await loadStoreAndProducts(tenantId, tenantSlug, searchQuery, selectedCategory);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to create tenant');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateProduct = async () => {
    setIsLoading(true);
    setError(null);
    try {
      await apiClient('/products', {
        method: 'POST',
        tenantId,
        tenantSlug,
        body: JSON.stringify({
          sku: `MN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          title: 'New Product',
          description: 'Added via admin dashboard',
          price_cents: 1500000,
          currency: 'UZS',
          stock_quantity: 10,
          category: 'General',
          image_url: 'https://placehold.co/400x400?text=Product',
        }),
      });

      await loadStoreAndProducts(tenantId, tenantSlug, searchQuery, selectedCategory);
    } catch (err: any) {
      setError(err?.message || 'Failed to create product');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setImportFile(e.target.files[0]);
      setShowImportModal(true);
    }
  };

  const handleImportSubmit = async () => {
    if (!importFile) return;
    setIsLoading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', importFile);

      await apiClient('/products/import', {
        method: 'POST',
        tenantId,
        tenantSlug,
        body: formData,
      });

      setShowImportModal(false);
      setImportFile(null);
      await loadStoreAndProducts(tenantId, tenantSlug, searchQuery, selectedCategory);
    } catch (err: any) {
      setError(err?.message || 'Failed to import catalog');
    } finally {
      setIsLoading(false);
    }
  };

  const formatPrice = (cents: number, currency = 'UZS') => {
    const amount = (Number(cents) || 0) / 100;
    return `${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans antialiased text-gray-900">
      <header className="bg-white border-b border-gray-100 px-4 py-3.5 sticky top-0 z-20 shadow-xs flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-md shadow-blue-500/20">
            {mode === 'admin' ? 'A' : 'S'}
          </div>
          <div>
            <h1 className="font-bold text-gray-900 text-sm sm:text-base">
              {mode === 'admin' ? 'Admin Dashboard' : tenant?.name || 'Telegram Mini Store'}
            </h1>
            <p className="text-[11px] text-gray-400">
              <span>{mode === 'admin' ? 'Admin Mode' : 'Storefront'}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setMode('storefront')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition ${
              mode === 'storefront' ? 'bg-blue-600 text-white' : 'hover:bg-blue-100 text-blue-600'
            }`}
          >
            Storefront
          </button>
          <button
            onClick={() => setMode('admin')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition ${
              mode === 'admin' ? 'bg-blue-600 text-white' : 'hover:bg-blue-100 text-blue-600'
            }`}
          >
            Admin
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto">
        {mode === 'admin' ? (
          <div className="p-4">
            <div className="mb-4 rounded-lg border border-gray-200 p-4 bg-white shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-medium text-gray-900 text-sm">Store Management</h2>
                <button
                  onClick={() => {
                    setError(null);
                    setShowCreateTenant(true);
                  }}
                  className="px-2 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 rounded transition"
                >
                  + Create Tenant
                </button>
              </div>

              {showCreateTenant && (
                <div className="space-y-3 mb-3">
                  <input
                    value={newTenant.name}
                    onChange={(e) => setNewTenant({ ...newTenant, name: e.target.value })}
                    placeholder="Store Name"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <input
                    value={newTenant.slug}
                    onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })}
                    placeholder="Slug (e.g. clothing-store)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <input
                    value={newTenant.owner_telegram_id}
                    onChange={(e) => setNewTenant({ ...newTenant, owner_telegram_id: e.target.value })}
                    placeholder="Owner Telegram ID (optional inside Telegram)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <select
                    value={newTenant.plan}
                    onChange={(e) =>
                      setNewTenant({ ...newTenant, plan: e.target.value as TenantPlan })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="free">Free</option>
                    <option value="starter">Starter</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                  <div className="flex justify-end space-x-2">
                    <button
                      onClick={() => setShowCreateTenant(false)}
                      className="px-3 py-1.5 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveTenant}
                      className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition"
                    >
                      Create
                    </button>
                  </div>
                </div>
              )}

              <div className="text-xs text-gray-500">
                <p>Tenant ID: {tenantId || 'N/A'}</p>
                <p>Slug: {tenant?.slug || tenantSlug || 'N/A'}</p>
                <p>Name: {tenant?.name || 'N/A'}</p>
              </div>
            </div>

            <div className="mb-4 rounded-lg border border-gray-200 p-4 bg-white shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-medium text-gray-900 text-sm">Products</h2>
                <div className="flex space-x-2">
                  <button
                    onClick={handleCreateProduct}
                    className="px-2 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 rounded transition"
                  >
                    + Add Product
                  </button>
                  <label className="px-2 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 rounded transition cursor-pointer">
                    Import CSV
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {showImportModal && (
                <div className="mb-3 p-3 bg-gray-50 rounded border">
                  <p className="text-xs text-gray-500 mb-2">File selected: {importFile?.name}</p>
                  <div className="flex justify-end space-x-2">
                    <button
                      onClick={() => {
                        setShowImportModal(false);
                        setImportFile(null);
                      }}
                      className="px-3 py-1 text-xs bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleImportSubmit}
                      className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition"
                    >
                      Import
                    </button>
                  </div>
                </div>
              )}

              {error && <p className="text-sm text-red-500 mb-2">{error}</p>}

              <Catalog
                products={products}
                categories={categories}
                selectedCategory={selectedCategory}
                setSelectedCategory={setSelectedCategory}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                loading={isLoading}
                error={error}
              />
            </div>

            <div className="mb-4 rounded-lg border border-gray-200 p-4 bg-white shadow-sm">
              <h2 className="font-medium text-gray-900 text-sm mb-3">Orders Management</h2>
              <p className="text-xs text-gray-500">
                Order management is available via the backend API. Use the status endpoints to update order status.
              </p>
              <div className="mt-3 space-y-2">
                <p className="text-xs text-gray-500">
                  To view orders: <code className="bg-gray-100 px-1 rounded">GET /api/v1/orders</code>
                </p>
                <p className="text-xs text-gray-500">
                  To update status: <code className="bg-gray-100 px-1 rounded">PATCH /api/v1/orders/:id/status</code>
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <Catalog
              products={products}
              categories={categories}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              loading={isLoading}
              error={error}
            />
          </div>
        )}
      </main>

      {totalItems > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-4 bg-white/90 backdrop-blur-md border-t border-gray-100 shadow-lg max-w-2xl mx-auto">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] text-gray-400 block">
                {totalItems} {totalItems === 1 ? 'item' : 'items'} in cart
              </span>
              <span className="font-bold text-gray-900 text-base">
                {formatPrice(subtotalCents, products[0]?.currency || 'UZS')}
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
