'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useLocation } from '@/context/LocationContext';
import { Navbar } from '@/components/layout/Navbar';
import { MenuItemCard } from '@/components/menu/MenuItemCard';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { MobileCartBar } from '@/components/cart/MobileCartBar';
import { PageTracker } from '@/components/tracking/PageTracker';
import { Footer } from '@/components/layout/Footer';
import { Category, MenuItem } from '@/types';
import { MENU_ITEMS } from '@/lib/data/mock-data';
import { CategoryIcon } from '@/lib/utils/category-icons';
import {
  Sparkles,
  Navigation,
  Flame,
  Package,
  Store,
  Clock,
  CheckCircle2,
  Search,
  X,
  UtensilsCrossed,
  Cookie,
  Cake,
  Layers,
  Coffee,
  ArrowRight,
  Phone,
  Copy,
  Check,
} from 'lucide-react';
import { slugify } from '@/lib/utils/slugify';
import { groupProductVariants } from '@/lib/utils/product-variants';

export type DietaryFilterType = 'ALL' | 'VEG' | 'NON_VEG' | 'GLUTEN_FREE';

const getCategoryIcon = (category: string) => {
  const lower = category.toLowerCase();
  if (lower.includes('all')) return <Layers className="w-4 h-4" />;
  if (lower.includes('roll')) return <Flame className="w-4 h-4" />;
  if (lower.includes('puff') || lower.includes('pattie')) return <Cookie className="w-4 h-4" />;
  if (lower.includes('cake') || lower.includes('pastr')) return <Cake className="w-4 h-4" />;
  if (lower.includes('bread') || lower.includes('bun')) return <Package className="w-4 h-4" />;
  if (lower.includes('combo') || lower.includes('snack')) return <UtensilsCrossed className="w-4 h-4" />;
  if (lower.includes('bever') || lower.includes('tea') || lower.includes('coffee')) return <Coffee className="w-4 h-4" />;
  return <Sparkles className="w-4 h-4" />;
};

// Smart Category Matcher for Ad URLs (e.g. ?category=cakes, ?category=pastries, etc.)
const resolveCategoryFromParam = (param: string, availableCategories: string[]): string | null => {
  if (!param) return null;
  const raw = param.trim();
  const lower = raw.toLowerCase();
  const slug = slugify(raw);

  // Exact match or slug match
  const exact = availableCategories.find(
    (c) => c.toLowerCase() === lower || slugify(c) === slug
  );
  if (exact) return exact;

  // Common ad URL aliases
  if (lower === 'cakes' || lower === 'cake' || lower === 'celebration-cakes' || slug.includes('celebration-cake')) {
    const celebration = availableCategories.find((c) => c.toLowerCase().includes('celebration'));
    if (celebration) return celebration;
    const found = availableCategories.find((c) => c.toLowerCase().includes('cake'));
    if (found) return found;
  }
  if (lower === 'tea-cakes' || lower === 'tea-time' || lower === 'brownies' || lower === 'mawa') {
    const teaCakes = availableCategories.find((c) => c.toLowerCase().includes('tea') || c.toLowerCase().includes('brownie'));
    if (teaCakes) return teaCakes;
  }
  if (
    lower === 'pastries' ||
    lower === 'pastry' ||
    lower === 'desserts' ||
    slug.includes('pastr') ||
    slug.includes('dessert')
  ) {
    const found = availableCategories.find(
      (c) => c.toLowerCase().includes('pastr') || c.toLowerCase().includes('dessert')
    );
    if (found) return found;
  }
  if (
    lower === 'puffs' ||
    lower === 'puff' ||
    lower === 'rolls' ||
    lower === 'roll' ||
    lower === 'savories' ||
    lower === 'savouries' ||
    slug.includes('puff') ||
    slug.includes('roll') ||
    slug.includes('savor')
  ) {
    const found = availableCategories.find(
      (c) => c.toLowerCase().includes('puff') || c.toLowerCase().includes('roll')
    );
    if (found) return found;
  }
  if (
    lower === 'cookies' ||
    lower === 'cookie' ||
    lower === 'biscuits' ||
    slug.includes('cookie') ||
    slug.includes('biscuit')
  ) {
    const found = availableCategories.find(
      (c) => c.toLowerCase().includes('cookie') || c.toLowerCase().includes('biscuit')
    );
    if (found) return found;
  }
  if (
    lower === 'breads' ||
    lower === 'bread' ||
    lower === 'tea-cakes' ||
    slug.includes('bread') ||
    slug.includes('tea-cake')
  ) {
    const found = availableCategories.find(
      (c) => c.toLowerCase().includes('bread') || c.toLowerCase().includes('tea cake')
    );
    if (found) return found;
  }
  if (lower === 'hampers' || lower === 'combos' || slug.includes('hamper') || slug.includes('combo')) {
    const found = availableCategories.find(
      (c) => c.toLowerCase().includes('hamper') || c.toLowerCase().includes('combo')
    );
    if (found) return found;
  }

  // General substring match
  const partial = availableCategories.find(
    (c) => c.toLowerCase().includes(lower) || lower.includes(c.toLowerCase())
  );
  return partial || null;
};

export default function HomePage() {
  const { nearestOutlet, distanceKm, openLocationModal, deliveryAddress, hasSetLocation } = useLocation();
  const [items, setItems] = useState<MenuItem[]>(() => MENU_ITEMS);
  const [categoriesData, setCategoriesData] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const catParam = new URLSearchParams(window.location.search).get('category');
        if (catParam) {
          const initialCats = ['All', ...Array.from(new Set(MENU_ITEMS.map((i) => i.category)))];
          return resolveCategoryFromParam(catParam, initialCats) || 'All';
        }
      } catch {}
    }
    return 'All';
  });
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('All');
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilterType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // Fetch updated catalog & category hierarchy for storewide master products
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetch('/api/products').then((res) => res.json()).catch(() => null),
      fetch('/api/categories').then((res) => res.json()).catch(() => null),
    ])
      .then(([prodData, catData]) => {
        if (!active) return;
        if (prodData?.success && Array.isArray(prodData.products)) {
          setItems(prodData.products);
        }
        if (catData?.success && Array.isArray(catData.categories)) {
          setCategoriesData(catData.categories);
        }
      })
      .catch(() => {
        if (active) {
          setItems(MENU_ITEMS);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Listen to drawer product navigation & category selection events
  useEffect(() => {
    const handleCategorySelect = (e: Event) => {
      const customEvent = e as CustomEvent<{ category: string }>;
      if (customEvent.detail?.category) {
        setSelectedCategory(customEvent.detail.category);
        updateCategoryInUrl(customEvent.detail.category);
        document.getElementById('bakery-catalog')?.scrollIntoView({ behavior: 'smooth' });
      }
    };
    const handleDietarySelect = (e: Event) => {
      const customEvent = e as CustomEvent<{ dietary: DietaryFilterType }>;
      if (customEvent.detail?.dietary) {
        setDietaryFilter(customEvent.detail.dietary);
        document.getElementById('bakery-catalog')?.scrollIntoView({ behavior: 'smooth' });
      }
    };
    const handleSearch = (e: Event) => {
      const customEvent = e as CustomEvent<{ query: string }>;
      if (customEvent.detail?.query !== undefined) {
        setSearchQuery(customEvent.detail.query);
        document.getElementById('bakery-catalog')?.scrollIntoView({ behavior: 'smooth' });
      }
    };
    window.addEventListener('pnr-select-category', handleCategorySelect);
    window.addEventListener('pnr-set-dietary', handleDietarySelect);
    window.addEventListener('pnr-set-search', handleSearch);
    return () => {
      window.removeEventListener('pnr-select-category', handleCategorySelect);
      window.removeEventListener('pnr-set-dietary', handleDietarySelect);
      window.removeEventListener('pnr-set-search', handleSearch);
    };
  }, []);

  // Group size variants (e.g. 1/2 KG & 1 KG) into single cards with size options
  const groupedItems = useMemo(() => groupProductVariants(items), [items]);

  // Distinct categories list ordered by admin ranking
  const categories = useMemo(() => {
    const itemCatNames = new Set(groupedItems.map((i) => i.category));
    const ordered: string[] = [];
    const seen = new Set<string>();

    categoriesData.forEach((c) => {
      if (itemCatNames.has(c.name) && !seen.has(c.name)) {
        seen.add(c.name);
        ordered.push(c.name);
      }
    });
    groupedItems.forEach((i) => {
      if (!seen.has(i.category)) {
        seen.add(i.category);
        ordered.push(i.category);
      }
    });

    return ['All', ...ordered];
  }, [groupedItems, categoriesData]);

  // Sub-categories for the currently selected category, ordered by admin ranking
  const subCategories = useMemo(() => {
    if (selectedCategory === 'All') return [];
    const catItems = groupedItems.filter((i) => i.category === selectedCategory);
    const activeCatDef = categoriesData.find((c) => c.name === selectedCategory);
    const ordered: string[] = [];
    const seen = new Set<string>();

    (activeCatDef?.subCategories || []).forEach((s) => {
      const hasItems = catItems.some(
        (i) => i.subCategoryId === s.id || i.subCategory === s.name
      );
      if (hasItems && !seen.has(s.name)) {
        seen.add(s.name);
        ordered.push(s.name);
      }
    });
    catItems.forEach((i) => {
      if (i.subCategory && !seen.has(i.subCategory)) {
        seen.add(i.subCategory);
        ordered.push(i.subCategory);
      }
    });

    return ordered.length > 0 ? ['All', ...ordered] : [];
  }, [selectedCategory, groupedItems, categoriesData]);

  // Sync category in URL query params without reloading the page
  const updateCategoryInUrl = (cat: string) => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (cat && cat !== 'All') {
        url.searchParams.set('category', cat);
      } else {
        url.searchParams.delete('category');
      }
      window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
    } catch {}
  };

  const handleSelectCategory = (cat: string, scroll = true) => {
    setSelectedCategory(cat);
    setSelectedSubCategory('All');
    updateCategoryInUrl(cat);
    if (scroll) {
      document.getElementById('bakery-catalog')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // On page load, read ?category= from URL query params and auto-select & smooth scroll
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const catParam = params.get('category');
      if (catParam) {
        const matched = resolveCategoryFromParam(catParam, categories);
        if (matched) {
          setSelectedCategory(matched);
          setTimeout(() => {
            document.getElementById('bakery-catalog')?.scrollIntoView({ behavior: 'smooth' });
          }, 200);

          // Fire Meta Pixel ViewContent for category landing
          if ((window as any).fbq) {
            try {
              (window as any).fbq('track', 'ViewContent', {
                content_name: matched,
                content_category: matched,
              });
            } catch {}
          }
        }
      }
    } catch {}
  }, [categories]);

  // Real-time filter: category + dietary choice + search query
  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return groupedItems.filter((item) => {
      // 1. Dietary filter
      if (dietaryFilter === 'VEG' && !item.isVeg) return false;
      if (dietaryFilter === 'NON_VEG' && item.isVeg) return false;
      if (dietaryFilter === 'GLUTEN_FREE' && !item.isGlutenFree) return false;

      // 2. Category & Sub-Category filter
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (selectedSubCategory !== 'All' && item.subCategory !== selectedSubCategory) {
        return false;
      }

      // 3. Search query filter (matches name, description, category, subcategory)
      if (query) {
        const matchName = item.name.toLowerCase().includes(query) || (item.baseName?.toLowerCase().includes(query) || false);
        const matchDesc = item.description?.toLowerCase().includes(query) || false;
        const matchCat = item.category.toLowerCase().includes(query);
        const matchSubCat = item.subCategory?.toLowerCase().includes(query) || false;
        if (!matchName && !matchDesc && !matchCat && !matchSubCat) {
          return false;
        }
      }

      return true;
    });
  }, [groupedItems, selectedCategory, selectedSubCategory, dietaryFilter, searchQuery]);

  const vegCount = useMemo(() => groupedItems.filter((i) => i.isVeg).length, [groupedItems]);
  const nonVegCount = useMemo(() => groupedItems.filter((i) => !i.isVeg).length, [groupedItems]);

  return (
    <>
      <PageTracker
        pixelId={nearestOutlet.defaultMetaPixelId || undefined}
        googleAdsId={nearestOutlet.defaultGoogleAdsId || undefined}
        outletSlug={nearestOutlet.slug}
      />
      <div className="min-h-screen flex flex-col bg-[#FDFCFB] overflow-x-hidden w-full">
        <Navbar currentOutletSlug={nearestOutlet.slug} />

        {/* Top Compact Outlet & Doorstep Delivery Status Bar (Desktop only, mobile location is exclusively at top-right navbar) */}
        <div className="hidden sm:block bg-[#FAF8F5] border-b border-stone-200/80 py-2.5 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse shrink-0" />
              {hasSetLocation && deliveryAddress ? (
                <p className="text-xs text-stone-800 truncate">
                  Dispatched fresh from <strong className="font-semibold text-stone-900">{nearestOutlet.name}</strong> ({nearestOutlet.area})
                </p>
              ) : (
                <p className="text-xs text-stone-800 truncate">
                  Freshly baked artisanal bakes delivered across Nashik • <strong className="font-semibold text-stone-900">Express Doorstep Delivery</strong>
                </p>
              )}
              {hasSetLocation && distanceKm && (
                <span className="text-[10px] font-mono text-stone-600 bg-stone-100 px-2 py-0.5 rounded-full border border-stone-200 shrink-0">
                  {distanceKm} km
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openLocationModal}
                className="text-xs font-bold text-amber-800 hover:text-amber-950 underline underline-offset-2 flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Navigation className="w-3.5 h-3.5 text-amber-700" />
                <span>{hasSetLocation ? 'Change Outlet / Location' : 'Choose Outlet / Location'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* =========================================================================
            LIVE COUNTER CATALOG SECTION (DIRECT PRODUCTS + LEFT NAVIGATION)
           ========================================================================= */}
        <main id="bakery-catalog" className="py-6 sm:py-8 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 flex-1 w-full">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-2 border-b border-stone-200/80">
            <div>
              <span className="text-[10px] uppercase tracking-widest font-semibold text-stone-400 block">
                Artisanal Counter Menu
              </span>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-serif font-bold text-stone-900 mt-0.5">
                Baking Fresh at {nearestOutlet.area}
              </h1>
            </div>
            <p className="text-xs text-stone-500 font-medium">
              Handcrafted daily in small batches • Express Delivery across Nashik
            </p>
          </div>

          <div className="flex flex-col lg:flex-row gap-8 items-start w-full">
            {/* =====================================================================
                STICKY LEFT-SIDE NAVIGATION & CATEGORIZATION SIDEBAR (DESKTOP)
               ===================================================================== */}
            <aside className="hidden lg:block w-72 shrink-0 sticky top-20 space-y-4 bg-[#FAF8F5]/90 p-4 sm:p-5 rounded-3xl border border-stone-200/90 shadow-2xs">
              {/* Left Search Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-stone-700" />
                    <span>Find Product</span>
                  </label>
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="text-[10px] text-stone-500 hover:text-stone-800 font-semibold cursor-pointer underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-stone-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search rolls, puffs, cakes..."
                    className="w-full pl-9 pr-8 py-2 bg-white border border-stone-300 rounded-xl text-xs placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-stone-900 focus:border-stone-900 transition"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-700 p-0.5 rounded-full cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Left Dietary Filter */}
              <div className="space-y-1.5 pt-2 border-t border-stone-200/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 block">
                  Dietary Choice
                </span>
                <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-2xl border border-stone-200/80">
                  <button
                    type="button"
                    onClick={() => setDietaryFilter('ALL')}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition text-center cursor-pointer ${
                      dietaryFilter === 'ALL'
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietaryFilter('VEG')}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition text-center cursor-pointer ${
                      dietaryFilter === 'VEG'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-700 hover:text-emerald-950 bg-emerald-50/50'
                    }`}
                  >
                    Veg
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietaryFilter('NON_VEG')}
                    className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition text-center cursor-pointer ${
                      dietaryFilter === 'NON_VEG'
                        ? 'bg-rose-700 text-white shadow-xs'
                        : 'text-rose-700 hover:text-rose-950 bg-rose-50/50'
                    }`}
                  >
                    Non-Veg
                  </button>
                </div>
              </div>

              {/* Left Vertical Categories Navigation List */}
              <div className="space-y-1.5 pt-2 border-t border-stone-200/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 block">
                  Bakery Categories
                </span>
                <nav className="space-y-1 max-h-[50vh] overflow-y-auto pr-1">
                  {categories.map((cat) => {
                    const isSelected = selectedCategory === cat;
                    const count =
                      cat === 'All'
                        ? groupedItems.filter((i) => {
                            if (dietaryFilter === 'VEG' && !i.isVeg) return false;
                            if (dietaryFilter === 'NON_VEG' && i.isVeg) return false;
                            if (dietaryFilter === 'GLUTEN_FREE' && !i.isGlutenFree) return false;
                            return true;
                          }).length
                        : groupedItems.filter((i) => {
                            if (dietaryFilter === 'VEG' && !i.isVeg) return false;
                            if (dietaryFilter === 'NON_VEG' && i.isVeg) return false;
                            if (dietaryFilter === 'GLUTEN_FREE' && !i.isGlutenFree) return false;
                            return i.category === cat;
                          }).length;

                    const catDef = categoriesData.find((c) => c.name === cat);

                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          handleSelectCategory(cat, true);
                        }}
                        className={`w-full px-3 py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-between transition cursor-pointer group ${
                          isSelected
                            ? 'bg-stone-900 text-white shadow-sm'
                            : 'bg-white hover:bg-stone-100 text-stone-700 border border-stone-200/80 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={isSelected ? 'text-amber-400' : 'text-amber-700'}>
                            {cat === 'All' ? (
                              <Layers className="w-4 h-4" />
                            ) : (
                              <CategoryIcon
                                icon={catDef?.icon}
                                categoryId={catDef?.id}
                                categoryName={cat}
                                className="w-4 h-4"
                                inheritColor
                              />
                            )}
                          </span>
                          <span className="truncate">{cat === 'All' ? 'All Counter Bakes' : cat}</span>
                        </div>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white font-bold'
                              : 'bg-stone-100 text-stone-600 group-hover:bg-stone-200'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Direct Kitchen Hotline Box */}
              <div className="p-3 bg-amber-50/80 rounded-2xl border border-amber-200/80 space-y-1 text-xs">
                <span className="text-[10px] uppercase font-bold text-amber-900 block flex items-center gap-1.5">
                  <Phone className="w-3 h-3 text-amber-800" />
                  <span>{hasSetLocation ? 'Direct Kitchen Hotline' : 'Bakery Order Hotline'}</span>
                </span>
                <a
                  href={`tel:${hasSetLocation ? nearestOutlet.phone : '+919423639911'}`}
                  className="font-mono text-xs font-bold text-stone-900 hover:text-amber-900 flex items-center gap-1"
                >
                  <span>{hasSetLocation ? nearestOutlet.phone : '+91 94236 39911'}</span>
                </a>
                <p className="text-[10px] text-stone-500">
                  {hasSetLocation
                    ? `${nearestOutlet.name.replace("Puffs 'n' Rolls - ", '')} • ${nearestOutlet.openingHours}`
                    : "Puffs 'n' Rolls Nashik • 10:00 AM - 10:00 PM"}
                </p>
              </div>
            </aside>

            {/* =====================================================================
                RIGHT PRODUCT CATALOG AREA
               ===================================================================== */}
            <div className="flex-1 min-w-0 space-y-4 w-full">
              {/* Mobile-Only Search & Quick Filter Pills */}
              <div className="lg:hidden space-y-2.5">
                {/* Mobile Search input */}
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-stone-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search rolls, puffs, cakes..."
                    className="w-full pl-9 pr-8 py-2.5 bg-white border border-stone-200 rounded-xl text-xs placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-stone-900"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-700 p-0.5 rounded-full"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Mobile Dietary Choice Toggle */}
                <div className="flex items-center p-0.5 bg-stone-100 rounded-xl border border-stone-200/80 w-full">
                  <button
                    type="button"
                    onClick={() => setDietaryFilter('ALL')}
                    className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold transition text-center cursor-pointer ${
                      dietaryFilter === 'ALL'
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    All Items
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietaryFilter('VEG')}
                    className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold transition text-center cursor-pointer ${
                      dietaryFilter === 'VEG'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-700 hover:text-emerald-950'
                    }`}
                  >
                    Veg ({vegCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietaryFilter('NON_VEG')}
                    className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold transition text-center cursor-pointer ${
                      dietaryFilter === 'NON_VEG'
                        ? 'bg-rose-700 text-white shadow-xs'
                        : 'text-rose-700 hover:text-rose-950'
                    }`}
                  >
                    Non-Veg ({nonVegCount})
                  </button>
                </div>

                {/* Mobile Horizontal Category Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => handleSelectCategory(cat, false)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                        selectedCategory === cat
                          ? 'bg-[#1C1917] text-white shadow-xs'
                          : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                      }`}
                    >
                      <span>{cat === 'All' ? 'All' : cat}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Status & Active Search Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-stone-200/80 shadow-2xs">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="font-serif font-bold text-stone-900 text-base sm:text-lg">
                    {selectedCategory === 'All' ? 'All Counter Bakes' : selectedCategory}
                  </h3>
                  <span className="text-[11px] font-mono text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200">
                    {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {searchQuery && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-stone-500">
                      Matching &ldquo;<strong className="text-stone-800">{searchQuery}</strong>&rdquo;
                    </span>
                    <button
                      onClick={() => setSearchQuery('')}
                      className="text-amber-800 hover:text-amber-950 font-bold underline cursor-pointer text-[11px]"
                    >
                      Clear Search
                    </button>
                  </div>
                )}
              </div>

              {/* Product Cards Grid */}
              {subCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                  {subCategories.map((sub) => {
                    const count =
                      sub === 'All'
                        ? groupedItems.filter((i) => i.category === selectedCategory).length
                        : groupedItems.filter(
                            (i) => i.category === selectedCategory && i.subCategory === sub
                          ).length;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => setSelectedSubCategory(sub)}
                        className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1 ${
                          selectedSubCategory === sub
                            ? 'bg-amber-700 text-white shadow-2xs'
                            : 'bg-amber-50/70 hover:bg-amber-100 text-amber-900 border border-amber-200/70'
                        }`}
                      >
                        <span>{sub}</span>
                        <span className="text-[10px] opacity-80">({count})</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredItems.length === 0 ? (
                <div className="p-10 text-center bg-stone-50 rounded-3xl border border-stone-200 space-y-3">
                  <Package className="w-10 h-10 text-stone-400 mx-auto" />
                  <p className="font-serif font-bold text-stone-800 text-base">No items matching this selection</p>
                  <p className="text-xs text-stone-500 max-w-md mx-auto">
                    We couldn&apos;t find any baked items matching your search or filters. Try clearing your search query or resetting filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      handleSelectCategory('All', false);
                      setDietaryFilter('ALL');
                    }}
                    className="mt-2 px-5 py-2 bg-stone-900 text-white text-xs font-bold rounded-full hover:bg-stone-800 transition cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                  {filteredItems.map((item) => (
                    <MenuItemCard key={item.id} item={item} outletSlug={nearestOutlet.slug} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Footer */}
        <Footer />

        {/* Mobile Sticky Cart Bar & Cart Drawer */}
        <MobileCartBar />
        <CartDrawer outletSlug={nearestOutlet.slug} />
      </div>
    </>
  );
}
