import React, { useState, useEffect } from 'react';
import { Product, Tenant } from '../types';
import { fetchProducts, fetchTenantInfo, getActiveTenantId } from '../services/apiClient';
import { useCart } from '../context/CartContext';
import { Catalog } from './Catalog';
import { CartDrawer } from './CartDrawer';

export const AdminDashboard: React.FC<{ mode: 'storefront' | 'admin'; setMode: (m: 'storefront' | 'admin') => void }> = ({ mode, setMode }) => {
  const [tenantId] = useState<string>(getActiveTenantId());
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateTenant, setShowCreateTenant] = useState(false);
  const [newTenant, setNewTenant] = useState<{ name: string; slug: string; owner_telegram_id: string; plan?: string }>({
    name: '',
    slug: '',
    owner_telegram_id: ''
  });
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);

  const { totalItems, subtotalCents, setIsCartOpen } = useCart();

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const tenantData = await fetchTenantInfo(tenantId);
        setTenant(tenantData);
        if (mode === 'admin') {
          const productData = await fetchProducts(undefined, searchQuery);
          setProducts(productData);
        }
      } catch (err: any) {
        console.error('Failed to load admin data:', err);
        setError(err.message || 'Failed to connect to store backend');
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, [tenantId, mode, searchQuery]);

  const handleCreateTenant = () => {
    setShowCreateTenant(true);
  };

  const handleSaveTenant = async () => {
    if (!newTenant.name || !newTenant.slug || !newTenant.owner_telegram_id) {
      setError('All fields are required: name, slug, owner_telegram_id');
      return;
    }
    setIsLoading(true);
    try {
      const result = await fetch('/api/v1/tenants', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        body: JSON.stringify({
          name: newTenant.name,
          slug: newTenant.slug,
          owner_telegram_id: newTenant.owner_telegram_id,
          plan: newTenant.plan || 'free',
          settings_json: {}
        }),
      });
      const data = await result.json();
      if (result.ok) {
        setShowCreateTenant(false);
        setNewTenant({ name: '', slug: '', owner_telegram_id: '' });
        setError(null);
      } else {
        setError(data.message || 'Failed to create tenant');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create tenant');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateProduct = async () => {
    setIsLoading(true);
    try {
      const result = await fetch('/api/v1/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        body: JSON.stringify({
          sku: `MN-${Math.random().toString(36).substr(2, 8).toUpperCase()}`,
          title: 'New Product',
          description: 'Added via admin dashboard',
          price_cents: 1999,
          currency: 'USD',
          stock_quantity: 10,
          category: 'General',
          image_url: ''
        }),
      });
      const data = await result.json();
      if (result.ok) {
        setError(null);
        const productData = await fetchProducts(undefined, searchQuery);
        setProducts(productData);
      } else {
        setError(data.message || 'Failed to create product');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create product');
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
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      const result = await fetch('/api/v1/products/import', {
        method: 'POST',
        headers: {
          'X-Tenant-ID': tenantId,
        },
        body: formData,
      });
      const data = await result.json();
      if (result.ok) {
        setShowImportModal(false);
        setImportFile(null);
        setError(null);
        const productData = await fetchProducts(undefined, searchQuery);
        setProducts(productData);
      } else {
        setError(data.message || 'Failed to import catalog');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to import catalog');
    } finally {
      setIsLoading(false);
    }
  };

  const handleModeChange = (newMode: 'storefront' | 'admin') => {
    setMode(newMode);
  };

  const formatPrice = (cents: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(cents / 100);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans antialiased text-gray-900">
      {/* Header with Mode Toggle */}
      <header className="bg-white border-b border-gray-100 px-4 py-3.5 sticky top-0 z-20 shadow-xs flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-md shadow-blue-500/20">
            {mode === 'admin' ? 'A' : 'S'}
          </div>
          <div>
            <div className="flex items-center space-x-1.5">
              <h1 className="font-bold text-gray-900 text-sm sm:text-base">
                {mode === 'admin' ? 'Admin Dashboard' : tenant?.name || 'Telegram Mini Store'}
              </h1>
            </div>
            <p className="text-[11px] text-gray-400 flex items-center space-x-1">
              <span>{mode === 'admin' ? 'Admin Mode' : 'Storefront'}</span>
            </p>
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="flex items-center space-x-2">
          <button
            onClick={() => handleModeChange('storefront')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition ${
              mode === 'storefront' ? 'bg-blue-600 text-white' : 'hover:bg-blue-100 text-blue-600'
            }`}
          >
            Storefront
          </button>
          <button
            onClick={() => handleModeChange('admin')}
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
            {/* Tenant Selection */}
            <div className="mb-4 rounded-lg border border-gray-200 p-4 bg-white shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-medium text-gray-900 text-sm">Store Management</h2>
                <button
                  onClick={handleCreateTenant}
                  className="px-2 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 rounded transition"
                >
                  + Create Tenant
                </button>
              </div>

              {/* Create Tenant Form */}
              {showCreateTenant && (
                <div className="space-y-3 mb-3">
                  <input
                    value={newTenant.name}
                    onChange={e => setNewTenant({ ...newTenant, name: e.target.value })}
                    placeholder="Store Name"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <input
                    value={newTenant.slug}
                    onChange={e => setNewTenant({ ...newTenant, slug: e.target.value })}
                    placeholder="Slug (e.g. clothing-store)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <input
                    value={newTenant.owner_telegram_id}
                    onChange={e => setNewTenant({ ...newTenant, owner_telegram_id: e.target.value })}
                    placeholder="Owner Telegram ID"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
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

              {/* Tenant Info */}
              <div className="text-xs text-gray-500">
                <p>Tenant ID: {tenantId}</p>
                <p>Slug: {tenant?.slug || 'N/A'}</p>
                <p>Name: {tenant?.name || 'N/A'}</p>
              </div>
            </div>

            {/* Product Management */}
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

              {/* Import Modal */}
              {showImportModal && (
                <div className="mb-3 p-3 bg-gray-50 rounded border">
                  <p className="text-xs text-gray-500 mb-2">File selected: {importFile?.name}</p>
                  <div className="flex justify-end space-x-2">
                    <button
                      onClick={() => setShowImportModal(false)}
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

              {isLoading ? (
                <p className="text-sm text-gray-500">Loading...</p>
              ) : error ? (
                <p className="text-sm text-red-500">{error}</p>
              ) : (
                <Catalog
                  products={products}
                  categories={['All', ...new Set(products.map(p => p.category || 'General'))]}
                  selectedCategory="All"
                  setSelectedCategory={() => {}}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  loading={isLoading}
                  error={error}
                />
              )}
            </div>

            {/* Orders Management */}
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
              categories={['All', ...new Set(products.map(p => p.category || 'General'))]}
              selectedCategory="All"
              setSelectedCategory={() => {}}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              loading={isLoading}
              error={error}
            />
          </div>
        )}
      </main>

      {/* Sticky Bottom Cart Bar */}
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