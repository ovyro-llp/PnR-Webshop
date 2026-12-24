export type EmployeeRole =
  | 'SUPER_ADMIN'
  | 'OUTLET_MANAGER'
  | 'KITCHEN_STAFF'
  | 'MARKETING_MANAGER'
  | 'B2B_MANAGER';

export type Permission =
  // Orders & Dispatch
  | 'orders:view'
  | 'orders:manage_status'
  | 'orders:dispatch'
  | 'orders:cancel'
  // Inventory & Catalog
  | 'inventory:view'
  | 'inventory:toggle_stock'
  | 'inventory:manage_quantities'
  | 'inventory:manage_master_catalog'
  // Outlets & Logistics Configuration
  | 'outlets:view'
  | 'outlets:manage'
  | 'outlets:manage_mangwale_api'
  // Performance Marketing & Tracking
  | 'marketing:view'
  | 'marketing:manage_campaigns'
  | 'marketing:manage_pixels'
  // Staff Directory & RBAC Security
  | 'staff:view'
  | 'staff:manage_employees'
  | 'staff:manage_roles'
  // Financials & Analytics
  | 'analytics:view_outlet'
  | 'analytics:view_financials'
  // B2B Corporate Operations
  | 'b2b:view'
  | 'b2b:manage_clients'
  | 'b2b:manage_pricing'
  | 'b2b:manage_orders'
  | 'b2b:kitchen_aggregate';

export interface MangwaleOutletConfig {
  apiKey: string;
  apiSecret: string;
  merchantId?: string;
  environment: 'live' | 'sandbox' | 'test';
  isEnabled: boolean;
  webhookSecret?: string;
  lastTestedAt?: string;
  lastTestStatus?: 'SUCCESS' | 'FAILED';
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: EmployeeRole;
  outletSlug: string; // 'all' for SUPER_ADMIN or specific outlet slug like 'cycle-circle'
  designation: string;
  status: 'ACTIVE' | 'INACTIVE';
  lastLogin?: string;
  createdAt: string;
  password?: string;
  temporaryPassword?: string;
}

export interface CustomerAccount {
  id: string;
  phone: string;
  name: string;
  email?: string;
  password?: string;
  savedAddresses?: Array<{
    id: string;
    label?: string;
    address: string;
    area: string;
    pincode: string;
    coordinates?: { lat: number; lng: number };
  }>;
  totalOrders: number;
  totalSpent: number;
  createdAt: string;
  updatedAt: string;
}

export interface OutletStockItem {
  itemId: string;
  name: string;
  category: string;
  basePrice: number;
  outletSlug: string;
  isAvailable: boolean; // 1-tap toggle for managers
  stockQuantity: number; // 0 for sold out
  lowStockThreshold: number;
  customPrice?: number;
  isVeg?: boolean;
  isGlutenFree?: boolean;
  image?: string;
  lastUpdated: string;
  updatedBy: string;
}

export interface Outlet {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  address: string;
  area: string;
  city: string;
  pincode: string;
  phone: string;
  email: string;
  googleMapsUrl?: string;
  openingHours: string;
  rating: number;
  reviewCount: number;
  isOpen: boolean;
  minOrderAmount: number;
  deliveryTimeEstimate: string;
  defaultMetaPixelId?: string;
  defaultGoogleAdsId?: string;
  coordinates: {
    lat: number;
    lng: number;
  };
  mangwaleConfig?: MangwaleOutletConfig;
}

export interface Campaign {
  id: string;
  slug: string;
  outletSlug: string; // Target outlet or 'all'
  title: string;
  headline: string;
  subheadline: string;
  badge: string;
  offerCode: string;
  discountPercentage: number;
  minOrderValue: number;
  heroImage: string;
  featuredCategory?: string;
  featuredItemIds?: string[];
  metaPixelId?: string;
  googleAdsId?: string;
  gtmId?: string;
  capiAccessToken?: string;
  active: boolean;
  ctaText: string;
  countdownMinutes?: number;
}

export interface SubCategory {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon?: string;
  description?: string;
  subCategories: SubCategory[];
}

export type MenuCategory = string;

export interface ProductVariant {
  id: string;
  label: string;
  weightLabel?: string;
  optionLabel?: string;
  isPreOrder?: boolean;
  item: MenuItem;
}

export interface MenuItem {
  id: string;
  name: string;
  baseName?: string;
  slug?: string;
  description: string;
  category: MenuCategory;
  subCategory?: string;
  subCategoryId?: string;
  price: number;
  originalPrice?: number;
  image: string;
  isVeg: boolean;
  isGlutenFree?: boolean;
  isBestseller?: boolean;
  isSpicy?: boolean;
  preparationTimeMinutes: number;
  availableOutlets: string[]; // Outlet slugs where this item is active
  isAvailable?: boolean;
  stockQuantity?: number;
  isArchived?: boolean;
  sku?: string;
  variants?: ProductVariant[];
}

export interface CreateProductDTO {
  name: string;
  description: string;
  category: MenuCategory;
  subCategory?: string;
  subCategoryId?: string;
  price: number;
  originalPrice?: number;
  image: string;
  isVeg: boolean;
  isGlutenFree?: boolean;
  isBestseller?: boolean;
  isSpicy?: boolean;
  preparationTimeMinutes?: number;
  availableOutlets?: string[];
  initialStock?: number;
}

export interface UpdateProductDTO {
  name?: string;
  description?: string;
  category?: MenuCategory;
  subCategory?: string;
  subCategoryId?: string;
  price?: number;
  originalPrice?: number;
  image?: string;
  isVeg?: boolean;
  isGlutenFree?: boolean;
  isBestseller?: boolean;
  isSpicy?: boolean;
  preparationTimeMinutes?: number;
  availableOutlets?: string[];
  isArchived?: boolean;
}

export interface MediaUpload {
  id: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  dataUrl?: string;
  url: string;
  title?: string;
  altText?: string;
  category?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  item: MenuItem;
  quantity: number;
  instructions?: string;
}

export interface CustomerDetails {
  name: string;
  phone: string;
  email?: string;
  password?: string;
  address: string;
  landmark?: string;
  area: string;
  pincode: string;
  specialInstructions?: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
}

export type PaymentMethod = 'UPI' | 'COD' | 'CARD';
export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'COD_CONFIRMED' | 'FAILED' | 'REFUNDED';
export type OrderStatus =
  | 'AWAITING_PAYMENT'
  | 'RECEIVED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'DISPATCHED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface MangwaleLogisticsInfo {
  taskId?: string;
  status: 'PENDING' | 'ASSIGNED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED';
  riderName?: string;
  riderPhone?: string;
  riderVehicleNo?: string;
  trackingUrl?: string;
  estimatedDeliveryMinutes?: number;
  dispatchedAt?: string;
  deliveredAt?: string;
  notes?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  outletSlug: string;
  campaignSlug?: string;
  customer: CustomerDetails;
  items: {
    itemId: string;
    name: string;
    price: number;
    quantity: number;
    total: number;
  }[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  mangwale: MangwaleLogisticsInfo;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  isRead?: boolean;
  readAt?: string;
  readBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
  keyId: string;
  mock?: boolean;
}

export interface RazorpayVerificationPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  orderPayload: {
    outletSlug: string;
    campaignSlug?: string;
    customer: CustomerDetails;
    items: {
      itemId: string;
      name: string;
      price: number;
      quantity: number;
      total: number;
    }[];
    subtotal: number;
    discount: number;
    deliveryFee: number;
    total: number;
    paymentMethod: PaymentMethod;
  };
}

export interface PaymentGatewayConfig {
  razorpayKeyId: string;
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  testKeyId?: string;
  testKeySecret?: string;
  testWebhookSecret?: string;
  liveKeyId?: string;
  liveKeySecret?: string;
  liveWebhookSecret?: string;
  isEnabled: boolean;
  testMode: boolean;
  businessName: string;
}

export interface MetaAttributionContext {
  fbc?: string;
  fbp?: string;
  clientIp?: string;
  clientUserAgent?: string;
  eventSourceUrl?: string;
}

export interface TrackingEventPayload {
  eventName: string;
  outletSlug?: string;
  campaignSlug?: string;
  pixelId?: string;
  value?: number;
  currency?: string;
  contentName?: string;
  contentIds?: string[];
  contents?: Array<{ id: string; quantity: number; item_price: number; [key: string]: unknown }>;
  numItems?: number;
  orderId?: string;
  eventId?: string;
  eventSourceUrl?: string;
  isTestOrder?: boolean;
  testEventCode?: string;
  userData?: {
    phone?: string;
    email?: string;
    name?: string;
    pincode?: string;
    city?: string;
    state?: string;
    externalId?: string;
    fbc?: string;
    fbp?: string;
    clientIp?: string;
    clientUserAgent?: string;
  };
  customData?: Record<string, unknown>;
  visitorId?: string;
  sessionId?: string;
}

export interface CartSessionItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  total?: number;
  image?: string;
  category?: string;
  variant?: string;
}

export type FunnelStage =
  | 'VISITOR'
  | 'PAGE_VIEW'
  | 'OUTLET_SELECTED'
  | 'PRODUCT_VIEWED'
  | 'ADDED_TO_CART'
  | 'CART_UPDATED'
  | 'CART_VIEWED'
  | 'DRAWER_OPENED'
  | 'CHECKOUT_CONTACT_ENTERED'
  | 'CHECKOUT_STARTED'
  | 'PAYMENT_ATTEMPTED'
  | 'PAYMENT_CANCELLED'
  | 'PAID_ORDER'
  | 'COMPLETED';

export interface CartSessionRecord {
  id?: string;
  visitorId?: string;
  sessionId: string;
  outletSlug: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  orderId?: string;
  items: CartSessionItem[];
  total: number;
  itemCount: number;
  funnelStage: FunnelStage;
  status: 'ACTIVE' | 'COMPLETED' | 'ABANDONED';
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface CampaignAnalytics {
  campaignSlug: string;
  title: string;
  outletSlug: string;
  impressions: number;
  clicks: number;
  ctr: number;
  ordersPlaced: number;
  conversionRate: number;
  grossRevenue: number;
  metaPixelId?: string;
}

export interface OutletAnalytics {
  outletSlug: string;
  outletName: string;
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  activeDeliveryCount: number;
  topSellingItems: { name: string; quantity: number; revenue: number }[];
  hourlyTrend: { hour: string; orders: number; revenue: number }[];
}

// =========================================================================
// B2B Corporate Operations Interfaces
// =========================================================================

export interface B2BClient {
  id: string;
  slug: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  billingAddress?: string;
  fulfillingOutletSlug: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  departmentCount?: number;
  productCount?: number;
}

export interface B2BDepartment {
  id: string;
  clientId: string;
  name: string;
  code?: string;
  contactPerson?: string;
  phone?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface B2BClientCatalogItem {
  id: string;
  clientId: string;
  productId?: string;
  productName: string;
  category: string;
  unit: string;
  b2bPrice: number;
  imageUrl?: string;
  isVeg?: boolean;
  isGlutenFree?: boolean;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface B2BClientUser {
  id: string;
  clientId: string;
  departmentId: string;
  departmentName?: string;
  name: string;
  username: string;
  isActive: boolean;
  lastLogin?: string;
  createdAt: string;
  updatedAt: string;
}

export interface B2BOrderItem {
  productId?: string;
  productName: string;
  category: string;
  unit: string;
  b2bPrice: number;
  quantity: number;
  subtotal: number;
}

export interface B2BOrder {
  id: string;
  orderNumber: string;
  clientId: string;
  clientName?: string;
  clientSlug?: string;
  departmentId: string;
  departmentName?: string;
  clientUserId?: string;
  requisitionerName?: string;
  deliveryDate: string; // YYYY-MM-DD
  deliveryTimeSlot: string;
  status: 'RECEIVED' | 'CONFIRMED' | 'BAKING' | 'PACKED' | 'DELIVERED' | 'CANCELLED';
  items: B2BOrderItem[];
  totalItems: number;
  totalQuantity: number;
  totalAmount: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface B2BKitchenAggregateItem {
  productName: string;
  category: string;
  unit: string;
  totalQuantity: number;
  departments: {
    departmentName: string;
    clientName: string;
    quantity: number;
    orderNumber: string;
  }[];
}

export interface B2BDepartmentPackingSlip {
  orderId: string;
  orderNumber: string;
  clientName: string;
  departmentName: string;
  deliveryDate: string;
  deliveryTimeSlot: string;
  notes?: string;
  items: {
    productName: string;
    quantity: number;
    unit: string;
    category: string;
  }[];
  totalUnits: number;
}
