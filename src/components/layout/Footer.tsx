'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useLocation } from '@/context/LocationContext';
import { Phone, MapPin, ShieldCheck, Clock, Navigation } from 'lucide-react';

export function Footer() {
  const { nearestOutlet, openLocationModal, distanceKm, hasSetLocation } = useLocation();

  return (
    <footer className="bg-[#1C1917] text-stone-400 py-12 sm:py-16 text-xs w-full border-t border-stone-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 sm:gap-10">
          {/* Brand & Story */}
          <div className="space-y-3 md:col-span-2">
            <Link
              href="/"
              className="inline-flex items-center justify-center bg-white rounded-xl px-3 py-1.5 shadow-xs"
            >
              <div className="relative h-9 w-32">
                <Image
                  src="https://puffsnrolls.com/wp-content/uploads/2025/12/banner-logo.png"
                  alt="Puffs 'n' Rolls"
                  fill
                  sizes="128px"
                  className="object-contain"
                />
              </div>
            </Link>
            <p className="text-stone-400 text-xs leading-relaxed max-w-md">
              Where Every Bite Unrolls Happiness. Handcrafting Nashik&apos;s favorite flaky puffs, artisan rolls, and decadent celebration cakes since 2001. Delivered fresh from your local bakery kitchen.
            </p>
            <div className="flex items-center gap-2 pt-2 text-stone-300 text-[11px]">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <span>FSSAI Certified Bakery Kitchens • Pure Vegetarian Options Available</span>
            </div>
          </div>

          {/* Customer's Nearest Bakery Kitchen */}
          <div className="space-y-3">
            <h4 className="font-semibold text-white uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>{hasSetLocation ? 'Your Nearest Bakery' : 'Bakery Kitchens'}</span>
            </h4>
            <div className="space-y-2 text-stone-400">
              {hasSetLocation ? (
                <>
                  <div>
                    <p className="font-medium text-stone-200 text-sm">
                      {nearestOutlet.name.replace("Puffs 'n' Rolls - ", '')}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {nearestOutlet.address}
                    </p>
                    {distanceKm && (
                      <p className="text-[10px] text-amber-400 font-mono mt-0.5">
                        {distanceKm} km from your location
                      </p>
                    )}
                  </div>
                  <div className="pt-1 flex items-center gap-1 text-[11px] text-stone-400">
                    <Clock className="w-3.5 h-3.5 text-stone-500" />
                    <span>{nearestOutlet.openingHours}</span>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={openLocationModal}
                      className="text-[11px] text-amber-400 hover:text-amber-300 underline flex items-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>Update My Delivery Location</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <p className="font-medium text-stone-200 text-sm">
                      Serving All Over Nashik
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Cycle Circle • ND Patel Road • Gangapur Road
                    </p>
                  </div>
                  <div className="pt-1 flex items-center gap-1 text-[11px] text-stone-400">
                    <Clock className="w-3.5 h-3.5 text-stone-500" />
                    <span>10:00 AM - 10:00 PM Daily</span>
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={openLocationModal}
                      className="text-[11px] text-amber-400 hover:text-amber-300 underline flex items-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>Select Delivery Location</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Quick & Legal Links */}
          <div className="space-y-3">
            <h4 className="font-semibold text-white uppercase tracking-wider text-[11px]">
              Customer Care &amp; Legal
            </h4>
            <ul className="space-y-2">
              <li>
                <Link href={hasSetLocation ? `/${nearestOutlet.slug}` : '/#bakery-catalog'} className="hover:text-white transition">
                  Browse Fresh Menu
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-amber-400 text-stone-300 font-medium transition">
                  Customer Sign In
                </Link>
              </li>
              <li>
                <Link href="/account" className="hover:text-white transition">
                  My Orders &amp; Account
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-amber-400 text-stone-300 font-medium transition">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-amber-400 text-stone-300 font-medium transition">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link href="/terms#cancellation" className="hover:text-white transition">
                  Cancellation &amp; Refund Policy
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="pt-8 border-t border-stone-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-stone-500">
          <p>© {new Date().getFullYear()} Puffs &apos;n&apos; Rolls Bakery. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <a
              href={`tel:${hasSetLocation ? nearestOutlet.phone : '+919423639911'}`}
              className="hover:text-stone-300 font-mono"
            >
              {hasSetLocation ? `Direct Kitchen: ${nearestOutlet.phone}` : 'Order Helpline: +91 94236 39911'}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
