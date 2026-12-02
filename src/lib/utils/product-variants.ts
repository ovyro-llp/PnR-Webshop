import { MenuItem, ProductVariant } from '@/types';

const SIZE_REGEX = /\s*\((1\/2\s*KG|1\.5\s*KG|2\s*KG|1\s*KG|500\s*g|250\s*g|300\s*g|200\s*g|100\s*g|1\s*kg|2\s*kg)\)\s*$/i;

// Canonicalize known naming inconsistencies between 1/2 KG and 1 KG entries in the catalog
const BASE_NAME_ALIASES: Record<string, string> = {
  'chocolate cookie delight cake': 'Chocolate Oreo Delight Cake',
  'chocolate oreo delight cake': 'Chocolate Oreo Delight Cake',
  'rasmalai regular cake': 'Rasmalai Cake',
  'rasmalai cake': 'Rasmalai Cake',
  'chocolate sin hazeltine cake': 'Hazeltine Sin Cake',
  'hazeltine sin cake': 'Hazeltine Sin Cake',
  'chocolate sin toffee caramel cake': 'Chocolate Toffee Caramel Sin Cake',
  'chocolate toffee caramel sin cake': 'Chocolate Toffee Caramel Sin Cake',
};

function getWeightOrder(label: string): number {
  const norm = label.toUpperCase().replace(/\s+/g, '');
  if (norm === '100G') return 100;
  if (norm === '200G') return 200;
  if (norm === '250G') return 250;
  if (norm === '300G') return 300;
  if (norm === '1/2KG' || norm === '500G') return 500;
  if (norm === '1KG') return 1000;
  if (norm === '1.5KG') return 1500;
  if (norm === '2KG') return 2000;
  return 9999;
}

function normalizeSizeLabel(raw: string): string {
  const trimmed = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (trimmed === '1/2KG') return '1/2 KG';
  if (trimmed === '1KG') return '1 KG';
  return trimmed;
}

export function parseSizeFromName(name: string): { baseName: string; sizeLabel: string | null } {
  const match = name.match(SIZE_REGEX);
  if (!match) {
    return { baseName: name.trim(), sizeLabel: null };
  }
  const rawBase = name.slice(0, match.index).trim();
  const sizeLabel = normalizeSizeLabel(match[1]);
  const canonical = BASE_NAME_ALIASES[rawBase.toLowerCase()] || rawBase;
  return { baseName: canonical, sizeLabel };
}

function isRealImage(img?: string): boolean {
  return Boolean(img && !img.includes('no-image-available') && !img.includes('unsplash.com'));
}

function isItemSoldOut(item: MenuItem): boolean {
  return item.isAvailable === false || (typeof item.stockQuantity === 'number' && item.stockQuantity <= 0);
}

/**
 * Groups items that share the same base name & category (e.g. "Chocolate Delight Cake (1/2 KG)" and "(1 KG)")
 * into a single MenuItem with a `variants` array so customers can switch sizes cleanly on one card.
 */
export function groupProductVariants(items: MenuItem[]): MenuItem[] {
  const groups = new Map<string, { baseName: string; entries: { item: MenuItem; sizeLabel: string | null }[] }>();
  const orderedKeys: string[] = [];

  for (const item of items) {
    const { baseName, sizeLabel } = parseSizeFromName(item.name);
    // Only group items that actually have a size suffix (or match a known group key with a size suffix)
    const key = sizeLabel
      ? `${item.category.toLowerCase()}::${baseName.toLowerCase()}`
      : `single::${item.id}`;

    if (!groups.has(key)) {
      groups.set(key, { baseName, entries: [] });
      orderedKeys.push(key);
    }
    groups.get(key)!.entries.push({ item, sizeLabel });
  }

  return orderedKeys.map((key) => {
    const group = groups.get(key)!;
    if (group.entries.length === 1) {
      const { item, sizeLabel } = group.entries[0];
      if (!sizeLabel) return item;
      return {
        ...item,
        baseName: group.baseName,
        variants: [{ id: item.id, label: sizeLabel, item }],
      };
    }

    // Sort variants by weight ascending (e.g. 1/2 KG before 1 KG)
    const sorted = [...group.entries].sort((a, b) => {
      return getWeightOrder(a.sizeLabel || '') - getWeightOrder(b.sizeLabel || '');
    });

    // Share the best real image across variants in the same group
    const bestImage = sorted.find((e) => isRealImage(e.item.image))?.item.image;

    const variants: ProductVariant[] = sorted.map((e) => {
      const enrichedItem =
        bestImage && !isRealImage(e.item.image) ? { ...e.item, image: bestImage } : e.item;
      return {
        id: e.item.id,
        label: e.sizeLabel || 'Standard',
        item: enrichedItem,
      };
    });

    // Default primary item: first available (non-sold-out) variant, or first variant
    const primaryVariant = variants.find((v) => !isItemSoldOut(v.item)) || variants[0];

    return {
      ...primaryVariant.item,
      baseName: group.baseName,
      variants,
    };
  });
}
