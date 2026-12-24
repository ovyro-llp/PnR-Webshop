import { NextRequest, NextResponse } from 'next/server';
import { paymentService } from '@/lib/payments/payment-service';
import { requireAdminPermission, checkRateLimit } from '@/lib/auth/server-session';

export async function POST(req: NextRequest) {
  const auth = await requireAdminPermission(req, 'orders:view');
  if ('errorResponse' in auth) return auth.errorResponse;

  const limited = checkRateLimit(req, 'razorpay-sync', 10, 60_000);
  if (limited) return limited;

  try {
    const result = await paymentService.syncRecentRazorpayOrders(25);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('[API /api/payments/razorpay/sync] Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to sync orders from Razorpay';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
