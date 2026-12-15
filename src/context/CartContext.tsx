'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { MenuItem, CartItem, CustomerDetails, Order, PaymentMethod } from '@/types';
import { useTracking } from '@/components/tracking/TrackingProvider';
import { getMetaTrackingContext } from '@/lib/tracking/pixel-tracker';

interface CartContextType {
  items: CartItem[];
  cartOutletSlug: string | null;
  setCartOutletSlug: (slug: string | null) => void;
  addItem: (item: MenuItem, quantity?: number, outletSlug?: string) => void;
  removeItem: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  clearCart: () => void;
  itemCount: number;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  setDeliveryFee: (fee: number) => void;
  deliveryQuote: any | null;
  setDeliveryQuote: (quote: any | null) => void;
  total: number;
  appliedCoupon: string | null;
  applyCoupon: (code: string, discountPercentage: number) => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  instantCheckoutRequested: boolean;
  setInstantCheckoutRequested: (requested: boolean) => void;
  submitOrder: (
    outletSlug: string,
    campaignSlug: string | undefined,
    customer: CustomerDetails,
    paymentMethod: PaymentMethod
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
  verifyRazorpayPayment: (
    razorpay_order_id: string,
    razorpay_payment_id: string,
    razorpay_signature: string,
    outletSlug: string,
    campaignSlug: string | undefined,
    customer: CustomerDetails,
    paymentMethod?: PaymentMethod
  ) => Promise<{ success: boolean; order?: Order; error?: string }>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [cartOutletSlug, setCartOutletSlug] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [instantCheckoutRequested, setInstantCheckoutRequested] = useState(false);
  const [customDeliveryFee, setCustomDeliveryFee] = useState<number | null>(null);
  const [deliveryQuote, setDeliveryQuote] = useState<any | null>(null);
  const tracking = useTracking();

  // Load cart from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('pnr_cart');
      if (saved) {
        setItems(JSON.parse(saved));
      }
      const savedOutlet = localStorage.getItem('pnr_cart_outlet');
      if (savedOutlet) {
        setCartOutletSlug(savedOutlet);
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get('checkout') === '1') {
        setIsCartOpen(true);
        params.delete('checkout');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch (e) {
      console.warn('Failed to parse cart storage', e);
    }
  }, []);

  // Save cart changes
  useEffect(() => {
    try {
      localStorage.setItem('pnr_cart', JSON.stringify(items));
      if (cartOutletSlug) {
        localStorage.setItem('pnr_cart_outlet', cartOutletSlug);
      } else {
        localStorage.removeItem('pnr_cart_outlet');
      }
    } catch (e) {
      console.warn('Failed to save cart storage', e);
    }
  }, [items, cartOutletSlug]);

  const addItem = (item: MenuItem, quantity = 1, outletSlug?: string) => {
    // Validate live availability and stock quantity before adding
    if (
      item.isAvailable === false ||
      (typeof item.stockQuantity === 'number' && item.stockQuantity <= 0)
    ) {
      console.warn(`Cannot add sold-out item "${item.name}" to basket`);
      return;
    }

    if (outletSlug && !cartOutletSlug) {
      setCartOutletSlug(outletSlug);
    }

    setItems((prev) => {
      const existing = prev.find((i) => i.item.id === item.id);
      if (existing) {
        return prev.map((i) =>
          i.item.id === item.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [...prev, { item, quantity }];
    });

    tracking.trackAddToCart({
      id: item.id,
      name: item.name,
      price: item.price,
      quantity,
    });
  };

  const removeItem = (itemId: string) => {
    setItems((prev) => {
      const remaining = prev.filter((i) => i.item.id !== itemId);
      if (remaining.length === 0) {
        setCartOutletSlug(null);
      }
      return remaining;
    });
  };

  const updateQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(itemId);
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.item.id === itemId ? { ...i, quantity } : i))
    );
  };

  const clearCart = () => {
    setItems([]);
    setAppliedCoupon(null);
    setDiscountPercent(0);
    setCartOutletSlug(null);
    try {
      localStorage.removeItem('pnr_cart_outlet');
    } catch {}
  };

  const applyCoupon = (code: string, discountPercentage: number) => {
    setAppliedCoupon(code);
    setDiscountPercent(discountPercentage);
  };

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.item.price * i.quantity, 0);
  const discount = Math.round((subtotal * discountPercent) / 100);
  // Delivery Fee: 100% Free Doorstep Delivery for customers (delivery fee is never charged to the customer)
  const deliveryFee = 0;
  const total = Math.max(0, subtotal - discount);

  // Synchronize active basket with first-party cart session tracking
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.pathname.startsWith('/admin')) return;

    const cartSessionItems = items.map((i) => ({
      id: i.item.id,
      name: i.item.name,
      price: i.item.price,
      quantity: i.quantity,
      total: i.item.price * i.quantity,
      image: i.item.image,
      variant: i.item.category,
    }));

    tracking.trackCartSessionUpdate({
      outletSlug: cartOutletSlug || undefined,
      items: cartSessionItems,
      total,
      itemCount,
      funnelStage: items.length > 0 ? 'ADDED_TO_CART' : 'VISITOR',
    });
  }, [items, cartOutletSlug, total, itemCount, tracking]);

  const submitOrder = async (
    outletSlug: string,
    campaignSlug: string | undefined,
    customer: CustomerDetails,
    paymentMethod: PaymentMethod
  ) => {
    try {
      tracking.trackInitiateCheckout(total, itemCount);

      const orderPayload = {
        outletSlug,
        campaignSlug,
        customer,
        items: items.map((i) => ({
          itemId: i.item.id,
          name: i.item.name,
          price: i.item.price,
          quantity: i.quantity,
          total: i.item.price * i.quantity,
        })),
        subtotal,
        discount,
        deliveryFee,
        deliveryQuote,
        total,
        paymentMethod,
      };

      const res = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.message || 'Failed to place order' };
      }

      // Track conversion
      tracking.trackPurchase(data.order.orderNumber, total, items);

      clearCart();
      setIsCartOpen(false);

      return { success: true, order: data.order };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error placing order';
      return { success: false, error: msg };
    }
  };

  const verifyRazorpayPayment = async (
    razorpay_order_id: string,
    razorpay_payment_id: string,
    razorpay_signature: string,
    outletSlug: string,
    campaignSlug: string | undefined,
    customer: CustomerDetails,
    paymentMethod: PaymentMethod = 'UPI'
  ) => {
    try {
      const orderPayload = {
        outletSlug,
        campaignSlug,
        customer,
        items: items.map((i) => ({
          itemId: i.item.id,
          name: i.item.name,
          price: i.item.price,
          quantity: i.quantity,
          total: i.item.price * i.quantity,
        })),
        subtotal,
        discount,
        deliveryFee,
        deliveryQuote,
        total,
        paymentMethod,
      };

      const metaAttribution = getMetaTrackingContext();

      const res = await fetch('/api/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
          orderPayload,
          metaAttribution,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.message || 'Payment verification failed' };
      }

      // Boost browser-side Meta Pixel Advanced Matching using authoritative Magic Checkout customer details
      tracking.identifyCustomer({
        phone: data.order?.customer?.phone || customer.phone,
        email: data.order?.customer?.email || customer.email,
        name: data.order?.customer?.name || customer.name,
        pincode: data.order?.customer?.pincode || customer.pincode,
      });

      // Track conversion with authoritative settled total
      const settledValue = typeof data.order?.total === 'number' ? data.order.total : total;
      tracking.trackPurchase(data.order.orderNumber, settledValue, items);

      clearCart();
      setIsCartOpen(false);

      return { success: true, order: data.order };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error verifying payment';
      return { success: false, error: msg };
    }
  };

  return (
    <CartContext.Provider
      value={{
        items,
        cartOutletSlug,
        setCartOutletSlug,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        itemCount,
        subtotal,
        discount,
        deliveryFee: 0,
        setDeliveryFee: () => setCustomDeliveryFee(0),
        deliveryQuote,
        setDeliveryQuote,
        total,
        appliedCoupon,
        applyCoupon,
        isCartOpen,
        setIsCartOpen,
        instantCheckoutRequested,
        setInstantCheckoutRequested,
        submitOrder,
        verifyRazorpayPayment,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
