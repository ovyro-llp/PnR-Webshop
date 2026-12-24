import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { orderRepository } from '@/lib/db/order-repository';
import { Order } from '@/types';
import { getAdminSession, getCustomerSession } from '@/lib/auth/server-session';

export async function GET(req: NextRequest) {
  try {
    const adminSession = await getAdminSession(req);
    const customerSession = await getCustomerSession(req);
    if (!adminSession && !customerSession) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const outletSlug = searchParams.get('outlet');
    let phone = searchParams.get('phone');
    const statusParam = searchParams.get('status')?.toUpperCase() || 'PAID';
    const includePending = searchParams.get('includePending') === 'true';

    // Non-admin customers may only query their own phone number
    if (!adminSession && customerSession) {
      phone = customerSession.phone;
    }

    // 1. Fetch from PostgreSQL and merge any unsynced in-memory orders (deduped by id)
    let dbOrders: Order[] = [];
    try {
      dbOrders =
        outletSlug && outletSlug !== 'all'
          ? await orderRepository.getOrdersByOutlet(outletSlug)
          : await orderRepository.getAllOrders();
    } catch {
      dbOrders = [];
    }

    const memOrders =
      outletSlug && outletSlug !== 'all'
        ? orderStore.getOrdersByOutlet(outletSlug)
        : orderStore.getAllOrders();

    const mergedMap = new Map<string, Order>();
    for (const o of memOrders) {
      mergedMap.set(o.id, o);
    }
    for (const o of dbOrders) {
      const existing = mergedMap.get(o.id);
      if (!existing || new Date(o.updatedAt || o.createdAt).getTime() >= new Date(existing.updatedAt || existing.createdAt).getTime()) {
        mergedMap.set(o.id, o);
      }
    }
    const rawOrders: Order[] = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    // 2. Filter by status:
    // By default ('PAID'): only confirmed, paid orders (exclude AWAITING_PAYMENT / PENDING)
    let orders = rawOrders;
    if (statusParam === 'AWAITING_PAYMENT') {
      orders = orders.filter(
        (o) => o.orderStatus === 'AWAITING_PAYMENT' || o.paymentStatus === 'PENDING'
      );
    } else if (statusParam === 'ALL' || includePending) {
      orders = rawOrders;
    } else {
      // Default: 'PAID' - captured and refunded payments (exclude unpaid AWAITING_PAYMENT)
      orders = orders.filter(
        (o) =>
          o.orderStatus !== 'AWAITING_PAYMENT' &&
          (o.paymentStatus === 'COMPLETED' || o.paymentStatus === 'REFUNDED')
      );
    }

    // 3. Filter by phone if provided
    if (phone) {
      const cleanPhone = phone.replace(/[\s\-\(\)\+]/g, '');
      orders = orders.filter((o) => {
        const oPhone = (o.customer?.phone || '').replace(/[\s\-\(\)\+]/g, '');
        return oPhone && (oPhone.includes(cleanPhone) || cleanPhone.includes(oPhone));
      });
    }

    return NextResponse.json({ success: true, count: orders.length, orders });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Failed to list orders';
    return NextResponse.json({ success: false, message: errorMsg }, { status: 500 });
  }
}
