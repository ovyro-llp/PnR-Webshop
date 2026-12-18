import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { requireAdminSession, checkRateLimit } from '@/lib/auth/server-session';

export async function POST(req: NextRequest) {
  const auth = await requireAdminSession(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  const limited = checkRateLimit(req, 'admin-order-create', 20, 60_000);
  if (limited) return limited;
  try {
    const body = await req.json();

    const {
      outletSlug,
      campaignSlug,
      customer,
      items,
      subtotal,
      discount,
      deliveryFee,
      total,
      paymentMethod,
    } = body;

    if (!outletSlug || !customer || !items || !items.length) {
      return NextResponse.json(
        { success: false, message: 'Missing required order fields' },
        { status: 400 }
      );
    }

    if (
      !customer?.coordinates ||
      typeof customer.coordinates.lat !== 'number' ||
      typeof customer.coordinates.lng !== 'number' ||
      isNaN(customer.coordinates.lat) ||
      isNaN(customer.coordinates.lng)
    ) {
      return NextResponse.json(
        { success: false, message: 'Mandatory delivery coordinates missing. Please pinpoint your doorstep on the map.' },
        { status: 400 }
      );
    }

    if (paymentMethod === 'COD') {
      return NextResponse.json(
        { success: false, message: 'Cash on Delivery (COD) is not accepted. All orders must be prepaid online via UPI or card.' },
        { status: 400 }
      );
    }

    const orderSubtotal = Number(subtotal);
    const orderDiscount = Number(discount || 0);
    const orderTotal = Math.max(0, orderSubtotal - orderDiscount);

    const order = await orderStore.createOrder({
      outletSlug,
      campaignSlug,
      customer,
      items,
      subtotal: orderSubtotal,
      discount: orderDiscount,
      deliveryFee: 0,
      total: orderTotal,
      paymentMethod: paymentMethod || 'UPI',
    });

    return NextResponse.json({
      success: true,
      message: 'Order placed and dispatched to Mangwale Logistics successfully',
      order,
    });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Failed to create order';
    return NextResponse.json(
      { success: false, message: errorMsg },
      { status: 400 }
    );
  }
}
