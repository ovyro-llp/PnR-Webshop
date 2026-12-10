import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { isB2COutletAcceptingOrders } from '@/lib/outlet-timing';
import { isNashikServiceablePincode } from '@/lib/location/forward-geocode';

interface MagicCheckoutAddressRequest {
  id?: string;
  zipcode?: string;
  state_code?: string;
  country?: string;
}

/**
 * GET health-check for browser verification & Razorpay Dashboard URL validation
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'Razorpay Magic Checkout Shipping-Info API',
    method: 'POST',
  });
}

/**
 * Razorpay Magic Checkout Shipping-Info API
 * Registered in Razorpay Dashboard -> Magic Checkout -> Shipping Setup (API Type).
 * Evaluates Nashik pincode serviceability and returns free shipping (0 paise).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawAddresses: MagicCheckoutAddressRequest[] = Array.isArray(body?.addresses)
      ? body.addresses
      : body?.address
      ? [body.address]
      : [];

    const outlets = (await orderStore.getOutletsAsync()) || orderStore.getOutlets();
    const isTestMode = process.env.PNR_TEST_MODE === 'true' || process.env.NODE_ENV === 'test';
    const anyOutletOpen = isTestMode
      ? outlets.some((o) => o.isOpen !== false)
      : outlets.some((o) => isB2COutletAcceptingOrders(o).isAccepting);

    const evaluated = rawAddresses.map((addr, idx) => {
      const zipcode = String(addr?.zipcode || '').replace(/\D/g, '').slice(0, 6);
      const serviceable = anyOutletOpen && isNashikServiceablePincode(zipcode);

      return {
        id: addr?.id || `addr_${idx}`,
        zipcode,
        state_code: addr?.state_code || 'MH',
        country: addr?.country || 'IN',
        serviceable,
        cod: false,
        codable: false,
        cod_serviceable: false,
        shipping_fee: 0, // Free doorstep delivery
        cod_fee: 0,
        estimated_delivery_days: 0,
        shipping_methods: [
          {
            id: 'express_bakery_delivery',
            name: 'Express Bakery Delivery',
            description: serviceable
              ? 'Free same-day doorstep delivery across Nashik'
              : 'Currently unavailable for this pincode or outside operating hours (10 AM - 10 PM)',
            serviceable,
            shipping_fee: 0,
            cod: false,
            codable: false,
            cod_serviceable: false,
            cod_fee: 0,
          },
        ],
      };
    });

    return NextResponse.json({
      addresses: evaluated,
    });
  } catch (error) {
    console.error('[Razorpay Shipping-Info] Error:', error);
    return NextResponse.json(
      { addresses: [] },
      { status: 200 }
    );
  }
}
