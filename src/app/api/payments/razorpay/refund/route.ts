import { NextRequest, NextResponse } from 'next/server';
import { paymentService } from '@/lib/payments/payment-service';
import { requireAdminPermission, checkRateLimit } from '@/lib/auth/server-session';

export async function POST(req: NextRequest) {
  const auth = await requireAdminPermission(req, 'orders:cancel');
  if ('errorResponse' in auth) return auth.errorResponse;

  const limited = checkRateLimit(req, 'razorpay-refund', 10, 60_000);
  if (limited) return limited;

  try {
    const body = await req.json().catch(() => ({}));
    const { orderId, amountRupees, reason } = body;

    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json(
        { success: false, message: 'orderId is required' },
        { status: 400 }
      );
    }

    const result = await paymentService.refundPaymentOrder({
      orderId,
      amountRupees: typeof amountRupees === 'number' ? amountRupees : undefined,
      reason: typeof reason === 'string' ? reason : undefined,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('[API /api/payments/razorpay/refund] Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to process Razorpay refund';
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
