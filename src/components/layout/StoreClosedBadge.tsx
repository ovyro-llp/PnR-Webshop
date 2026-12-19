'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Clock } from 'lucide-react';
import { useLocation } from '@/context/LocationContext';
import { useCart } from '@/context/CartContext';
import { useOutletAcceptance } from '@/hooks/useOutletTiming';

/**
 * Persistent storefront floating badge shown whenever outlets are closed
 * (outside 10:00 AM - 10:00 PM IST or when all outlets are paused),
 * so visitors know ordering is closed before reaching checkout.
 */
export function StoreClosedBadge() {
  const pathname = usePathname();
  const { nearestOutlet, allOutlets } = useLocation();
  const { itemCount } = useCart();
  const outletStatus = useOutletAcceptance(nearestOutlet);

  // Never display on admin, B2B, or login portals
  if (
    !pathname ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/b2b') ||
    pathname.startsWith('/login')
  ) {
    return null;
  }

  const allOutletsPaused =
    allOutlets.length > 0 && allOutlets.every((o) => o.isOpen === false);
  const isStoreClosed = !outletStatus.timing.isOpen || allOutletsPaused;

  if (!isStoreClosed) {
    return null;
  }

  const bottomOffsetClass = itemCount > 0 ? 'bottom-24 sm:bottom-6' : 'bottom-4 sm:bottom-6';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-3 right-3 sm:right-auto sm:left-6 ${bottomOffsetClass} z-30 pointer-events-none`}
    >
      <div className="pointer-events-auto inline-flex items-center gap-2.5 bg-[#1C1917]/95 backdrop-blur-md text-white px-3.5 py-2.5 rounded-2xl shadow-xl border border-amber-500/40 max-w-full">
        <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
          <Clock className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold leading-tight text-amber-300">
            {outletStatus.timing.isOpen
              ? 'Outlets Temporarily Closed'
              : 'Outlets Closed (10 AM – 10 PM)'}
          </p>
          <p className="text-[11px] text-stone-300 leading-tight mt-0.5 truncate">
            {outletStatus.timing.isOpen
              ? 'Ordering is paused right now • Browse menu anytime'
              : `Opens ${outletStatus.timing.nextOpenTimeText} • Browse menu anytime`}
          </p>
        </div>
      </div>
    </div>
  );
}
