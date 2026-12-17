import React from 'react';
import { Search, Package, AlertCircle } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { Product } from '../types';

interface CatalogProps {
  products: Product[];
  categories: string[];
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  loading: boolean;
  error: string | null;
}

export const Catalog: React.FC<CatalogProps> = ({
  products,
  categories,
  selectedCategory,
  setSelectedCategory,
  searchQuery,
  setSearchQuery,
  loading,
  error,
}) => {
  const { addToCart, cart } = useCart();

  const formatPrice = (cents: number, currency = 'UZS') => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'UZS',
    }).format((Number(cents) || 0) / 100);
  };

  return (
    <div className="pb-24">
      {/* Search & Category Filter Header */}
      <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-md border-b border-gray-100 px-4 py-3 shadow-sm">
        <div className="relative mb-3">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
            <Search className="w-4 h-4" />
          </span>
          <input
            type="text"
            placeholder="Search products..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>

        {/* Category Chips */}
        <div className="flex space-x-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                selectedCategory === cat
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-gray-400">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-sm">Loading catalog...</p>
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center my-8">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
            <h3 className="font-semibold text-red-800 mb-1">Failed to load products</h3>
            <p className="text-xs text-red-600 mb-4">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-medium hover:bg-red-700 transition"
            >
              Retry Connection
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-20">
            <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <h3 className="font-semibold text-gray-700 mb-1">No products found</h3>
            <p className="text-xs text-gray-400">Try checking another category or search term.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {products.map((product) => {
              const inCartItem = cart.find((item) => item.product_id === product.id);
              const qtyInCart = inCartItem ? inCartItem.quantity : 0;
              const isOutOfStock = product.stock_quantity <= 0;
              const isMaxReached = qtyInCart >= product.stock_quantity;

              return (
                <div
                  key={product.id}
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition-all group"
                >
                  <div>
                    <div className="relative aspect-square bg-gray-100 overflow-hidden">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-300 bg-gray-50">
                          <Package className="w-10 h-10" />
                        </div>
                      )}
                      {isOutOfStock && (
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center">
                          <span className="bg-white/90 text-gray-800 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider">
                            Out of Stock
                          </span>
                        </div>
                      )}
                      {qtyInCart > 0 && (
                        <span className="absolute top-2 right-2 bg-blue-600 text-white text-[11px] font-bold w-6 h-6 rounded-full flex items-center justify-center shadow-md">
                          {qtyInCart}
                        </span>
                      )}
                    </div>

                    <div className="p-3">
                      <span className="text-[10px] font-semibold text-blue-600 uppercase tracking-wider block mb-0.5">
                        {product.category || 'General'}
                      </span>
                      <h4 className="font-medium text-gray-800 text-xs sm:text-sm line-clamp-2 mb-1">
                        {product.title}
                      </h4>
                      <p className="text-gray-500 text-[11px] line-clamp-1 mb-2">
                        {product.description || 'Quality item'}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 pt-0 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-gray-900 text-xs sm:text-sm">
                        {formatPrice(product.price_cents, product.currency)}
                      </span>
                    </div>
                    <button
                      onClick={() => addToCart(product)}
                      disabled={isOutOfStock || isMaxReached}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                        isOutOfStock || isMaxReached
                          ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                          : 'bg-blue-600 text-white hover:bg-blue-700 active:scale-95 shadow-sm shadow-blue-500/20'
                      }`}
                    >
                      {isOutOfStock ? 'Out' : isMaxReached ? 'Max' : qtyInCart > 0 ? '+ Add More' : 'Add'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
