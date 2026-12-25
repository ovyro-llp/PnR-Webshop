'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { OUTLETS, CAMPAIGNS } from '@/lib/data/mock-data';
import { Order, Campaign, Outlet } from '@/types';
import {
  ShoppingBag,
  Store,
  DollarSign,
  Truck,
  Filter,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  Clock,
  Phone,
  MapPin,
  Send,
  Eye,
  Bell,
  CheckCheck,
  RotateCcw,
  X,
} from 'lucide-react';

export default function AdminPage() {
  const { user } = useAuth();
  const adminUser = user && user.role === 'ADMIN' ? user : null;
  const isOutletManager = Boolean(
    adminUser?.outletAccess && !adminUser.outletAccess.includes('all')
  );

  const [activeTab, setActiveTab] = useState<'orders' | 'dispatch'>('orders');
  const [outlets, setOutlets] = useState<Outlet[]>(OUTLETS);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOutletFilter, setSelectedOutletFilter] = useState<string>(
    adminUser?.outletAccess && !adminUser.outletAccess.includes('all') ? adminUser.outletAccess[0] : 'all'
  );
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isOutletManager && adminUser?.outletAccess?.[0]) {
      setSelectedOutletFilter(adminUser.outletAccess[0]);
    }
  }, [isOutletManager, adminUser]);

  const fetchOrders = async () => {
    setIsLoading(true);
    try {
      const url =
        selectedOutletFilter === 'all'
          ? '/api/orders/list'
          : `/api/orders/list?outlet=${selectedOutletFilter}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        let ackSet = new Set<string>();
        try {
          const stored = localStorage.getItem('pnr_acknowledged_orders');
          if (stored) {
            const arr = JSON.parse(stored);
            if (Array.isArray(arr)) ackSet = new Set(arr);
          }
        } catch {}

        const reconciled = data.orders.map((o: Order) =>
          ackSet.has(o.id) || (o.orderNumber && ackSet.has(o.orderNumber))
            ? { ...o, isRead: true }
            : o
        );
        setOrders(reconciled);
      }
    } catch (e) {
      console.error('Failed to fetch orders', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetch('/api/outlets')
      .then((r) => r.json())
      .then((data) => {
        if (data.success && Array.isArray(data.outlets) && data.outlets.length > 0) {
          setOutlets(data.outlets);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 10000);
    return () => clearInterval(interval);
  }, [selectedOutletFilter]);

  const [isSyncingMangwale, setIsSyncingMangwale] = useState(false);
  const [isSyncingRazorpay, setIsSyncingRazorpay] = useState(false);
  const [refundingOrderId, setRefundingOrderId] = useState<string | null>(null);
  const [dispatchModalOrder, setDispatchModalOrder] = useState<Order | null>(null);
  const [selectedPickupOutletSlug, setSelectedPickupOutletSlug] = useState<string>('');
  const [isDispatchingModal, setIsDispatchingModal] = useState(false);

  const openDispatchModal = (order: Order) => {
    setDispatchModalOrder(order);
    setSelectedPickupOutletSlug(order.outletSlug || outlets[0]?.slug || 'cycle-circle');
  };

  const handleConfirmDispatchFromModal = async () => {
    if (!dispatchModalOrder || !selectedPickupOutletSlug) return;
    setIsDispatchingModal(true);
    const ok = await handleUpdateOrderStatus(
      dispatchModalOrder.id,
      'DISPATCHED',
      selectedPickupOutletSlug
    );
    setIsDispatchingModal(false);
    if (ok) {
      setDispatchModalOrder(null);
    }
  };

  const handleRefundOrder = async (order: Order) => {
    const confirmed = window.confirm(
      `Refund ₹${order.total} to ${order.customer.name} (${order.customer.phone}) for order ${order.orderNumber}?\n\nThis will immediately initiate a Razorpay refund and mark the order Cancelled.`
    );
    if (!confirmed) return;

    setRefundingOrderId(order.id);
    try {
      const res = await fetch('/api/payments/razorpay/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          reason: `Admin refund for ${order.orderNumber}`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(
          `✓ Refunded ₹${data.amountRupees} for ${order.orderNumber} (${data.refundId})`
        );
        fetchOrders();
      } else {
        setStatusMessage(`⚠️ Refund failed: ${data.message || 'Unknown error'}`);
      }
      setTimeout(() => setStatusMessage(''), 5500);
    } catch (e) {
      console.error('Razorpay refund error', e);
      setStatusMessage('⚠️ Failed to initiate Razorpay refund');
      setTimeout(() => setStatusMessage(''), 4000);
    } finally {
      setRefundingOrderId(null);
    }
  };

  const handleSyncFromRazorpay = async () => {
    setIsSyncingRazorpay(true);
    try {
      const res = await fetch('/api/payments/razorpay/sync', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(
          data.syncedCount > 0
            ? `✓ Synced ${data.syncedCount} paid order(s) from Razorpay`
            : '✓ Razorpay sync complete — all recent paid orders are up to date'
        );
        fetchOrders();
      } else {
        setStatusMessage(`⚠️ Razorpay Sync: ${data.message || 'Failed'}`);
      }
      setTimeout(() => setStatusMessage(''), 4500);
    } catch (e) {
      console.error('Razorpay sync error', e);
      setStatusMessage('⚠️ Failed to sync orders from Razorpay');
      setTimeout(() => setStatusMessage(''), 4000);
    } finally {
      setIsSyncingRazorpay(false);
    }
  };

  // Real-time synchronization with Mangwale Logistics API
  const handleSyncMangwaleStatus = async (orderId?: string) => {
    setIsSyncingMangwale(true);
    try {
      if (orderId) {
        const res = await fetch(`/api/logistics/mangwale?orderId=${encodeURIComponent(orderId)}`);
        const data = await res.json();
        if (data.success) {
          setStatusMessage(`✓ Real-time status synced with Mangwale for Order #${data.order?.orderNumber || orderId}`);
          fetchOrders();
        } else {
          setStatusMessage(`⚠️ Mangwale sync: ${data.message || 'No update available'}`);
        }
      } else {
        const res = await fetch('/api/logistics/mangwale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'SYNC_ALL', outletSlug: selectedOutletFilter }),
        });
        const data = await res.json();
        if (data.success) {
          setStatusMessage(`✓ ${data.message}`);
          fetchOrders();
        } else {
          setStatusMessage(`⚠️ Mangwale sync failed: ${data.message}`);
        }
      }
      setTimeout(() => setStatusMessage(''), 4000);
    } catch (e) {
      console.error('Mangwale sync error', e);
      setStatusMessage('⚠️ Could not connect to Mangwale sync service');
      setTimeout(() => setStatusMessage(''), 4000);
    } finally {
      setIsSyncingMangwale(false);
    }
  };

  // Dispatch order to Mangwale
  const handleDispatchToMangwale = async (orderId: string) => {
    setIsSyncingMangwale(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/retry-dispatch`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(
          `✓ Order successfully dispatched to Mangwale (${data.order?.mangwale?.taskId || 'Task Created'})`
        );
        fetchOrders();
      } else {
        setStatusMessage(`⚠️ Mangwale Dispatch: ${data.message}`);
      }
      setTimeout(() => setStatusMessage(''), 4500);
    } catch (e) {
      console.error('Mangwale dispatch error', e);
      setStatusMessage('⚠️ Failed to dispatch to Mangwale');
      setTimeout(() => setStatusMessage(''), 4000);
    } finally {
      setIsSyncingMangwale(false);
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    newStatus: Order['orderStatus'],
    pickupOutletSlug?: string
  ): Promise<boolean> => {
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderStatus: newStatus,
          ...(pickupOutletSlug ? { pickupOutletSlug } : {}),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(
          data.mangwaleDispatched && data.order?.mangwale?.taskId
            ? `✓ Ready for Dispatch — Mangwale rider booked (${data.order.mangwale.taskId})`
            : `✓ Order status updated: ${newStatus.replace(/_/g, ' ')}`
        );
        fetchOrders();
        setTimeout(() => setStatusMessage(''), 4500);
        return true;
      } else {
        setStatusMessage(`⚠️ ${data.message || 'Failed to update order status'}`);
        setTimeout(() => setStatusMessage(''), 5000);
        return false;
      }
    } catch (err) {
      console.error('Failed to update order status', err);
      setStatusMessage('⚠️ Network error while updating order status');
      setTimeout(() => setStatusMessage(''), 4500);
      return false;
    }
  };

  const handleMarkOrderAsRead = async (orderId: string) => {
    // 1. Optimistic Local Update
    try {
      const stored = localStorage.getItem('pnr_acknowledged_orders');
      const arr = stored ? JSON.parse(stored) : [];
      if (!arr.includes(orderId)) {
        arr.push(orderId);
        localStorage.setItem('pnr_acknowledged_orders', JSON.stringify(arr));
      }
    } catch {}

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId || o.orderNumber === orderId
          ? { ...o, isRead: true, readAt: new Date().toISOString() }
          : o
      )
    );
    window.dispatchEvent(new CustomEvent('pnr-order-read', { detail: { orderId } }));
    setStatusMessage(`✓ Order marked as read`);
    setTimeout(() => setStatusMessage(''), 3000);

    // 2. Background Sync
    try {
      await fetch(`/api/orders/${orderId}/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          readBy: adminUser?.name || adminUser?.email || 'Cafe Manager',
        }),
      }).catch(() => {});
    } catch (err) {
      console.warn('Background sync error:', err);
    }
  };

  // Sync when an order is marked read from the floating audio alert banner
  useEffect(() => {
    const handleReadEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ orderId: string }>;
      if (customEvent.detail?.orderId) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === customEvent.detail.orderId || o.orderNumber === customEvent.detail.orderId
              ? { ...o, isRead: true, readAt: new Date().toISOString() }
              : o
          )
        );
      }
    };
    window.addEventListener('pnr-order-read', handleReadEvent);
    return () => window.removeEventListener('pnr-order-read', handleReadEvent);
  }, []);

  // Strictly filter to confirmed, paid or refunded orders (Zero Awaiting Payment / uncompleted checkouts)
  const confirmedOrders = orders.filter(
    (o) =>
      o.orderStatus !== 'AWAITING_PAYMENT' &&
      (o.paymentStatus === 'COMPLETED' || o.paymentStatus === 'REFUNDED')
  );

  const filteredOrders =
    selectedOutletFilter === 'all'
      ? confirmedOrders
      : confirmedOrders.filter((o) => o.outletSlug === selectedOutletFilter);

  const totalRevenue = filteredOrders
    .filter((o) => o.paymentStatus === 'COMPLETED')
    .reduce((sum, o) => sum + o.total, 0);

  const getStatusBadge = (status: Order['orderStatus']) => {
    switch (status) {
      case 'RECEIVED':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">Received</span>;
      case 'PREPARING':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-blue-50 text-blue-800 border border-blue-200">Baking Fresh</span>;
      case 'DISPATCHED':
      case 'OUT_FOR_DELIVERY':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-indigo-50 text-indigo-800 border border-indigo-200">Out for Delivery</span>;
      case 'DELIVERED':
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">Delivered</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-stone-100 text-stone-700">{status}</span>;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-200/80 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-stone-100 text-stone-900 border border-stone-200">
              <ShoppingBag className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 tracking-tight">
              Live Orders &amp; Dispatch Fleet
            </h1>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            Real-time customer bakery orders, outlet settlements, and live delivery tracking
          </p>
        </div>

        {/* Outlet Filter & Refresh */}
        <div className="flex items-center gap-2.5">
          {isOutletManager ? (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3.5 py-1.5 rounded-full text-xs font-semibold text-amber-900 shadow-2xs">
              <Store className="w-3.5 h-3.5 text-amber-700" />
              <span>{outlets.find((o) => o.slug === selectedOutletFilter)?.name.replace("Puffs 'n' Rolls - ", '') || 'Your Outlet'}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-full border border-stone-200 text-xs shadow-2xs">
              <Filter className="w-3.5 h-3.5 text-stone-400" />
              <select
                value={selectedOutletFilter}
                onChange={(e) => setSelectedOutletFilter(e.target.value)}
                className="bg-transparent text-stone-800 font-medium focus:outline-none cursor-pointer"
              >
                <option value="all">All Outlets (HQ View)</option>
                {outlets.map((o) => (
                  <option key={o.slug} value={o.slug}>
                    {o.name.replace("Puffs 'n' Rolls - ", '')}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={handleSyncFromRazorpay}
            disabled={isSyncingRazorpay}
            className="px-3.5 py-1.5 bg-white hover:bg-stone-50 disabled:opacity-60 text-stone-800 border border-stone-200 rounded-full text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
            title="Backfill missing paid orders from Razorpay"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingRazorpay ? 'animate-spin' : ''}`} />
            <span>{isSyncingRazorpay ? 'Syncing...' : 'Sync Razorpay'}</span>
          </button>

          <button
            onClick={fetchOrders}
            className="p-2 bg-white hover:bg-stone-50 text-stone-600 border border-stone-200 rounded-full transition shadow-2xs cursor-pointer"
            title="Refresh Orders"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-medium flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Metric Cards - Minimalist Cream & Stone */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-stone-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-1">
          <span className="text-xs text-stone-400 block font-medium">Total Orders</span>
          <span className="text-2xl font-serif font-bold text-stone-900 block mt-1">
            {filteredOrders.length}
          </span>
          <span className="text-[11px] text-stone-500">Across Nashik outlets</span>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-stone-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-1">
          <span className="text-xs text-stone-400 block font-medium">Gross Revenue</span>
          <span className="text-2xl font-serif font-bold text-stone-900 block mt-1">
            ₹{totalRevenue.toLocaleString()}
          </span>
          <span className="text-[11px] text-emerald-700 font-medium">Order Settlements</span>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-stone-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-1">
          <span className="text-xs text-stone-400 block font-medium">Active Outlets</span>
          <span className="text-2xl font-serif font-bold text-stone-900 block mt-1">
            {outlets.length} Outlets
          </span>
          <span className="text-[11px] text-stone-500">Cycle Circle, ND Patel Rd, Gangapur Rd</span>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-stone-200/90 shadow-[0_2px_8px_rgba(0,0,0,0.02)] space-y-1">
          <span className="text-xs text-stone-400 block font-medium">Mangwale Deliveries</span>
          <span className="text-2xl font-serif font-bold text-stone-900 block mt-1">
            {filteredOrders.filter((o) => o.mangwale?.taskId && o.orderStatus !== 'DELIVERED').length} Active
          </span>
          <span className="text-[11px] text-stone-500">Real-time Mangwale Logistics</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-stone-200">
        <button
          onClick={() => setActiveTab('orders')}
          className={`pb-3 text-xs font-semibold transition border-b-2 flex items-center gap-1.5 ${
            activeTab === 'orders'
              ? 'border-stone-900 text-stone-900'
              : 'border-transparent text-stone-400 hover:text-stone-700'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Customer Orders ({filteredOrders.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('dispatch')}
          className={`pb-3 text-xs font-semibold transition border-b-2 flex items-center gap-1.5 ${
            activeTab === 'dispatch'
              ? 'border-stone-900 text-stone-900'
              : 'border-transparent text-stone-400 hover:text-stone-700'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Mangwale Deliveries ({filteredOrders.filter((o) => o.mangwale?.taskId).length})</span>
        </button>
      </div>

      {/* Orders List */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-3xl border border-stone-200 p-12 text-center space-y-2">
              <ShoppingBag className="w-8 h-8 text-stone-300 mx-auto" />
              <p className="text-sm font-serif font-semibold text-stone-700">No orders placed yet</p>
              <p className="text-xs text-stone-400">Incoming orders will appear here automatically.</p>
            </div>
          ) : (
            filteredOrders.map((order) => {
              const outlet = outlets.find((o) => o.slug === order.outletSlug);

              return (
                <div
                  key={order.id}
                  className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-4 hover:border-stone-400 transition shadow-[0_2px_8px_rgba(0,0,0,0.02)]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="font-serif font-bold text-base text-stone-900">
                        {order.orderNumber}
                      </span>
                      {getStatusBadge(order.orderStatus)}
                      {(() => {
                        const match = order.mangwale?.notes?.match(/(?:Pickup reassigned|Reassigned):\s*([a-z0-9-]+)\s*->\s*([a-z0-9-]+)/i);
                        if (!match) return null;
                        const fromSlug = match[1];
                        const fromName =
                          outlets.find((o) => o.slug === fromSlug)?.name.replace("Puffs 'n' Rolls - ", '') ||
                          fromSlug;
                        return (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-900 border border-amber-200">
                            Shifted from {fromName}
                          </span>
                        );
                      })()}
                      {order.paymentStatus === 'REFUNDED' && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-50 text-purple-800 border border-purple-200">
                          Refunded
                        </span>
                      )}
                      {!order.isRead && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 animate-pulse flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-600 animate-ping" />
                          <span>New Unread</span>
                        </span>
                      )}
                      <span className="text-[11px] text-stone-400 font-mono">
                        {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {!order.isRead ? (
                        <button
                          onClick={() => handleMarkOrderAsRead(order.id)}
                          className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                          title="Acknowledge incoming order and silence sound alert"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Read</span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-stone-400 font-mono flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-50 border border-stone-100">
                          <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Read</span>
                        </span>
                      )}
                      <span className="text-xs font-bold text-stone-900 font-mono">
                        ₹{order.total} ({order.paymentMethod})
                      </span>
                      <Link
                        href={`/${order.outletSlug}/order/${order.id}`}
                        target="_blank"
                        className="px-3 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-medium flex items-center gap-1 transition"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Track</span>
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    {/* Customer */}
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-mono tracking-wider font-semibold text-stone-400 block">
                        Customer &amp; Destination
                      </span>
                      <p className="font-semibold text-stone-900">{order.customer.name}</p>
                      <p className="text-stone-600 font-mono text-[11px]">{order.customer.phone}</p>
                      <p className="text-stone-500 text-[11px] leading-relaxed line-clamp-2">
                        {order.customer.address}, {order.customer.area}
                      </p>
                    </div>

                    {/* Items */}
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-mono tracking-wider font-semibold text-stone-400 block">
                        Items Ordered
                      </span>
                      <div className="space-y-1">
                        {order.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between text-stone-700">
                            <span>
                              {it.quantity}x {it.name}
                            </span>
                            <span className="font-mono text-stone-900">₹{it.total}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Outlet & Logistics */}
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-mono tracking-wider font-semibold text-stone-400 block">
                        Bakery Fulfillment
                      </span>
                      <p className="font-semibold text-stone-900">
                        {outlet?.name.replace("Puffs 'n' Rolls - ", '')}
                      </p>
                      <div className="p-2.5 bg-[#FAF8F5] rounded-xl border border-stone-100 space-y-1 text-[11px]">
                        <div className="flex justify-between text-stone-600">
                          <span>Fleet Status:</span>
                          <span className="font-semibold text-stone-900">
                            {order.mangwale?.status || 'PENDING'}
                          </span>
                        </div>
                        {order.mangwale?.riderName && (
                          <div className="flex justify-between text-stone-600">
                            <span>Rider:</span>
                            <span className="text-stone-900">{order.mangwale.riderName}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Kitchen & Dispatch Quick Action Bar */}
                  <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-stone-500 font-medium">
                      Status: <strong className="text-stone-800">{order.orderStatus.replace(/_/g, ' ')}</strong>
                    </div>

                    <div className="flex items-center gap-2">
                      {!order.isRead && (
                        <button
                          onClick={() => handleMarkOrderAsRead(order.id)}
                          className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-full shadow-2xs transition cursor-pointer flex items-center gap-1.5"
                          title="Acknowledge incoming order and silence sound alert"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Read</span>
                        </button>
                      )}
                      {order.paymentStatus === 'COMPLETED' && order.razorpayPaymentId && (
                        <button
                          onClick={() => handleRefundOrder(order)}
                          disabled={refundingOrderId === order.id}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-full transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                          title="Issue full Razorpay refund to customer"
                        >
                          <RotateCcw className={`w-3.5 h-3.5 ${refundingOrderId === order.id ? 'animate-spin' : ''}`} />
                          <span>{refundingOrderId === order.id ? 'Refunding...' : 'Refund'}</span>
                        </button>
                      )}
                      {order.orderStatus === 'RECEIVED' && (
                        <>
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'PREPARING')}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full shadow-2xs transition cursor-pointer"
                          >
                            Start Baking
                          </button>
                          <button
                            onClick={() => openDispatchModal(order)}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-full shadow-2xs transition cursor-pointer"
                          >
                            Ready for Dispatch
                          </button>
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'CANCELLED')}
                            className="px-3 py-1.5 bg-stone-100 hover:bg-red-50 text-stone-600 hover:text-red-700 text-xs font-medium rounded-full transition cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}

                      {order.orderStatus === 'PREPARING' && (
                        <>
                          <button
                            onClick={() => openDispatchModal(order)}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-full shadow-2xs transition cursor-pointer"
                          >
                            Ready for Dispatch
                          </button>
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'CANCELLED')}
                            className="px-3 py-1.5 bg-stone-100 hover:bg-red-50 text-stone-600 hover:text-red-700 text-xs font-medium rounded-full transition cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}

                      {order.orderStatus === 'DISPATCHED' && (
                        <button
                          onClick={() => handleUpdateOrderStatus(order.id, 'OUT_FOR_DELIVERY')}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-full shadow-2xs transition cursor-pointer"
                        >
                          Out for Delivery
                        </button>
                      )}

                      {order.orderStatus === 'OUT_FOR_DELIVERY' && (
                        <button
                          onClick={() => handleUpdateOrderStatus(order.id, 'DELIVERED')}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-full shadow-2xs transition cursor-pointer"
                        >
                          Mark Delivered
                        </button>
                      )}

                      {order.orderStatus === 'DELIVERED' && (
                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                          ✓ Delivery Completed
                        </span>
                      )}

                      {order.orderStatus === 'CANCELLED' && (
                        <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-3 py-1 rounded-full border border-rose-200">
                          Order Cancelled
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Mangwale Real-Time Logistics & Deliveries */}
      {activeTab === 'dispatch' && (
        <div className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-6 shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-serif font-bold text-stone-900">
                  Mangwale 3rd-Party Logistics &amp; Deliveries
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Real-Time Sync
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Live delivery status, Mangwale task tracking, and rider allocations fetched in real time from Mangwale API.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleSyncMangwaleStatus()}
                disabled={isSyncingMangwale}
                className="px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white text-xs font-semibold rounded-full flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingMangwale ? 'animate-spin' : ''}`} />
                <span>Sync with Mangwale</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-stone-100">
            {filteredOrders.length === 0 ? (
              <p className="text-xs text-stone-400 py-6 text-center">No orders to display.</p>
            ) : (
              filteredOrders.map((order) => {
                const isDispatched = Boolean(order.mangwale?.taskId);
                const hasRider = Boolean(order.mangwale?.riderName);

                return (
                  <div
                    key={order.id}
                    className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-serif font-bold text-stone-900 text-sm">
                          {order.orderNumber}
                        </span>
                        <span className="text-xs font-medium text-stone-600">
                          ({order.customer.name})
                        </span>
                        {getStatusBadge(order.orderStatus)}
                      {(() => {
                        const match = order.mangwale?.notes?.match(/(?:Pickup reassigned|Reassigned):\s*([a-z0-9-]+)\s*->\s*([a-z0-9-]+)/i);
                        if (!match) return null;
                        const fromSlug = match[1];
                        const fromName =
                          outlets.find((o) => o.slug === fromSlug)?.name.replace("Puffs 'n' Rolls - ", '') ||
                          fromSlug;
                        return (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-900 border border-amber-200">
                            Shifted from {fromName}
                          </span>
                        );
                      })()}
                      {order.paymentStatus === 'REFUNDED' && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-50 text-purple-800 border border-purple-200">
                          Refunded
                        </span>
                      )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
                        <span>Destination: {order.customer.area || 'Nashik'}</span>
                        <span>•</span>
                        <span>Outlet: {order.outletSlug}</span>
                        <span>•</span>
                        <span className="font-mono">
                          Task ID: {order.mangwale?.taskId || 'Not Dispatched'}
                        </span>
                      </div>
                      {order.mangwale?.notes && (
                        <p className="text-[11px] text-stone-400 italic">
                          {order.mangwale.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      {/* Rider / Status Info */}
                      <div className="text-right sm:text-left text-xs bg-stone-50 px-3.5 py-2 rounded-2xl border border-stone-200/70 min-w-[200px]">
                        <span className="text-[10px] uppercase tracking-wider text-stone-400 block font-medium">
                          Mangwale Status
                        </span>
                        <div className="font-semibold text-stone-800">
                          {order.mangwale?.status || 'PENDING'}
                        </div>
                        {hasRider ? (
                          <div className="text-[11px] text-stone-600 mt-0.5">
                            Rider: <strong className="text-stone-900">{order.mangwale?.riderName}</strong>
                            {order.mangwale?.riderPhone && (
                              <span className="ml-1 text-stone-400">({order.mangwale?.riderPhone})</span>
                            )}
                          </div>
                        ) : (
                          <div className="text-[10px] text-stone-400 mt-0.5">
                            Awaiting rider assignment
                          </div>
                        )}
                      </div>

                      {/* Real Actions */}
                      <div className="flex items-center gap-1.5">
                        {isDispatched ? (
                          <>
                            <button
                              onClick={() => handleSyncMangwaleStatus(order.id)}
                              disabled={isSyncingMangwale}
                              title="Fetch real-time delivery status from Mangwale API"
                              className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-medium rounded-full transition flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Sync Status</span>
                            </button>
                            {(() => {
                              const cleanAdminPhone = (order.customer?.phone || '').replace(/[^0-9]/g, '').slice(-10);
                              const adminTrackingUrl =
                                order.mangwale?.trackingUrl ||
                                (order.mangwale?.taskId && cleanAdminPhone
                                  ? `https://track.mangwale.com/track/${encodeURIComponent(order.mangwale.taskId)}/${cleanAdminPhone}`
                                  : null);

                              return adminTrackingUrl ? (
                                <a
                                  href={adminTrackingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-medium rounded-full transition flex items-center gap-1"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  <span>Track Live</span>
                                </a>
                              ) : null;
                            })()}
                          </>
                        ) : (
                          <button
                            onClick={() => handleDispatchToMangwale(order.id)}
                            disabled={isSyncingMangwale}
                            className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium rounded-full transition flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Dispatch to Mangwale</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Select Fulfilling Pickup Outlet Modal for Ready for Dispatch */}
      {dispatchModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl border border-stone-200 max-w-lg w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full font-bold">
                  Mangwale Rider Dispatch
                </span>
                <h3 className="text-lg font-serif font-bold text-stone-900 mt-1.5">
                  Select Pickup Outlet • {dispatchModalOrder.orderNumber}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Choose which bakery kitchen the Mangwale rider should collect this order from.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isDispatchingModal && setDispatchModalOrder(null)}
                className="p-1.5 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-[#FAF8F5] border border-stone-200/80 text-xs space-y-1">
              <p className="font-semibold text-stone-800">
                Customer: {dispatchModalOrder.customer.name} ({dispatchModalOrder.customer.phone})
              </p>
              <p className="text-stone-600">
                Items:{' '}
                {dispatchModalOrder.items.map((it) => `${it.quantity}x ${it.name}`).join(', ')}
              </p>
            </div>

            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {outlets.map((out) => {
                const isSelected = selectedPickupOutletSlug === out.slug;
                const isDefault = dispatchModalOrder.outletSlug === out.slug;
                return (
                  <label
                    key={out.slug}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/15'
                        : 'border-stone-200 hover:border-stone-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pickupOutlet"
                      value={out.slug}
                      checked={isSelected}
                      onChange={() => setSelectedPickupOutletSlug(out.slug)}
                      className="mt-1 accent-indigo-600"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-xs font-bold text-stone-900">
                          {out.name.replace("Puffs 'n' Rolls - ", '')}
                        </span>
                        {isDefault && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                            Assigned (Nearest)
                          </span>
                        )}
                        {out.isOpen === false && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                            Paused
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                        {out.address}
                      </p>
                      <p className="text-[11px] text-stone-400 font-mono mt-0.5">
                        {out.phone}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setDispatchModalOrder(null)}
                disabled={isDispatchingModal}
                className="px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDispatchFromModal}
                disabled={isDispatchingModal || !selectedPickupOutletSlug}
                className="px-5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Send className={`w-3.5 h-3.5 ${isDispatchingModal ? 'animate-pulse' : ''}`} />
                <span>{isDispatchingModal ? 'Booking Rider...' : 'Confirm & Dispatch Rider'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
