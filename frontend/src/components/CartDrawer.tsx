import React, { useState } from 'react';
import { X, Trash2, Plus, Minus, ShoppingBag, ArrowRight } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { createOrder } from '../services/apiClient';

type OrderItem = {
  product_id: string;
  quantity: number;
  unit_price_cents: number;
  product: {
    id: string;
    title: string;
    image_url?: string;
  };
};

type CreatedOrder = {
  id: string;
  order_number: string;
  status: string;
  total_cents: number;
  currency: string;
  customer_note?: string;
  created_at: string;
  updated_at: string;
  order_items: OrderItem[];
};

export const CartDrawer: React.FC = () => {
  const { cart, removeFromCart, updateQuantity, clearCart, isCartOpen, setIsCartOpen } = useCart();
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const formatPrice = (cents: number, currency = 'UZS') => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'UZS',
    }).format(cents / 100);
  };

  if (!isCartOpen) return null;

  const submitOrder = async () => {
    setCheckoutLoading(true);
    setCheckoutError(null);

    try {
      // Build payload from cart
      const productIds = cart.map(item => item.product_id);
      const quantities = cart.map(item => item.quantity);

      const payload = {
        user_id: '',
        product_ids: productIds,
        quantities,
        customer_note: '',
      };

      const createdOrder = await createOrder(payload);
      setOrder(createdOrder);
      clearCart();
    } catch (err: any) {
      setCheckoutError(err.message || 'Failed to create order. Please try again.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        onClick={() => setIsCartOpen(false)}
      />

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <div className="flex items-center space-x-2">
              <ShoppingBag className="w-5 h-5 text-blue-600" />
              <h2 className="font-bold text-gray-900 text-base">Your Cart</h2>
              <span className="bg-blue-100 text-blue-700 text-xs font-semibold px-2 py-0.5 rounded-full">
                {cart.reduce((sum, item) => sum + item.quantity, 0)}
              </span>
            </div>
            <button
              onClick={() => setIsCartOpen(false)}
              className="p-1.5 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {cart.length === 0 && order ? (
              <div className="text-center py-12 px-4 bg-green-50 border border-green-200 rounded-2xl">
                <div className="w-12 h-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-3 text-xl font-bold">✓</div>
                <h3 className="font-bold text-gray-900 text-base mb-1">Buyurtmangiz qabul qilindi!</h3>
                <p className="text-xs text-gray-600 mb-3">Buyurtma raqami: <span className="font-mono font-semibold text-gray-900">{order.order_number}</span></p>
                <p className="text-sm font-bold text-green-700 mb-5">Jami: {formatPrice(order.total_cents, order.currency)}</p>
                <button
                  onClick={() => { setOrder(null); setIsCartOpen(false); }}
                  className="px-5 py-2.5 bg-green-600 text-white rounded-xl text-xs font-medium hover:bg-green-700 transition"
                >
                  Yopish
                </button>
              </div>
            ) : cart.length === 0 ? (
              <div className="text-center py-20">
                <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <h3 className="font-semibold text-gray-700 mb-1">Your cart is empty</h3>
                <p className="text-xs text-gray-400 mb-6">Add items from the store catalog to get started.</p>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-medium hover:bg-blue-700 transition"
                >
                  Browse Catalog
                </button>
              </div>
            ) : (
              <>
                <div className="flex justify-between items-center pb-2">
                  <span className="text-xs text-gray-400">Review selected items</span>
                  <button
                    onClick={clearCart}
                    className="text-xs text-red-500 hover:text-red-700 font-medium flex items-center space-x-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Cart</span>
                  </button>
                </div>

                {cart.map(item => (
                  <div
                    key={item.product_id}
                    className="flex items-center space-x-3 bg-gray-50 p-3 rounded-2xl border border-gray-100"
                  >
                    <div className="w-16 h-16 bg-white rounded-xl overflow-hidden flex-shrink-0 border border-gray-100">
                      {item.product.image_url ? (
                        <img
                          src={item.product.image_url}
                          alt={item.product.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-300">
                          <ShoppingBag className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium text-gray-800 text-xs truncate">{item.product.title}</h4>
                      <p className="text-xs font-bold text-gray-900 mt-0.5">
                        {formatPrice(item.unit_price_cents, item.product.currency)}
                      </p>

                      <div className="flex items-center space-x-2 mt-2">
                        <div className="flex items-center border border-gray-200 bg-white rounded-lg overflow-hidden">
                          <button
                            onClick={() => updateQuantity(item.product_id, item.quantity - 1)}
                            className="p-1 text-gray-500 hover:bg-gray-100 transition"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2.5 text-xs font-semibold text-gray-800">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.product_id, item.quantity + 1)}
                            className="p-1 text-gray-500 hover:bg-gray-100 transition"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        <button
                          onClick={() => removeFromCart(item.product_id)}
                          className="text-gray-400 hover:text-red-500 p-1 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>

          {/* Footer / Checkout CTA / Order Confirmation */}
          {cart.length > 0 ? (
            <div className="border-t border-gray-100 p-6 bg-white space-y-4">
              {order ? (
                // Order confirmation screen
                <div>
                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-xl text-gray-900">Order Confirmed</h3>
                      <button
                        onClick={() => setIsCartOpen(false)}
                        className="text-gray-400 hover:text-gray-600 transition"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="bg-gray-50 rounded-lg p-4">
                      <p className="font-medium text-gray-700">Order Number: <span className="text-blue-600 font-mono">{order.order_number}</span></p>
                      <p className="text-gray-500">Status: {order.status}</p>
                      {order.customer_note && <p className="text-gray-500 mt-1">Note: {order.customer_note}</p>}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {order.order_items.map((item: OrderItem, idx: number) => (
                        <div
                          key={idx}
                          className="bg-white rounded p-3"
                        >
                          <p className="text-xs text-gray-500">{item.product.title}</p>
                          <p className="text-xs font-bold">{item.quantity} × {formatPrice(item.unit_price_cents)}</p>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-between text-base font-bold text-gray-900 pt-4 border-t border-gray-100">
                      <span>Total</span>
                      <span>{formatPrice(order.total_cents)}</span>
                    </div>

                    <button
                      onClick={() => setIsCartOpen(false)}
                      className="w-full py-2.5 bg-green-600 text-white rounded-xl font-medium text-sm hover:bg-green-700 transition"
                    >
                      View Order Details
                    </button>
                  </div>
                </div>
              ) : (
                // Checkout form
                <div>
                  <div className="space-y-4">
                    <div className="text-xs text-gray-500">Shipping via Telegram Mini App</div>

                    <button
                      onClick={() => submitOrder()}
                      className="w-full py-3.5 bg-blue-600 text-white rounded-xl font-semibold text-sm hover:bg-blue-700 active:scale-[0.98] transition flex items-center justify-center space-x-2 shadow-lg shadow-blue-500/25"
                      disabled={checkoutLoading}
                    >
                      {checkoutLoading ? (
                        <>
                          <span>Creating order...</span>
                          <span className="w-3 h-3 animate-spin border-2 border-white rounded-full" />
                        </>
                      ) : (
                        <>
                          <span>Proceed to Checkout</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    {checkoutError && (
                      <div className="bg-red-50 border-l-4 border-red-500 p-3 text-sm text-red-700">
                        {checkoutError}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};