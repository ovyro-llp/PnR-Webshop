import { notFound } from 'next/navigation';
import { orderStore } from '@/lib/store/order-store';
import { Navbar } from '@/components/layout/Navbar';
import { MenuItemCard } from '@/components/menu/MenuItemCard';
import { MenuCatalogSection } from '@/components/menu/MenuCatalogSection';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { MobileCartBar } from '@/components/cart/MobileCartBar';
import { Footer } from '@/components/layout/Footer';
import { PageTracker } from '@/components/tracking/PageTracker';
import { isB2COutletAcceptingOrders } from '@/lib/outlet-timing';
import { MapPin, Phone, Clock, Star, Sparkles, ArrowRight, Package } from 'lucide-react';
import Link from 'next/link';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function OutletPage({
  params,
  searchParams,
}: {
  params: Promise<{ outlet: string }>;
  searchParams?: Promise<{ simulatedTime?: string }>;
}) {
  const { outlet: outletSlug } = await params;
  const search = searchParams ? await searchParams : undefined;
  const outlet = orderStore.getOutletBySlug(outletSlug);

  if (!outlet) {
    notFound();
  }

  // Support simulatedTime for testing / visual QA (e.g. ?simulatedTime=23:30 or 08:00)
  let simDate: Date | undefined;
  if (search?.simulatedTime) {
    const [h, m] = search.simulatedTime.split(':').map(Number);
    simDate = new Date(`2026-11-15T${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}:00+05:30`);
  }

  const acceptance = isB2COutletAcceptingOrders(outlet, simDate);
  const allOutlets = orderStore.getOutlets();
  const alternativeOutlet = allOutlets.find(
    (o) => o.slug !== outletSlug && isB2COutletAcceptingOrders(o, simDate).isAccepting
  );
  const [, categoriesData] = await Promise.all([
    orderStore.getMasterProductsAsync(),
    orderStore.getCategoriesAsync(),
  ]);
  const menuItems = orderStore.getMenuItems(outletSlug);
  const outletCampaigns = orderStore
    .getCampaigns()
    .filter((c) => c.outletSlug === outletSlug && c.active);

  return (
    <>
      <PageTracker
        pixelId={outlet.defaultMetaPixelId || undefined}
        googleAdsId={outlet.defaultGoogleAdsId || undefined}
        outletSlug={outlet.slug}
      />
      <div className="min-h-screen flex flex-col bg-[#FDFCFB] overflow-x-hidden w-full">
        <Navbar currentOutletSlug={outlet.slug} />

        {/* Minimalist Outlet Header */}
        <section className="bg-white border-b border-stone-200/80 w-full">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
              <div className="space-y-2.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                    Nashik Bakery Outlet
                  </span>
                  {acceptance.isAccepting ? (
                    <span className="text-[10px] font-medium text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 border border-emerald-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                      <span>Baking Fresh • 10 AM - 10 PM</span>
                    </span>
                  ) : acceptance.isPausedByAdmin ? (
                    <span className="text-[10px] font-medium text-rose-800 bg-rose-50 px-2 py-0.5 rounded-full flex items-center gap-1 border border-rose-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                      <span>Orders Paused</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-amber-900 bg-amber-50 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 border border-amber-200">
                      <Clock className="w-3 h-3 text-amber-700" />
                      <span>Closed • Opens 10 AM</span>
                    </span>
                  )}
                  <span className="text-xs text-stone-500 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-stone-700 text-stone-700" />
                    {outlet.rating} ({outlet.reviewCount})
                  </span>
                </div>

                <h1 className="text-2xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
                  {outlet.name}
                </h1>
                <p className="text-stone-600 text-xs sm:text-sm leading-relaxed">
                  {outlet.tagline}
                </p>

                <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 pt-0.5">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-stone-400" />
                    {outlet.address}
                  </span>
                  {outlet.googleMapsUrl && (
                    <a
                      href={outlet.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-stone-900 hover:text-amber-700 font-medium underline underline-offset-2 transition"
                    >
                      <span>Get Directions</span>
                      <ArrowRight className="w-3 h-3 -rotate-45" />
                    </a>
                  )}
                  <a
                    href={`tel:${outlet.phone}`}
                    className="flex items-center gap-1 text-stone-700 hover:text-stone-950 font-mono font-medium"
                  >
                    <Phone className="w-3.5 h-3.5 text-stone-400" />
                    <span>{outlet.phone}</span>
                  </a>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-stone-400" />
                    {outlet.openingHours}
                  </span>
                </div>
              </div>

              {/* Delivery Details Pill */}
              <div className="bg-[#FAF8F5] border border-stone-200 rounded-2xl p-4 space-y-1.5 shrink-0 md:w-64">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-stone-400 block">
                  Delivery Details
                </span>
                <p className="text-xs sm:text-sm font-serif font-bold text-stone-900">
                  Express Doorstep Delivery
                </p>
                <div className="text-[11px] text-stone-500 flex justify-between pt-1 border-t border-stone-200/60">
                  <span>Min. Order: ₹{outlet.minOrderAmount}</span>
                  <span className="text-emerald-700 font-medium">Nashik City</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Notice if outlet orders are paused or closed */}
        {acceptance.isPausedByAdmin ? (
          <div className="bg-amber-50 border-b border-amber-200 py-3.5 px-4">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-center sm:text-left">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0 animate-pulse" />
                <p className="text-xs sm:text-sm text-amber-950 font-medium">
                  <strong>{outlet.name}</strong> is currently unavailable for online delivery.
                  {alternativeOutlet && (
                    <span className="text-stone-700"> You can order fresh bakes from our nearby <strong>{alternativeOutlet.name}</strong> kitchen!</span>
                  )}
                </p>
              </div>
              {alternativeOutlet && (
                <Link
                  href={`/${alternativeOutlet.slug}`}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-full text-xs font-bold transition shadow-xs shrink-0 cursor-pointer"
                >
                  <span>Order from {alternativeOutlet.name.replace("Puffs 'n' Rolls - ", '')}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
                </Link>
              )}
            </div>
          </div>
        ) : !acceptance.timing.isOpen ? (
          <div className="bg-amber-50 border-b border-amber-200 py-3 px-4 text-center text-xs text-amber-950 font-medium flex items-center justify-center gap-2">
            <span>🕒 <strong>Operating Hours (10:00 AM – 10:00 PM):</strong> {outlet.name} accepts customer orders only between 10:00 AM and 10:00 PM. We are currently closed for order taking (Current time: {acceptance.timing.currentIstTime} IST). Orders open {acceptance.timing.nextOpenTimeText.toLowerCase()}.</span>
          </div>
        ) : null}

        {/* Outlet Active Campaign Bar */}
        {outletCampaigns.length > 0 && (
          <section className="bg-[#1C1917] text-white py-3 border-b border-stone-800 w-full">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-stone-300 shrink-0" />
                <span className="font-medium truncate">{outletCampaigns[0].title}</span>
              </div>
              <Link
                href={`/${outlet.slug}/${outletCampaigns[0].slug}`}
                className="px-3.5 py-1 bg-white hover:bg-stone-200 text-stone-950 rounded-full font-medium transition flex items-center gap-1 shrink-0 self-start sm:self-auto text-[11px]"
              >
                <span>View Offer</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </section>
        )}

        {/* Menu Catalog with Category & 3-Way Dietary Filtering */}
        <main className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-8 sm:py-12 flex-1 w-full">
          <MenuCatalogSection
            items={menuItems}
            categoriesData={categoriesData}
            outletSlug={outlet.slug}
            title={`Fresh Menu (${outlet.area})`}
            subtitle={`Small batch bakes prepared daily at ${outlet.name}. Express delivery across Nashik.`}
          />
        </main>

        <Footer />
        <MobileCartBar />
        <CartDrawer outletSlug={outlet.slug} />
      </div>
    </>
  );
}
