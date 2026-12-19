import React, { useState, useEffect, useCallback } from 'react';
import { X, Trash2, Plus, Minus, ShoppingBag, ArrowRight } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { createOrder } from '../services/apiClient';

type CreatedOrder = {
  id: string;
  order_number: string;
  status: string;
  total_cents: number;
  currency: string;
  customer_note?: string | null;
  created_at: string;
  updated_at: string;
};

export const CartDrawer: React.FC = () => {
  const { cart, removeFromCart, updateQuantity, clearCart, isCartOpen, setIsCartOpen } = useCart();
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [customerNote, setCustomerNote] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const formatPrice = useCallback((cents: number, currency = 'UZS') => {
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
  }, []);

  const handleClose = useCallback(() => {
    if (checkoutLoading) return;
    setOrder(null);
    setCheckoutError(null);
    setIsCartOpen(false);
  }, [checkoutLoading, setIsCartOpen]);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCartOpen, handleClose]);

  if (!isCartOpen) return null;

  const totalItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalCents = cart.reduce(
    (sum, item) => sum + item.unit_price_cents * item.quantity,
    0
  );
  const activeCurrency = cart[0]?.product?.currency || 'UZS';

  const handleDecreaseQty = (productId: string, currentQty: number) => {
    if (checkoutLoading) return;
    if (currentQty <= 1) {
      removeFromCart(productId);
    } else {
      updateQuantity(productId, currentQty - 1);
    }
  };

  const handleIncreaseQty = (productId: string, currentQty: number, stockQuantity?: number) => {
    if (checkoutLoading) return;
    if (typeof stockQuantity === 'number' && currentQty >= stockQuantity) return;
    updateQuantity(productId, currentQty + 1);
  };

  const submitOrder = async () => {
    if (cart.length === 0 || checkoutLoading) return;

    setCheckoutLoading(true);
    setCheckoutError(null);

    try {
      const payload = {
        product_ids: cart.map((item) => item.product_id),
        quantities: cart.map((item) => item.quantity),
        customer_note: customerNote.trim() || undefined,
      };

      const createdOrder = await createOrder(payload);
      setOrder(createdOrder);
      setCustomerNote('');
      clearCart();
    } catch (err: any) {
      setCheckoutError(
        err?.message || 'Buyurtma yaratishda xatolik yuz berdi. Qayta urinib ko‘ring.'
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Savatingiz"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        onClick={handleClose}
      />

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <div className="flex items-center space-x-2">
              <ShoppingBag className="w-5 h-5 text-blue-600" />
              <h2 className="font-bold text-gray-900 text-base">Savatingiz</h2>
              <span className="bg-blue-100 text-blue-700 text-xs font-semibold px-2 py-0.5 rounded-full">
                {totalItemsCount}
              </span>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={checkoutLoading}
              aria-label="Savatni yopish"
              className="p-1.5 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {cart.length === 0 && order ? (
              <div className="text-center py-12 px-4 bg-green-50 border border-green-200 rounded-2xl">
                <div className="w-12 h-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-3 text-xl font-bold">
                  ✓
                </div>
                <h3 className="font-bold text-gray-900 text-base mb-1">
                  Buyurtmangiz qabul qilindi!
                </h3>
                <p className="text-xs text-gray-600 mb-2">
                  Buyurtma raqami:{' '}
                  <span className="font-mono font-semibold text-gray-900">
                    {order.order_number}
                  </span>
                </p>
                {order.customer_note && (
                  <p className="text-xs text-gray-500 mb-2">Izoh: {order.customer_note}</p>
                )}
                <p className="text-sm font-bold text-green-700 mb-5">
                  Jami: {formatPrice(order.total_cents, order.currency || 'UZS')}
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2.5 bg-green-600 text-white rounded-xl text-xs font-medium hover:bg-green-700 transition"
                >
                  Yopish
                </button>
              </div>
            ) : cart.length === 0 ? (
              <div className="text-center py-20">
                <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <h3 className="font-semibold text-gray-700 mb-1">Savatingiz bo‘sh</h3>
                <p className="text-xs text-gray-400 mb-6">
                  Boshlash uchun katalogdan mahsulot qo‘shing.
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-medium hover:bg-blue-700 transition"
                >
                  Katalogni ko‘rish
                </button>
              </div>
            ) : (
              <>
                <div className="flex justify-between items-center pb-2">
                  <span className="text-xs text-gray-400">Tanlangan mahsulotlar</span>
                  <button
                    type="button"
                    onClick={clearCart}
                    disabled={checkoutLoading}
                    className="text-xs text-red-500 hover:text-red-700 font-medium flex items-center space-x-1 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Tozalash</span>
                  </button>
                </div>

                {cart.map((item) => {
                  const stockQty = item.product?.stock_quantity;
                  const isAtStockLimit =
                    typeof stockQty === 'number' && item.quantity >= stockQty;

                  return (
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
                        <h4 className="font-medium text-gray-800 text-xs truncate">
                          {item.product.title}
                        </h4>
                        <p className="text-xs font-bold text-gray-900 mt-0.5">
                          {formatPrice(item.unit_price_cents, item.product.currency)}
                        </p>

                        <div className="flex items-center space-x-2 mt-2">
                          <div className="flex items-center border border-gray-200 bg-white rounded-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleDecreaseQty(item.product_id, item.quantity)}
                              disabled={checkoutLoading}
                              aria-label="Miqdorni kamaytirish"
                              className="p-1 text-gray-500 hover:bg-gray-100 transition disabled:opacity-40"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2.5 text-xs font-semibold text-gray-800">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleIncreaseQty(item.product_id, item.quantity, stockQty)
                              }
                              disabled={checkoutLoading || isAtStockLimit}
                              aria-label="Miqdorni oshirish"
                              title={isAtStockLimit ? 'Maksimal zaxira chegarasi' : undefined}
                              className="p-1 text-gray-500 hover:bg-gray-100 transition disabled:opacity-40"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeFromCart(item.product_id)}
                            disabled={checkoutLoading}
                            aria-label="Mahsulotni o'chirish"
                            className="text-gray-400 hover:text-red-500 p-1 transition disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="pt-2">
                  <textarea
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    disabled={checkoutLoading}
                    placeholder="Buyurtma uchun izoh (ixtiyoriy)..."
                    rows={2}
                    className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-gray-50"
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer / Checkout */}
          {cart.length > 0 && (
            <div className="border-t border-gray-100 p-6 bg-white space-y-4">
              <div className="flex justify-between text-sm font-bold text-gray-900">
                <span>Jami</span>
                <span>{formatPrice(subtotalCents, activeCurrency)}</span>
              </div>

              <button
                type="button"
                onClick={submitOrder}
                className="w-full py-3.5 bg-blue-600 text-white rounded-xl font-semibold text-sm hover:bg-blue-700 active:scale-[0.98] transition flex items-center justify-center space-x-2 shadow-lg shadow-blue-500/25 disabled:opacity-60"
                disabled={checkoutLoading}
              >
                {checkoutLoading ? (
                  <>
                    <span>Buyurtma yaratilmoqda...</span>
                    <span className="w-3.5 h-3.5 animate-spin border-2 border-white border-t-transparent rounded-full" />
                  </>
                ) : (
                  <>
                    <span>Buyurtma berish</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {checkoutError && (
                <div className="bg-red-50 border-l-4 border-red-500 p-3 text-xs text-red-700 rounded">
                  {checkoutError}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
