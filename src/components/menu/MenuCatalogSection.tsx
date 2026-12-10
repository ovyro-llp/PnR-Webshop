'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Category, MenuItem } from '@/types';
import { MenuItemCard } from './MenuItemCard';
import { Package, Sparkles, Copy, Check } from 'lucide-react';
import { DietarySymbol, GlutenFreeSymbol } from '@/components/ui/DietarySymbol';
import { slugify } from '@/lib/utils/slugify';
import { groupProductVariants } from '@/lib/utils/product-variants';
import { CategoryIcon } from '@/lib/utils/category-icons';

interface MenuCatalogSectionProps {
  items: MenuItem[];
  categoriesData?: Category[];
  outletSlug: string;
  title?: string;
  subtitle?: string;
}

export type DietaryFilterType = 'ALL' | 'VEG' | 'NON_VEG' | 'GLUTEN_FREE';

export function MenuCatalogSection({
  items,
  categoriesData = [],
  outletSlug,
  title = 'Fresh Counter Menu',
  subtitle = 'Baked in small batches throughout the day. Express delivery across Nashik.',
}: MenuCatalogSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('All');
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilterType>('ALL');

  const groupedItems = useMemo(() => groupProductVariants(items), [items]);

  const categories = useMemo(() => {
    const itemCatNames = new Set(groupedItems.map((i) => i.category));
    const ordered: string[] = [];
    const seen = new Set<string>();

    // Preserve admin-ranked category order first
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

  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat);
    setSelectedSubCategory('All');
    updateCategoryInUrl(cat);
  };

  // On mount, read ?category= from URL query params
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const catParam = params.get('category');
      if (catParam) {
        const normalizedTarget = catParam.toLowerCase().trim();
        const matched = categories.find(
          (c) =>
            c.toLowerCase() === normalizedTarget ||
            slugify(c) === slugify(normalizedTarget)
        );
        if (matched) {
          setSelectedCategory(matched);

          // Track Meta Pixel ViewContent for category landing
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

  const filteredItems = useMemo(() => {
    return groupedItems.filter((item) => {
      // 1. Category & Sub-Category Filter
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (selectedSubCategory !== 'All' && item.subCategory !== selectedSubCategory) {
        return false;
      }
      // 2. Dietary Filter
      if (dietaryFilter === 'VEG' && !item.isVeg) {
        return false;
      }
      if (dietaryFilter === 'NON_VEG' && item.isVeg) {
        return false;
      }
      if (dietaryFilter === 'GLUTEN_FREE' && !item.isGlutenFree) {
        return false;
      }
      return true;
    });
  }, [groupedItems, selectedCategory, selectedSubCategory, dietaryFilter]);

  const vegCount = useMemo(() => groupedItems.filter((i) => i.isVeg).length, [groupedItems]);
  const nonVegCount = useMemo(() => groupedItems.filter((i) => !i.isVeg).length, [groupedItems]);
  const glutenFreeCount = useMemo(() => groupedItems.filter((i) => i.isGlutenFree).length, [groupedItems]);

  return (
    <section className="space-y-6 w-full">
      {/* Header and Filter Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2 border-b border-stone-200/70">
        <div>
          <span className="text-[10px] uppercase tracking-widest font-semibold text-stone-400 block">
            Counter Selection
          </span>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 mt-0.5">
            {title}
          </h2>
          <p className="text-xs text-stone-500 mt-0.5 max-w-xl">
            {subtitle}
          </p>
        </div>

        {/* Dietary Multi-Option Filter Controls */}
        <div className="shrink-0 flex items-center gap-2">
          <div className="inline-flex items-center p-1 bg-white border border-stone-200/90 rounded-2xl shadow-2xs">
            {/* All / Both */}
            <button
              type="button"
              onClick={() => setDietaryFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                dietaryFilter === 'ALL'
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-stone-300" />
              <span>All ({items.length})</span>
            </button>

            {/* Veg Only */}
            <button
              type="button"
              onClick={() => setDietaryFilter('VEG')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                dietaryFilter === 'VEG'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-emerald-800 hover:text-emerald-950 bg-emerald-50/50'
              }`}
            >
              <DietarySymbol isVeg={true} size="xs" />
              <span>Veg ({vegCount})</span>
            </button>

            {/* Non-Veg Only */}
            <button
              type="button"
              onClick={() => setDietaryFilter('NON_VEG')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                dietaryFilter === 'NON_VEG'
                  ? 'bg-[#7d4a2f] text-white shadow-xs'
                  : 'text-[#7d4a2f] hover:text-amber-950 bg-amber-50/50'
              }`}
            >
              <DietarySymbol isVeg={false} size="xs" />
              <span>Non-Veg ({nonVegCount})</span>
            </button>

            {/* Gluten Free Only */}
            <button
              type="button"
              onClick={() => setDietaryFilter('GLUTEN_FREE')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                dietaryFilter === 'GLUTEN_FREE'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-800 hover:text-amber-950 bg-amber-50/50'
              }`}
            >
              <GlutenFreeSymbol size="xs" />
              <span>Gluten-Free ({glutenFreeCount})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Category Pills Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
        {categories.map((cat) => {
          const count = cat === 'All'
            ? items.length
            : items.filter((i) => i.category === cat).length;
          const catDef = categoriesData.find((c) => c.name === cat);

          return (
            <button
              key={cat}
              onClick={() => handleSelectCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                selectedCategory === cat
                  ? 'bg-[#1C1917] text-white shadow-xs'
                  : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
              }`}
            >
              {cat !== 'All' && (
                <CategoryIcon
                  icon={catDef?.icon}
                  categoryId={catDef?.id}
                  categoryName={cat}
                  className="w-3.5 h-3.5 shrink-0"
                  inheritColor={selectedCategory === cat}
                />
              )}
              <span>{cat}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  selectedCategory === cat
                    ? 'bg-white/20 text-white'
                    : 'bg-stone-200/80 text-stone-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sub-Category Pills Navigation */}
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

      {/* Products Grid */}
      {filteredItems.length === 0 ? (
        <div className="p-10 text-center bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
          <Package className="w-8 h-8 text-stone-400 mx-auto" />
          <p className="font-serif font-bold text-stone-800 text-sm">
            No items match this filter
          </p>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Try switching back to &apos;All&apos; or changing your dietary preference to see all freshly baked items.
          </p>
          <button
            type="button"
            onClick={() => {
              handleSelectCategory('All');
              setDietaryFilter('ALL');
            }}
            className="px-4 py-2 bg-stone-900 text-white rounded-full text-xs font-bold hover:bg-stone-800 transition cursor-pointer"
          >
            Show All Products
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {filteredItems.map((item) => (
            <MenuItemCard key={item.id} item={item} outletSlug={outletSlug} />
          ))}
        </div>
      )}
    </section>
  );
}
