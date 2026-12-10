import React from 'react';
import {
  Cake,
  CakeSlice,
  Candy,
  ChefHat,
  Cherry,
  Coffee,
  Cookie,
  Croissant,
  Donut,
  Flame,
  Gift,
  IceCreamCone,
  Leaf,
  PawPrint,
  Pizza,
  Sandwich,
  Sparkles,
  Tag,
  Wheat,
  type LucideIcon,
} from 'lucide-react';

export type CategoryIconKey =
  | 'cake'
  | 'cake-slice'
  | 'croissant'
  | 'cookie'
  | 'coffee'
  | 'wheat'
  | 'sandwich'
  | 'donut'
  | 'pizza'
  | 'ice-cream'
  | 'candy'
  | 'cherry'
  | 'chef-hat'
  | 'gift'
  | 'sparkles'
  | 'flame'
  | 'leaf'
  | 'paw'
  | 'tag';

export interface CategoryIconOption {
  key: CategoryIconKey;
  label: string;
  colorClass: string;
  Icon: LucideIcon;
}

export const CATEGORY_ICON_OPTIONS: CategoryIconOption[] = [
  { key: 'cake', label: 'Celebration Cake', colorClass: 'text-amber-700', Icon: Cake },
  { key: 'cake-slice', label: 'Pastry Slice', colorClass: 'text-rose-600', Icon: CakeSlice },
  { key: 'croissant', label: 'Puff & Croissant', colorClass: 'text-amber-700', Icon: Croissant },
  { key: 'cookie', label: 'Cookie & Khari', colorClass: 'text-amber-800', Icon: Cookie },
  { key: 'coffee', label: 'Tea-Time', colorClass: 'text-stone-700', Icon: Coffee },
  { key: 'wheat', label: 'Bread & Grain', colorClass: 'text-amber-700', Icon: Wheat },
  { key: 'sandwich', label: 'Loaf & Sandwich', colorClass: 'text-amber-800', Icon: Sandwich },
  { key: 'donut', label: 'Doughnut', colorClass: 'text-pink-600', Icon: Donut },
  { key: 'pizza', label: 'Savory & Calzone', colorClass: 'text-orange-600', Icon: Pizza },
  { key: 'ice-cream', label: 'Cold Dessert', colorClass: 'text-sky-600', Icon: IceCreamCone },
  { key: 'candy', label: 'Sweet Treat', colorClass: 'text-pink-600', Icon: Candy },
  { key: 'cherry', label: 'Fruit & Berry', colorClass: 'text-rose-600', Icon: Cherry },
  { key: 'chef-hat', label: 'Chef Special', colorClass: 'text-stone-800', Icon: ChefHat },
  { key: 'gift', label: 'Gift & Hamper', colorClass: 'text-amber-700', Icon: Gift },
  { key: 'sparkles', label: 'Festive / New', colorClass: 'text-amber-600', Icon: Sparkles },
  { key: 'flame', label: 'Hot & Spicy', colorClass: 'text-rose-600', Icon: Flame },
  { key: 'leaf', label: 'Healthy / Veg', colorClass: 'text-emerald-700', Icon: Leaf },
  { key: 'paw', label: 'Pet Treats', colorClass: 'text-amber-700', Icon: PawPrint },
  { key: 'tag', label: 'General Tag', colorClass: 'text-stone-600', Icon: Tag },
];

export const DEFAULT_CATEGORY_ICON_BY_ID: Record<string, CategoryIconKey> = {
  'cat-christmas-special': 'sparkles',
  'cat-celebration-cakes': 'cake',
  'cat-pastries-desserts': 'cake-slice',
  'cat-puffs-savories': 'croissant',
  'cat-high-tea': 'cookie',
  'cat-tea-time-cakes': 'coffee',
  'cat-breads-daily': 'wheat',
  'cat-ice-cream': 'paw',
};

const ICON_MAP = new Map<string, CategoryIconOption>(
  CATEGORY_ICON_OPTIONS.map((opt) => [opt.key, opt])
);

export function isCustomIconUrl(icon?: string): boolean {
  if (!icon) return false;
  return (
    icon.startsWith('/') ||
    icon.startsWith('http://') ||
    icon.startsWith('https://') ||
    icon.startsWith('data:image/')
  );
}

export function resolveCategoryIconKey(
  icon?: string,
  categoryId?: string,
  categoryName?: string
): CategoryIconKey {
  if (icon && ICON_MAP.has(icon)) return icon as CategoryIconKey;
  if (categoryId && DEFAULT_CATEGORY_ICON_BY_ID[categoryId]) {
    return DEFAULT_CATEGORY_ICON_BY_ID[categoryId];
  }
  const lower = (categoryName || '').toLowerCase();
  if (lower.includes('pet')) return 'paw';
  if (lower.includes('ice-cream') || lower.includes('ice cream')) return 'ice-cream';
  if (lower.includes('christmas') || lower.includes('festive')) return 'sparkles';
  if (lower.includes('fried')) return 'flame';
  if (lower.includes('tea-time') || lower.includes('tea time') || lower.includes('brownie')) return 'coffee';
  if (lower.includes('pastr') || lower.includes('dessert')) return 'cake-slice';
  if (lower.includes('puff') || lower.includes('croissant')) return 'croissant';
  if (lower.includes('khari') || lower.includes('cookie')) return 'cookie';
  if (lower.includes('bread')) return 'wheat';
  if (lower.includes('cake')) return 'cake';
  return 'tag';
}

export function CategoryIcon({
  icon,
  categoryId,
  categoryName,
  className = 'w-4 h-4',
  inheritColor = false,
}: {
  icon?: string;
  categoryId?: string;
  categoryName?: string;
  className?: string;
  inheritColor?: boolean;
}) {
  if (isCustomIconUrl(icon)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={icon}
        alt={categoryName || 'Category icon'}
        className={`${className} object-contain shrink-0`.trim()}
      />
    );
  }
  const key = resolveCategoryIconKey(icon, categoryId, categoryName);
  const option = ICON_MAP.get(key) || CATEGORY_ICON_OPTIONS[CATEGORY_ICON_OPTIONS.length - 1];
  const IconComp = option.Icon;
  return (
    <IconComp
      className={`${className} ${inheritColor ? '' : option.colorClass}`.trim()}
    />
  );
}
