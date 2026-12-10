import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { isB2COutletAcceptingOrders } from '@/lib/outlet-timing';
import { isNashikServiceablePincode } from '@/lib/location/forward-geocode';

interface MagicCheckoutAddressRequest {
  id?: string;
  zipcode?: string;
  pincode?: string;
  postal_code?: string;
  zip?: string;
  city?: string;
  state_code?: string;
  country?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Razorpay-Signature',
};

let lastPostAt: string | null = null;
let totalPostCount = 0;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * GET health-check for browser verification & Razorpay Dashboard URL validation
 */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: 'Razorpay Magic Checkout Shipping-Info API',
      method: 'POST',
      lastPostAt,
      totalPostCount,
    },
    { headers: CORS_HEADERS }
  );
}

/**
 * Razorpay Magic Checkout Shipping-Info API
 * Registered in Razorpay Dashboard -> Magic Checkout -> Shipping Setup (API Type).
 * Evaluates Nashik pincode serviceability and returns free prepaid shipping (no COD).
 */
export async function POST(req: NextRequest) {
  try {
    lastPostAt = new Date().toISOString();
    totalPostCount += 1;
    const body = await req.json().catch(() => ({}));
    console.log('[Razorpay Shipping-Info Request]', JSON.stringify(body));

    const rawAddresses: MagicCheckoutAddressRequest[] = Array.isArray(body?.addresses)
      ? body.addresses
      : body?.address
      ? [body.address]
      : body?.zipcode || body?.pincode || body?.postal_code
      ? [body]
      : [];

    const cachedOutlets = orderStore.getOutlets();
    const outlets =
      cachedOutlets && cachedOutlets.length > 0
        ? cachedOutlets
        : (await orderStore.getOutletsAsync()) || [];
    const isTestMode = process.env.PNR_TEST_MODE === 'true' || process.env.NODE_ENV === 'test';
    const anyOutletOpen = isTestMode
      ? outlets.some((o) => o.isOpen !== false)
      : outlets.some((o) => isB2COutletAcceptingOrders(o).isAccepting);

    const evaluated = rawAddresses.map((addr, idx) => {
      const zipcode = String(
        addr?.zipcode || addr?.pincode || addr?.postal_code || addr?.zip || ''
      )
        .replace(/\D/g, '')
        .slice(0, 6);
      const cityLower = String(addr?.city || '').toLowerCase();
      const serviceable =
        anyOutletOpen &&
        (isNashikServiceablePincode(zipcode) || cityLower.includes('nashik') || cityLower.includes('nasik'));

      return {
        id: addr?.id !== undefined ? String(addr.id) : String(idx),
        zipcode,
        state_code: String(addr?.state_code || 'MH').toUpperCase(),
        country: String(addr?.country || 'IN').toUpperCase(),
        shipping_methods: [
          {
            id: '1',
            name: 'Express Bakery Delivery',
            description: serviceable
              ? 'Free same-day doorstep delivery across Nashik'
              : 'Currently unavailable for this pincode or outside operating hours (10 AM - 10 PM)',
            serviceable,
            shipping_fee: 0,
            cod: false,
            cod_fee: 0,
          },
        ],
      };
    });

    return NextResponse.json(
      {
        addresses: evaluated,
      },
      { headers: CORS_HEADERS }
    );
  } catch (error) {
    console.error('[Razorpay Shipping-Info] Error:', error);
    return NextResponse.json(
      { addresses: [] },
      { status: 200, headers: CORS_HEADERS }
    );
  }
}
