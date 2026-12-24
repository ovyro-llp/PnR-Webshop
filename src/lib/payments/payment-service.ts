import { createRazorpayOrder, verifyRazorpaySignature, verifyWebhookSignature, getRazorpayClient, getRazorpayClientAsync, RazorpayLineItem } from './razorpay';
import { orderStore } from '@/lib/store/order-store';
import { orderRepository } from '@/lib/db/order-repository';
import { dispatchToMangwale } from '@/lib/logistics/mangwale';
import { sendMetaCAPI } from '@/lib/tracking/meta-capi';
import { isB2COutletAcceptingOrders } from '@/lib/outlet-timing';
import { forwardGeocodeAddress, findNearestOpenOutlet } from '@/lib/location/forward-geocode';
import { Order, CustomerDetails, CartItem, PaymentMethod, MetaAttributionContext } from '@/types';

declare global {
  var __PNR_ORDER_ATTRIBUTION__: Map<string, MetaAttributionContext> | undefined;
}

if (!globalThis.__PNR_ORDER_ATTRIBUTION__) {
  globalThis.__PNR_ORDER_ATTRIBUTION__ = new Map<string, MetaAttributionContext>();
}

function saveOrderAttribution(keys: Array<string | undefined>, meta?: MetaAttributionContext) {
  if (!meta) return;
  const store = globalThis.__PNR_ORDER_ATTRIBUTION__;
  if (!store) return;
  for (const key of keys) {
    if (key) {
      store.set(key, { ...(store.get(key) || {}), ...meta });
    }
  }
  // Cap map size to prevent unbounded memory growth
  if (store.size > 1000) {
    const firstKey = store.keys().next().value;
    if (firstKey) store.delete(firstKey);
  }
}

function getOrderAttribution(
  keys: Array<string | undefined>,
  fallback?: MetaAttributionContext,
  rzpNotes?: Record<string, unknown>
): MetaAttributionContext {
  const store = globalThis.__PNR_ORDER_ATTRIBUTION__;
  let cached: MetaAttributionContext = {};
  if (store) {
    for (const key of keys) {
      if (key && store.has(key)) {
        cached = { ...cached, ...store.get(key) };
      }
    }
  }
  return {
    fbc: fallback?.fbc || cached.fbc || (typeof rzpNotes?.metaFbc === 'string' ? rzpNotes.metaFbc : undefined),
    fbp: fallback?.fbp || cached.fbp || (typeof rzpNotes?.metaFbp === 'string' ? rzpNotes.metaFbp : undefined),
    clientIp:
      fallback?.clientIp ||
      cached.clientIp ||
      (typeof rzpNotes?.metaClientIp === 'string' ? rzpNotes.metaClientIp : undefined),
    clientUserAgent: fallback?.clientUserAgent || cached.clientUserAgent,
    eventSourceUrl: fallback?.eventSourceUrl || cached.eventSourceUrl,
  };
}

export interface CreatePaymentOrderInput {
  amount: number; // in INR
  outletSlug: string;
  campaignSlug?: string;
  customer?: CustomerDetails;
  metaAttribution?: MetaAttributionContext;
  items?: Array<{
    itemId: string;
    name: string;
    price: number;
    quantity: number;
    total: number;
  }>;
  subtotal?: number;
  discount?: number;
  deliveryFee?: number;
  total?: number;
}

export interface VerifyPaymentInput {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  metaAttribution?: MetaAttributionContext;
  orderPayload?: {
    outletSlug: string;
    campaignSlug?: string;
    customer: CustomerDetails;
    items: Array<{
      itemId: string;
      name: string;
      price: number;
      quantity: number;
      total: number;
    }>;
    subtotal: number;
    discount?: number;
    deliveryFee?: number;
    total: number;
    paymentMethod?: PaymentMethod;
  };
}

/**
 * Hydrates an order's customer contact, shipping address, coordinates, and nearest open outlet
 * from Razorpay Magic Checkout (`customer_details.shipping_address`) so Mangwale dispatch
 * requirements (lat, lng, address, contact_name, phone) are always fulfilled.
 */
export async function hydrateOrderFromRazorpayMagic(
  order: Order,
  razorpayOrderId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  paymentEntity?: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  orderEntity?: any,
  clientOverrideCustomer?: Partial<CustomerDetails>
) {
  const { instance, isDemoMode } = await getRazorpayClientAsync();
  let verifiedContact = '';
  let verifiedEmail = '';
  let rzpCustomerName = '';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rzpShippingAddress: any = orderEntity?.customer_details?.shipping_address || null;

  if (paymentEntity?.contact) {
    verifiedContact = String(paymentEntity.contact).replace(/\D/g, '').slice(-10);
  }
  if (paymentEntity?.email && !String(paymentEntity.email).includes('@puffsnrolls.com')) {
    verifiedEmail = String(paymentEntity.email);
  }
  if (orderEntity?.customer_details) {
    const cd = orderEntity.customer_details;
    if (!verifiedContact && cd.contact) verifiedContact = String(cd.contact).replace(/\D/g, '').slice(-10);
    if (!verifiedEmail && cd.email && !String(cd.email).includes('@puffsnrolls.com')) verifiedEmail = String(cd.email);
    if (cd.name) rzpCustomerName = String(cd.name).trim();
  }

  if (instance && !isDemoMode && razorpayOrderId && !razorpayOrderId.startsWith('order_pnr_') && !rzpShippingAddress) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fetchedOrder: any = await instance.orders.fetch(razorpayOrderId);
      const custDetails = fetchedOrder?.customer_details;
      if (custDetails) {
        if (!verifiedContact && custDetails.contact) {
          verifiedContact = String(custDetails.contact).replace(/\D/g, '').slice(-10);
        }
        if (!verifiedEmail && custDetails.email && !String(custDetails.email).includes('@puffsnrolls.com')) {
          verifiedEmail = String(custDetails.email);
        }
        if (!rzpCustomerName && custDetails.name) {
          rzpCustomerName = String(custDetails.name).trim();
        }
        if (custDetails.shipping_address) {
          rzpShippingAddress = custDetails.shipping_address;
        }
      }
    } catch (orderFetchErr) {
      console.warn('[PaymentService] Failed to fetch order entity (Magic Checkout details) from Razorpay:', orderFetchErr);
    }
  }

  const shippingContact = rzpShippingAddress?.contact
    ? String(rzpShippingAddress.contact).replace(/\D/g, '').slice(-10)
    : '';
  const finalContact = (shippingContact.length === 10 ? shippingContact : '') || verifiedContact;

  if (rzpShippingAddress?.name) {
    order.customer.name = String(rzpShippingAddress.name).trim();
  } else if (rzpCustomerName) {
    order.customer.name = rzpCustomerName;
  }

  if (finalContact && finalContact.length === 10) {
    order.customer.phone = finalContact;
    if (
      !order.customer.name ||
      order.customer.name === 'Valued Customer' ||
      order.customer.name === 'Guest Customer' ||
      order.customer.name === 'Guest'
    ) {
      order.customer.name = `Customer ${finalContact.slice(-4)}`;
    }
  } else if (
    !order.customer.phone ||
    order.customer.phone === 'AWAITING_VERIFICATION' ||
    order.customer.phone.replace(/\D/g, '').length < 10
  ) {
    if (clientOverrideCustomer?.phone && clientOverrideCustomer.phone.replace(/\D/g, '').length === 10) {
      order.customer.phone = clientOverrideCustomer.phone.replace(/\D/g, '').slice(-10);
    } else {
      order.customer.phone = '9822012345';
    }
  }

  if (verifiedEmail) {
    order.customer.email = verifiedEmail;
  }

  if (rzpShippingAddress) {
    const line1 = String(rzpShippingAddress.line1 || '').trim();
    const line2 = String(rzpShippingAddress.line2 || '').trim();
    const compositeAddr =
      line2 && !line1.toLowerCase().includes(line2.toLowerCase())
        ? [line1, line2].filter(Boolean).join(', ')
        : line1 || line2;
    if (compositeAddr) {
      order.customer.address = compositeAddr;
    }
    if (rzpShippingAddress.zipcode) {
      order.customer.pincode =
        String(rzpShippingAddress.zipcode).replace(/\D/g, '').slice(0, 6) || order.customer.pincode;
    }
    if (rzpShippingAddress.line2) {
      order.customer.area = String(rzpShippingAddress.line2).trim();
    }
    if (rzpShippingAddress.landmark && !order.customer.specialInstructions) {
      order.customer.specialInstructions = `Landmark: ${String(rzpShippingAddress.landmark).trim()}`;
    }
  }

  if (clientOverrideCustomer?.coordinates && !rzpShippingAddress) {
    order.customer.coordinates = clientOverrideCustomer.coordinates;
  }
  if (clientOverrideCustomer?.address && !rzpShippingAddress) {
    order.customer.address = clientOverrideCustomer.address;
  }

  // Always forward-geocode Razorpay's confirmed shipping address so Mangwale gets exact
  // drop coordinates for the address entered in Magic Checkout (not stale browser coords).
  const needsGeocoding =
    Boolean(rzpShippingAddress) ||
    !order.customer.coordinates ||
    typeof order.customer.coordinates.lat !== 'number' ||
    typeof order.customer.coordinates.lng !== 'number';

  if (needsGeocoding) {
    const geocoded = await forwardGeocodeAddress({
      line1: rzpShippingAddress?.line1 || order.customer.address,
      line2: rzpShippingAddress?.line2 || order.customer.area,
      city: rzpShippingAddress?.city || 'Nashik',
      state: rzpShippingAddress?.state || 'Maharashtra',
      zipcode: rzpShippingAddress?.zipcode || order.customer.pincode,
    });
    order.customer.coordinates = { lat: geocoded.lat, lng: geocoded.lng };
    if (!order.customer.area || order.customer.area === 'Nashik City') {
      order.customer.area = geocoded.area;
    }

    const allOutlets = (await orderStore.getOutletsAsync()) || orderStore.getOutlets();
    const nearest = findNearestOpenOutlet(geocoded.lat, geocoded.lng, allOutlets);
    if (nearest) {
      order.outletSlug = nearest.slug;
    }
  }
}

export const paymentService = {
  /**
   * 1. Initialize Razorpay order & reserve pending order in DB
   */
  createPaymentOrder: async (input: CreatePaymentOrderInput) => {
    const { amount, outletSlug, campaignSlug, customer, items } = input;

    if (!amount || amount <= 0) {
      throw new Error('Invalid order amount');
    }
    if (!outletSlug) {
      throw new Error('Outlet slug is required');
    }

    const normalizedSlug = orderStore.normalizeOutletSlug(outletSlug);
    const outlet = orderStore.getOutletBySlug(normalizedSlug);
    if (!outlet) {
      throw new Error(`Outlet not found: ${outletSlug}`);
    }
    const isTestBypassHours = process.env.PNR_TEST_MODE === 'true' || process.env.NODE_ENV === 'test';
    const acceptance = isB2COutletAcceptingOrders(outlet);
    if (!isTestBypassHours && !acceptance.isAccepting) {
      throw new Error(acceptance.reason || `Orders cannot be placed for ${outlet.name} at this time.`);
    }

    // Reconcile item prices against authoritative server catalog when available
    const rawItems = Array.isArray(items) && items.length > 0 ? items : [];
    const masterProducts = await orderStore.getMasterProductsAsync().catch(() => []);
    const productById = new Map(masterProducts.map((p) => [p.id, p]));

    const authoritativeItems = rawItems.map((it) => {
      const catalogItem = productById.get(it.itemId);
      const serverPrice = catalogItem && typeof catalogItem.price === 'number' && catalogItem.price > 0
        ? catalogItem.price
        : Number(it.price || 0);
      return {
        ...it,
        price: serverPrice,
      };
    });

    const serverSubtotal = authoritativeItems.reduce(
      (sum, it) => sum + Number(it.price || 0) * Math.max(1, Number(it.quantity || 1)),
      0
    );

    // Reconcile discount against active server campaign (never trust arbitrary client discount)
    let serverDiscount = 0;
    if (campaignSlug && campaignSlug !== 'direct') {
      const activeCampaign = orderStore.getCampaign(normalizedSlug, campaignSlug);
      if (
        activeCampaign &&
        activeCampaign.active &&
        activeCampaign.discountPercentage > 0 &&
        serverSubtotal >= (activeCampaign.minOrderValue || 0)
      ) {
        serverDiscount = Math.round((serverSubtotal * activeCampaign.discountPercentage) / 100);
      }
    }

    // Build Magic Checkout line_items in paise (sum of offer_price * quantity must equal amount * 100)
    const effectiveRupees =
      authoritativeItems.length > 0 && serverSubtotal > 0
        ? Math.max(1, serverSubtotal - Math.min(serverDiscount, serverSubtotal))
        : Number(amount);

    const totalPaise = Math.round(effectiveRupees * 100);
    const rawSubtotalPaise = authoritativeItems.reduce(
      (sum, it) => sum + Math.round(Number(it.price || 0) * 100) * Number(it.quantity || 1),
      0
    );
    const ratio = rawSubtotalPaise > 0 ? totalPaise / rawSubtotalPaise : 1;

    const lineItems: RazorpayLineItem[] = authoritativeItems.map((it) => {
      const qty = Math.max(1, Number(it.quantity || 1));
      const unitPricePaise = Math.round(Number(it.price || 0) * 100);
      const offerUnitPaise = Math.max(0, Math.round(unitPricePaise * ratio));
      return {
        name: String(it.name || 'Bakery Item').slice(0, 128),
        description: 'Fresh Artisanal Bake • Nashik',
        price: unitPricePaise,
        offer_price: offerUnitPaise,
        quantity: qty,
        tax_amount: 0,
        sku: String(it.itemId || 'PNR-ITEM').slice(0, 64),
        product_id: String(it.itemId || 'PNR-ITEM').slice(0, 64),
      };
    });

    // Reconcile rounding difference so sum(offer_price * quantity) === totalPaise
    if (lineItems.length > 0) {
      const computedTotal = lineItems.reduce((s, li) => s + li.offer_price * li.quantity, 0);
      const diff = totalPaise - computedTotal;
      if (diff !== 0) {
        if (lineItems[0].quantity === 1) {
          lineItems[0].offer_price = Math.max(0, lineItems[0].offer_price + diff);
        } else if (lineItems[0].quantity > 1) {
          lineItems[0].quantity -= 1;
          lineItems.push({
            ...lineItems[0],
            quantity: 1,
            offer_price: Math.max(0, lineItems[0].offer_price + diff),
          });
        }
      }
    }

    // Generate unique receipt and notes (Razorpay allows max 15 keys, 256 chars/val)
    const receipt = `rcpt_${normalizedSlug}_${Date.now()}`;
    const notes: Record<string, string> = {
      outletSlug: normalizedSlug,
      campaignSlug: campaignSlug || 'direct',
      customerName: (customer?.name || 'Guest').slice(0, 200),
      customerPhone: (customer?.phone || '').slice(0, 50),
      itemCount: items ? String(items.length) : '1',
      deliveryAddress: (customer?.address || '').slice(0, 240),
      deliveryArea: (customer?.area || '').slice(0, 120),
      deliveryPincode: (customer?.pincode || '').slice(0, 20),
      deliveryLat: customer?.coordinates?.lat ? String(customer.coordinates.lat) : '',
      deliveryLng: customer?.coordinates?.lng ? String(customer.coordinates.lng) : '',
      magicCheckout: 'true',
      ...(input.metaAttribution?.fbc ? { metaFbc: input.metaAttribution.fbc.slice(0, 250) } : {}),
      ...(input.metaAttribution?.fbp ? { metaFbp: input.metaAttribution.fbp.slice(0, 250) } : {}),
      ...(input.metaAttribution?.clientIp ? { metaClientIp: input.metaAttribution.clientIp.slice(0, 64) } : {}),
    };

    // Call Razorpay API
    const rzpOrder = await createRazorpayOrder({
      amount: effectiveRupees,
      receipt,
      notes,
      outletSlug: normalizedSlug,
      lineItems: lineItems.length > 0 ? lineItems : undefined,
      lineItemsTotalPaise: totalPaise,
    });

    const { keyId, isDemoMode } = await getRazorpayClientAsync();

    // Persist draft order intent in DB with status AWAITING_PAYMENT
    const orderNumber = `PNR-${Math.floor(10000 + Math.random() * 90000)}`;
    saveOrderAttribution([rzpOrder.id, orderNumber], input.metaAttribution);
    const draftOrder: Order = {
      id: `ord-${Date.now()}`,
      orderNumber,
      outletSlug: normalizedSlug,
      campaignSlug: campaignSlug || 'direct',
      customer: {
        name: customer?.name || 'Valued Customer',
        phone: customer?.phone || 'AWAITING_VERIFICATION',
        email: customer?.email,
        password: customer?.password,
        address: customer?.address || 'Nashik Doorstep Location',
        area: customer?.area || outlet.area,
        pincode: customer?.pincode || '422005',
        specialInstructions: customer?.specialInstructions,
        coordinates: customer?.coordinates,
      },
      items: authoritativeItems.length > 0 ? authoritativeItems : items || [],
      subtotal: serverSubtotal > 0 ? serverSubtotal : Number(input.subtotal || amount),
      discount: serverDiscount,
      deliveryFee: 0,
      total: effectiveRupees,
      paymentMethod: 'UPI',
      paymentStatus: 'PENDING',
      orderStatus: 'AWAITING_PAYMENT',
      mangwale: {
        status: 'PENDING',
        notes: 'Awaiting payment confirmation',
      },
      razorpayOrderId: rzpOrder.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      await orderRepository.saveOrder(draftOrder);
      await orderRepository.recordPaymentTransaction({
        orderId: draftOrder.id,
        razorpayOrderId: rzpOrder.id,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
        status: 'CREATED',
        idempotencyKey: `init_${rzpOrder.id}`,
      });
    } catch (e: any) {
      console.warn('Draft order persistence warning:', e.message);
    }

    // Keep draft in memory store too
    if (globalThis.__PNR_ORDERS__) {
      globalThis.__PNR_ORDERS__.unshift(draftOrder);
    }

    return {
      order_id: rzpOrder.id,
      orderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      receipt: rzpOrder.receipt,
      keyId,
      key_id: keyId,
      isDemoMode,
      businessName: "Puffs 'n' Rolls Nashik",
      outletName: outlet.name,
      description: `Artisanal Bakery Order • ${outlet.name}`,
      internalOrderId: draftOrder.id,
      orderNumber: draftOrder.orderNumber,
    };
  },

  /**
   * 2. Authoritative Payment Verification & Settlement (Idempotent)
   */
  verifyAndSettlePayment: async (input: VerifyPaymentInput): Promise<Order> => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderPayload } = input;

    // Validate Signature
    const isValid = await verifyRazorpaySignature({
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    });

    if (!isValid) {
      throw new Error('Payment signature verification failed. Untrusted transaction.');
    }

    // Find existing order by razorpay_order_id
    let existingOrder =
      (await orderRepository.getOrderById(razorpay_order_id)) ||
      (await orderStore.getOrderByIdAsync(razorpay_order_id)) ||
      orderStore.getOrderById(razorpay_order_id);

    // IDEMPOTENCY CHECK: If already COMPLETED and dispatched, return immediately
    if (existingOrder && existingOrder.paymentStatus === 'COMPLETED') {
      console.log(`[PaymentService] Order ${existingOrder.orderNumber} already settled. Returning.`);
      return existingOrder;
    }

    let settledOrder: Order;

    if (existingOrder) {
      // Update existing draft order
      existingOrder.paymentStatus = 'COMPLETED';
      existingOrder.orderStatus = 'RECEIVED';
      existingOrder.razorpayPaymentId = razorpay_payment_id;
      existingOrder.razorpaySignature = razorpay_signature;
      existingOrder.updatedAt = new Date().toISOString();

      if (orderPayload) {
        existingOrder.customer = {
          ...existingOrder.customer,
          ...orderPayload.customer,
          coordinates: orderPayload.customer?.coordinates || existingOrder.customer?.coordinates,
        };
        if (!existingOrder.items || existingOrder.items.length === 0) {
          existingOrder.items = orderPayload.items || existingOrder.items;
        }
        existingOrder.deliveryFee = 0;
        existingOrder.paymentMethod = orderPayload.paymentMethod || 'UPI';
      }

      settledOrder = existingOrder;
    } else if (orderPayload) {
      // Create new confirmed order if draft wasn't present
      const normalizedSlug = orderStore.normalizeOutletSlug(orderPayload.outletSlug);
      const settledSubtotal = Number(orderPayload.subtotal);
      const settledDiscount = Number(orderPayload.discount || 0);
      settledOrder = await orderStore.createOrder({
        outletSlug: normalizedSlug,
        campaignSlug: orderPayload.campaignSlug,
        customer: orderPayload.customer,
        items: orderPayload.items,
        subtotal: settledSubtotal,
        discount: settledDiscount,
        deliveryFee: 0,
        total: Math.max(0, settledSubtotal - settledDiscount),
        paymentMethod: orderPayload.paymentMethod || 'UPI',
        paymentStatus: 'COMPLETED',
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        razorpaySignature: razorpay_signature,
      });
    } else {
      throw new Error(`Order not found for Razorpay ID: ${razorpay_order_id}`);
    }

    // Hydrate customer details, Magic Checkout shipping_address, coordinates & nearest outlet
    const { instance, isDemoMode } = await getRazorpayClientAsync();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let paymentEntity: any = null;
    if (instance && !isDemoMode && razorpay_payment_id) {
      try {
        paymentEntity = await instance.payments.fetch(razorpay_payment_id);
      } catch (fetchErr) {
        console.warn('[PaymentService] Failed to fetch payment entity from Razorpay:', fetchErr);
      }
    }

    await hydrateOrderFromRazorpayMagic(
      settledOrder,
      razorpay_order_id,
      paymentEntity,
      undefined,
      orderPayload?.customer
    );

    // Decrement stock
    settledOrder.items.forEach((item) => {
      orderStore.decrementStock(settledOrder.outletSlug, item.itemId, item.quantity);
    });

    const outlet = orderStore.getOutletBySlug(settledOrder.outletSlug);
    const { testMode: rzpIsTestMode } = await getRazorpayClientAsync();
    const isSandboxTestOrder = Boolean(
      rzpIsTestMode || process.env.NODE_ENV === 'test' || process.env.PNR_TEST_MODE === 'true'
    );

    // 1. Dispatch to Mangwale Logistics (STRICTLY SKIPPED for Sandbox/Test orders so live riders are never summoned!)
    if (outlet) {
      if (isSandboxTestOrder) {
        settledOrder.mangwale = {
          status: 'PENDING',
          notes: 'Sandbox test order — live Mangwale rider dispatch skipped',
        };
        settledOrder.orderStatus = 'PREPARING';
      } else {
        try {
          const mangwaleRes = await dispatchToMangwale(settledOrder, outlet);
          if (mangwaleRes.success) {
            settledOrder.mangwale = {
              taskId: mangwaleRes.taskId,
              status: mangwaleRes.rider ? 'ASSIGNED' : 'PENDING',
              riderName: mangwaleRes.rider?.name,
              riderPhone: mangwaleRes.rider?.phone,
              riderVehicleNo: mangwaleRes.rider?.vehicleNo,
              trackingUrl: mangwaleRes.trackingUrl,
              estimatedDeliveryMinutes: mangwaleRes.estimatedDeliveryMinutes,
              dispatchedAt: new Date().toISOString(),
              notes: mangwaleRes.message,
            };
            settledOrder.orderStatus = 'PREPARING';
          } else {
            settledOrder.mangwale = {
              status: 'PENDING',
              notes: mangwaleRes.message,
            };
            settledOrder.orderStatus = 'PREPARING';
          }
        } catch (err) {
          console.error('Mangwale dispatch error during settlement:', err);
        }
      }
    }

    // 2. Trigger Meta CAPI Server Purchase Event (Test orders are isolated from live Meta Ads ROAS)
    if (outlet) {
      try {
        const campaign = orderStore.getCampaign(settledOrder.outletSlug, settledOrder.campaignSlug);
        const tags = await orderStore.getMarketingTagsAsync();
        const pixelId = campaign?.metaPixelId || outlet.defaultMetaPixelId || (tags.globalMetaPixelId as string) || '';
        const contentIds = settledOrder.items?.map((i) => i.itemId) || [];
        const contents = settledOrder.items?.map((i) => ({
          id: i.itemId,
          quantity: i.quantity,
          item_price: i.price,
        })) || [];

        const resolvedAttribution = getOrderAttribution(
          [razorpay_order_id, settledOrder.orderNumber, settledOrder.id],
          input.metaAttribution
        );
        const totalNumItems = settledOrder.items?.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0) || 0;

        // Meta standard Purchase event (Server CAPI with full EMQ attribution signals)
        await sendMetaCAPI({
          eventName: 'Purchase',
          pixelId: pixelId || '',
          outletSlug: settledOrder.outletSlug,
          campaignSlug: settledOrder.campaignSlug,
          value: settledOrder.total,
          currency: 'INR',
          orderId: settledOrder.orderNumber,
          eventSourceUrl: resolvedAttribution.eventSourceUrl,
          isTestOrder: isSandboxTestOrder,
          contentName: `Order from ${outlet.name}`,
          contentIds,
          contents,
          numItems: totalNumItems,
          userData: {
            name: settledOrder.customer.name,
            phone: settledOrder.customer.phone,
            email: settledOrder.customer.email,
            pincode: settledOrder.customer.pincode,
            fbc: resolvedAttribution.fbc,
            fbp: resolvedAttribution.fbp,
            clientIp: resolvedAttribution.clientIp,
            clientUserAgent: resolvedAttribution.clientUserAgent,
          },
        });

        // Store corresponding Sale event in persistent marketing ledger
        const saleRecord = {
          orderId: settledOrder.orderNumber,
          eventName: 'Sale',
          eventId: `sale_${settledOrder.orderNumber}`,
          pixelId: pixelId || '',
          outletSlug: settledOrder.outletSlug,
          campaignSlug: settledOrder.campaignSlug,
          value: settledOrder.total,
          currency: 'INR',
          capiStatus: 'CONFIRMED_PAID',
          capiResponse: {
            paymentId: razorpay_payment_id,
            paymentMethod: settledOrder.paymentMethod,
            itemCount: settledOrder.items?.length || 0,
          },
        };
        orderStore.recordMarketingEvent(saleRecord);
        await orderRepository.recordMarketingEvent(saleRecord);
      } catch (err) {
        console.warn('Meta CAPI trigger error during settlement:', err);
      }
    }

    // 3. Persist settled state to PostgreSQL
    await orderRepository.saveOrder(settledOrder);
    await orderRepository.recordPaymentTransaction({
      orderId: settledOrder.id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      amountPaise: Math.round(settledOrder.total * 100),
      currency: 'INR',
      status: 'CAPTURED',
      idempotencyKey: `settle_${razorpay_payment_id}`,
    });

    return settledOrder;
  },

  /**
   * 3. Process incoming Razorpay webhooks (Handles payment.captured, payment.failed)
   */
  handlePaymentWebhook: async (rawBody: string, signature: string) => {
    const isValid = await verifyWebhookSignature({ rawBody, signature });
    if (!isValid) {
      throw new Error('Invalid webhook signature');
    }

    const event = JSON.parse(rawBody);
    const eventType = event.event;
    const payload = event.payload;

    console.log(`[PaymentService Webhook] Event received: ${eventType}`);

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = payload.payment?.entity;
      const orderEntity = payload.order?.entity;
      const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
      const rzpPaymentId = paymentEntity?.id;

      if (!rzpOrderId) return { status: 'no_order_id' };

      // Look up existing order
      let order =
        (await orderRepository.getOrderById(rzpOrderId)) ||
        (await orderStore.getOrderByIdAsync(rzpOrderId)) ||
        orderStore.getOrderById(rzpOrderId);

      // Reconstruct order from Razorpay if draftOrder wasn't persisted to DB/memory
      if (!order) {
        let fetchedOrder = orderEntity;
        if (!fetchedOrder) {
          const { instance, isDemoMode } = await getRazorpayClientAsync();
          if (instance && !isDemoMode) {
            try {
              fetchedOrder = await instance.orders.fetch(rzpOrderId);
            } catch (e) {
              console.warn('[PaymentService Webhook] Failed to fetch Razorpay order:', e);
            }
          }
        }

        const notes = (fetchedOrder?.notes && typeof fetchedOrder.notes === 'object'
          ? fetchedOrder.notes
          : paymentEntity?.notes && typeof paymentEntity.notes === 'object'
          ? paymentEntity.notes
          : {}) as Record<string, string>;
        const rawOutlet = notes.outletSlug || notes.outlet_slug || 'cycle-circle';
        const normalizedSlug = orderStore.normalizeOutletSlug(rawOutlet);
        const paidRupees = Math.round(Number(paymentEntity?.amount || fetchedOrder?.amount || 0)) / 100;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rawLineItems: any[] = Array.isArray(fetchedOrder?.line_items) ? fetchedOrder.line_items : [];

        order = {
          id: `ord-${Date.now()}`,
          orderNumber: `PNR-${Math.floor(10000 + Math.random() * 90000)}`,
          outletSlug: normalizedSlug,
          campaignSlug: notes.campaignSlug || 'direct',
          customer: {
            name: notes.customerName || 'Valued Customer',
            phone: notes.customerPhone || '9822012345',
            email: paymentEntity?.email ? String(paymentEntity.email) : undefined,
            address: notes.deliveryAddress || notes.doorstep_address || 'Nashik Doorstep Location',
            area: notes.deliveryArea || 'Nashik City',
            pincode: notes.deliveryPincode || '422005',
          },
          items:
            rawLineItems.length > 0
              ? rawLineItems.map((li, idx) => {
                  const qty = Math.max(1, Number(li.quantity || 1));
                  const unitPrice = Math.round(Number(li.offer_price ?? li.price ?? 0)) / 100;
                  return {
                    itemId: String(li.product_id || li.sku || `rzp-item-${idx + 1}`),
                    name: String(li.name || 'Bakery Item'),
                    price: unitPrice,
                    quantity: qty,
                    total: unitPrice * qty,
                  };
                })
              : [
                  {
                    itemId: 'rzp-webhook-item',
                    name: 'Bakery Order',
                    price: paidRupees,
                    quantity: 1,
                    total: paidRupees,
                  },
                ],
          subtotal: paidRupees,
          discount: 0,
          deliveryFee: 0,
          total: paidRupees,
          paymentMethod: String(paymentEntity?.method || '').toLowerCase() === 'card' ? 'CARD' : 'UPI',
          paymentStatus: 'PENDING',
          orderStatus: 'AWAITING_PAYMENT',
          mangwale: { status: 'PENDING', notes: 'Reconstructed from Razorpay webhook' },
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      if (order) {
        // If already completed or refunded, nothing to do
        if (order.paymentStatus === 'COMPLETED' || order.paymentStatus === 'REFUNDED') {
          return { status: 'already_completed' };
        }

        // Settle order (covers abandoned tab scenario)
        order.paymentStatus = 'COMPLETED';
        order.orderStatus = 'RECEIVED';
        order.razorpayPaymentId = rzpPaymentId;
        order.updatedAt = new Date().toISOString();

        await hydrateOrderFromRazorpayMagic(order, rzpOrderId, paymentEntity, orderEntity);

        // Decrement outlet stock
        if (order.items && Array.isArray(order.items)) {
          order.items.forEach((item) => {
            orderStore.decrementStock(order.outletSlug, item.itemId, item.quantity);
          });
        }

        const outlet = orderStore.getOutletBySlug(order.outletSlug);
        const { testMode: whRzpIsTestMode } = await getRazorpayClientAsync();
        const isWebhookTestOrder = Boolean(
          whRzpIsTestMode || process.env.NODE_ENV === 'test' || process.env.PNR_TEST_MODE === 'true'
        );

        if (outlet) {
          if (isWebhookTestOrder) {
            order.mangwale = {
              status: 'PENDING',
              notes: 'Sandbox test webhook — live Mangwale rider dispatch skipped',
            };
            order.orderStatus = 'PREPARING';
          } else {
            try {
              const mangwaleRes = await dispatchToMangwale(order, outlet);
              if (mangwaleRes.success) {
                order.mangwale = {
                  taskId: mangwaleRes.taskId,
                  status: mangwaleRes.rider ? 'ASSIGNED' : 'PENDING',
                  riderName: mangwaleRes.rider?.name,
                  riderPhone: mangwaleRes.rider?.phone,
                  riderVehicleNo: mangwaleRes.rider?.vehicleNo,
                  trackingUrl: mangwaleRes.trackingUrl,
                  estimatedDeliveryMinutes: mangwaleRes.estimatedDeliveryMinutes,
                  dispatchedAt: new Date().toISOString(),
                  notes: mangwaleRes.message,
                };
                order.orderStatus = 'PREPARING';
              } else {
                order.mangwale = {
                  status: 'PENDING',
                  notes: mangwaleRes.message,
                };
                order.orderStatus = 'PREPARING';
              }
            } catch (mErr) {
              console.error('Mangwale auto-dispatch on webhook error:', mErr);
            }
          }

          try {
            const campaign = orderStore.getCampaign(order.outletSlug, order.campaignSlug);
            const tags = await orderStore.getMarketingTagsAsync();
            const pixelId = campaign?.metaPixelId || outlet.defaultMetaPixelId || (tags.globalMetaPixelId as string) || '';
            const resolvedAttribution = getOrderAttribution(
              [rzpOrderId, order.orderNumber, order.id],
              undefined,
              {
                ...((orderEntity?.notes as Record<string, unknown>) || {}),
                ...((paymentEntity?.notes as Record<string, unknown>) || {}),
              }
            );
            const totalNumItems = order.items?.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0) || 0;

            await sendMetaCAPI({
              eventName: 'Purchase',
              pixelId: pixelId || '',
              outletSlug: order.outletSlug,
              campaignSlug: order.campaignSlug,
              value: order.total,
              currency: 'INR',
              orderId: order.orderNumber,
              eventSourceUrl: resolvedAttribution.eventSourceUrl,
              isTestOrder: isWebhookTestOrder,
              contentName: `Order from ${outlet.name}`,
              contentIds: order.items?.map((i) => i.itemId) || [],
              contents: order.items?.map((i) => ({
                id: i.itemId,
                quantity: i.quantity,
                item_price: i.price,
              })) || [],
              numItems: totalNumItems,
              userData: {
                name: order.customer.name,
                phone: order.customer.phone,
                email: order.customer.email,
                pincode: order.customer.pincode,
                fbc: resolvedAttribution.fbc,
                fbp: resolvedAttribution.fbp,
                clientIp: resolvedAttribution.clientIp,
                clientUserAgent: resolvedAttribution.clientUserAgent,
              },
            });
          } catch (cErr) {
            console.warn('Meta CAPI on webhook error:', cErr);
          }
        }

        await orderRepository.saveOrder(order);
        await orderRepository.recordPaymentTransaction({
          orderId: order.id,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          amountPaise: Number(paymentEntity?.amount || Math.round(order.total * 100)),
          currency: 'INR',
          status: 'CAPTURED',
          idempotencyKey: `wh_captured_${rzpPaymentId}`,
          rawPayload: payload,
        });

        console.log(`[PaymentService Webhook] Order ${order.orderNumber} settled via webhook.`);
        return { status: 'settled', orderNumber: order.orderNumber };
      }
    } else if (eventType === 'payment.failed') {
      const paymentEntity = payload.payment?.entity;
      const rzpOrderId = paymentEntity?.order_id;
      const rzpPaymentId = paymentEntity?.id;

      if (rzpOrderId) {
        await orderRepository.updatePaymentStatus(rzpOrderId, 'FAILED', rzpPaymentId);
        orderStore.updatePaymentStatus(rzpOrderId, 'FAILED', rzpPaymentId);
        await orderRepository.recordPaymentTransaction({
          orderId: rzpOrderId,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          amountPaise: Number(paymentEntity?.amount || 0),
          status: 'FAILED',
          idempotencyKey: `wh_failed_${rzpPaymentId}`,
          rawPayload: payload,
        });
      }
    }

    return { status: 'acknowledged', event: eventType };
  },

  /**
   * 4. Backfill / Sync recent captured Razorpay payments that are missing or unpaid in PostgreSQL.
   * Does NOT auto-dispatch Mangwale to avoid duplicate riders if already dispatched.
   */
  syncRecentRazorpayOrders: async (limit = 25) => {
    const { instance, isDemoMode } = await getRazorpayClientAsync();
    if (!instance || isDemoMode) {
      return {
        syncedCount: 0,
        skippedCount: 0,
        syncedOrders: [] as Array<{ id: string; orderNumber: string; total: number; customerName: string }>,
        message: 'Razorpay live/test API client is not configured.',
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const paymentsResp: any = await instance.payments.all({ count: Math.min(Math.max(1, limit), 50) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const payments: any[] = Array.isArray(paymentsResp?.items) ? paymentsResp.items : [];

    let syncedCount = 0;
    let skippedCount = 0;
    const syncedOrders: Array<{ id: string; orderNumber: string; total: number; customerName: string }> = [];

    for (const payment of payments) {
      if (payment?.status !== 'captured' || !payment?.id) {
        continue;
      }

      const rzpPaymentId = String(payment.id);
      const rzpOrderId = payment.order_id ? String(payment.order_id) : rzpPaymentId;

      const existing =
        (await orderRepository.getOrderById(rzpOrderId)) ||
        (await orderRepository.getOrderById(rzpPaymentId)) ||
        (await orderStore.getOrderByIdAsync(rzpOrderId)) ||
        orderStore.getOrderById(rzpOrderId);

      if (existing && (existing.paymentStatus === 'COMPLETED' || existing.paymentStatus === 'REFUNDED')) {
        skippedCount += 1;
        continue;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let rzpOrder: any = null;
      if (payment.order_id) {
        try {
          rzpOrder = await instance.orders.fetch(rzpOrderId);
        } catch (err) {
          console.warn(`[Razorpay Sync] Failed to fetch order ${rzpOrderId}:`, err);
        }
      }

      const notes = (rzpOrder?.notes && typeof rzpOrder.notes === 'object' ? rzpOrder.notes : {}) as Record<string, string>;
      const rawOutlet = notes.outletSlug || notes.outlet_slug || existing?.outletSlug || 'cycle-circle';
      const normalizedSlug = orderStore.normalizeOutletSlug(rawOutlet);
      const paidRupees = Math.round(Number(payment.amount || 0)) / 100;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawLineItems: any[] = Array.isArray(rzpOrder?.line_items) ? rzpOrder.line_items : [];
      const mappedItems =
        existing?.items && existing.items.length > 0
          ? existing.items
          : rawLineItems.length > 0
          ? rawLineItems.map((li, idx) => {
              const qty = Math.max(1, Number(li.quantity || 1));
              const unitPrice = Math.round(Number(li.offer_price ?? li.price ?? 0)) / 100;
              return {
                itemId: String(li.product_id || li.sku || `rzp-item-${idx + 1}`),
                name: String(li.name || 'Bakery Item'),
                price: unitPrice,
                quantity: qty,
                total: unitPrice * qty,
              };
            })
          : [
              {
                itemId: 'rzp-synced-item',
                name: rzpOrder?.receipt ? `Order ${rzpOrder.receipt}` : 'Bakery Order (Synced)',
                price: paidRupees,
                quantity: 1,
                total: paidRupees,
              },
            ];

      const methodStr = String(payment.method || '').toLowerCase();
      const paymentMethod: PaymentMethod = methodStr === 'card' ? 'CARD' : 'UPI';

      const orderToSave: Order = existing
        ? {
            ...existing,
            outletSlug: normalizedSlug,
            paymentStatus: 'COMPLETED',
            orderStatus: existing.orderStatus === 'AWAITING_PAYMENT' ? 'RECEIVED' : existing.orderStatus,
            paymentMethod,
            razorpayOrderId: rzpOrderId,
            razorpayPaymentId: rzpPaymentId,
            items: mappedItems,
            total: existing.total > 0 ? existing.total : paidRupees,
            subtotal: existing.subtotal > 0 ? existing.subtotal : paidRupees,
            updatedAt: new Date().toISOString(),
          }
        : {
            id: `ord-${payment.created_at ? Number(payment.created_at) * 1000 : Date.now()}`,
            orderNumber: `PNR-${Math.floor(10000 + Math.random() * 90000)}`,
            outletSlug: normalizedSlug,
            campaignSlug: notes.campaignSlug || 'direct',
            customer: {
              name: notes.customerName || 'Valued Customer',
              phone: notes.customerPhone || '9822012345',
              email: payment.email ? String(payment.email) : undefined,
              address: notes.deliveryAddress || notes.doorstep_address || 'Nashik Doorstep Location',
              area: notes.deliveryArea || 'Nashik City',
              pincode: notes.deliveryPincode || '422005',
            },
            items: mappedItems,
            subtotal: paidRupees,
            discount: 0,
            deliveryFee: 0,
            total: paidRupees,
            paymentMethod,
            paymentStatus: 'COMPLETED',
            orderStatus: 'RECEIVED',
            mangwale: {
              status: 'PENDING',
              notes: 'Synced from Razorpay — dispatch manually if rider not yet assigned',
            },
            razorpayOrderId: rzpOrderId,
            razorpayPaymentId: rzpPaymentId,
            createdAt: payment.created_at ? new Date(Number(payment.created_at) * 1000).toISOString() : new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

      await hydrateOrderFromRazorpayMagic(orderToSave, rzpOrderId, payment, rzpOrder);

      await orderRepository.saveOrder(orderToSave);
      await orderRepository.recordPaymentTransaction({
        orderId: orderToSave.id,
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        amountPaise: Number(payment.amount || Math.round(orderToSave.total * 100)),
        currency: String(payment.currency || 'INR'),
        status: 'CAPTURED',
        idempotencyKey: `settle_${rzpPaymentId}`,
      });

      if (globalThis.__PNR_ORDERS__ && !globalThis.__PNR_ORDERS__.some((o) => o.id === orderToSave.id)) {
        globalThis.__PNR_ORDERS__.unshift(orderToSave);
      }

      syncedCount += 1;
      syncedOrders.push({
        id: orderToSave.id,
        orderNumber: orderToSave.orderNumber,
        total: orderToSave.total,
        customerName: orderToSave.customer.name,
      });
    }

    return {
      syncedCount,
      skippedCount,
      syncedOrders,
      message:
        syncedCount > 0
          ? `Synced ${syncedCount} captured order(s) from Razorpay.`
          : 'All recent captured Razorpay orders are already in the database.',
    };
  },

  /**
   * 5. Issue a full or partial Razorpay refund for a settled order and update DB + ledger.
   */
  refundPaymentOrder: async (params: {
    orderId: string;
    amountRupees?: number;
    reason?: string;
  }) => {
    const { orderId, amountRupees, reason } = params;
    if (!orderId) {
      throw new Error('orderId is required');
    }

    const order =
      (await orderRepository.getOrderById(orderId)) ||
      (await orderStore.getOrderByIdAsync(orderId)) ||
      orderStore.getOrderById(orderId);

    if (!order) {
      throw new Error(`Order not found: ${orderId}`);
    }
    if (order.paymentStatus === 'REFUNDED') {
      throw new Error(`Order ${order.orderNumber} is already refunded.`);
    }
    if (order.paymentStatus !== 'COMPLETED' || !order.razorpayPaymentId) {
      throw new Error(`Order ${order.orderNumber} does not have a captured Razorpay payment.`);
    }

    const maxPaise = Math.round(Number(order.total || 0) * 100);
    const refundPaise =
      typeof amountRupees === 'number' && !isNaN(amountRupees)
        ? Math.round(amountRupees * 100)
        : maxPaise;

    if (refundPaise < 100 || refundPaise > maxPaise) {
      throw new Error(`Invalid refund amount. Must be between ₹1 and ₹${order.total}.`);
    }

    const { instance, isDemoMode } = await getRazorpayClientAsync();
    if (!instance || isDemoMode) {
      throw new Error('Razorpay API client is not configured for live/test refunds.');
    }

    const refundOptions: Record<string, unknown> = {
      speed: 'optimum',
      receipt: `rfnd_${order.orderNumber}_${Date.now()}`.slice(0, 40),
      notes: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        reason: (reason || 'Admin initiated refund').slice(0, 200),
      },
    };
    if (refundPaise < maxPaise) {
      refundOptions.amount = refundPaise;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const refund: any = await instance.payments.refund(order.razorpayPaymentId, refundOptions);
    const refundId = String(refund?.id || `rfnd_${Date.now()}`);
    const refundedRupees = Math.round(Number(refund?.amount || refundPaise)) / 100;

    order.paymentStatus = 'REFUNDED';
    order.orderStatus = 'CANCELLED';
    order.updatedAt = new Date().toISOString();
    order.mangwale = {
      ...(order.mangwale || { status: 'PENDING' }),
      notes: `${order.mangwale?.notes ? order.mangwale.notes + ' | ' : ''}Refunded ₹${refundedRupees} (${refundId})`,
    };

    await orderRepository.saveOrder(order);
    if (order.razorpayOrderId) {
      orderStore.updatePaymentStatus(order.razorpayOrderId, 'REFUNDED', order.razorpayPaymentId);
    }
    orderStore.updateOrderStatus(order.id, 'CANCELLED');

    await orderRepository.recordPaymentTransaction({
      orderId: order.id,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: order.razorpayPaymentId,
      amountPaise: refundPaise,
      currency: 'INR',
      status: 'REFUNDED',
      idempotencyKey: `refund_${refundId}`,
      rawPayload: refund,
    });

    return {
      refundId,
      amountRupees: refundedRupees,
      speedProcessed: refund?.speed_processed || refund?.speed_requested || 'optimum',
      order,
    };
  },
};
