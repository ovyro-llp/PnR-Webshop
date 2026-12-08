import { MenuItem, ProductVariant } from '@/types';

const SIZE_REGEX =
  /\s*\((1\/2\s*KG|1\.5\s*KG|2\s*KG|1\s*KG|500\s*gm?|400\s*gm?|300\s*gm?|250\s*gm?|200\s*gm?|100\s*gm?)(?:\s*-\s*(Eggless|With Egg|Egg))?\)\s*$/i;

// Canonicalize known naming inconsistencies between size/flavor entries in the catalog
const BASE_NAME_ALIASES: Record<string, string> = {
  'chocolate cookie delight cake': 'Chocolate Oreo Delight Cake',
  'chocolate oreo delight cake': 'Chocolate Oreo Delight Cake',
  'rasmalai regular cake': 'Rasmalai Cake',
  'rasmalai cake': 'Rasmalai Cake',
  'chocolate sin hazeltine cake': 'Hazeltine Sin Cake',
  'hazeltine sin cake': 'Hazeltine Sin Cake',
  'chocolate sin toffee caramel cake': 'Chocolate Toffee Caramel Sin Cake',
  'chocolate toffee caramel sin cake': 'Chocolate Toffee Caramel Sin Cake',
  'plum cake with extra nuts & rum': 'Plum Cake',
  'plum cake with extra nuts and rum': 'Plum Cake',
  'plum cake': 'Plum Cake',
};

function getWeightOrder(label: string): number {
  const norm = label.toUpperCase().replace(/\s+/g, '');
  if (norm === '100G' || norm === '100GM') return 100;
  if (norm === '200G' || norm === '200GM') return 200;
  if (norm === '250G' || norm === '250GM') return 250;
  if (norm === '300G' || norm === '300GM') return 300;
  if (norm === '400G' || norm === '400GM') return 400;
  if (norm === '1/2KG' || norm === '500G' || norm === '500GM') return 500;
  if (norm === '1KG') return 1000;
  if (norm === '1.5KG') return 1500;
  if (norm === '2KG') return 2000;
  return 9999;
}

function normalizeSizeLabel(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  const upper = trimmed.toUpperCase();
  if (upper === '1/2KG' || upper === '1/2 KG') return '1/2 KG';
  if (upper === '1KG' || upper === '1 KG') return '1 KG';
  if (/^\d+\s*GM?$/i.test(trimmed)) {
    const num = trimmed.replace(/\D/g, '');
    return `${num} gm`;
  }
  return upper;
}

export function parseSizeFromName(name: string): {
  baseName: string;
  sizeLabel: string | null;
  weightLabel: string | null;
  optionLabel: string | null;
} {
  const match = name.match(SIZE_REGEX);
  if (!match) {
    return { baseName: name.trim(), sizeLabel: null, weightLabel: null, optionLabel: null };
  }
  const rawBase = name.slice(0, match.index).trim();
  const weightLabel = normalizeSizeLabel(match[1]);
  const rawDietary = match[2] ? match[2].trim() : null;
  const canonical = BASE_NAME_ALIASES[rawBase.toLowerCase()] || rawBase;

  let optionLabel: string | null = null;
  if (rawDietary) {
    optionLabel = rawDietary.toLowerCase() === 'egg' ? 'With Egg' : rawDietary;
  } else if (/extra nuts/i.test(rawBase)) {
    optionLabel = 'Extra Nuts & Rum';
  } else if (canonical === 'Plum Cake') {
    optionLabel = 'Classic';
  }

  const sizeLabel = optionLabel ? `${weightLabel} • ${optionLabel}` : weightLabel;
  return { baseName: canonical, sizeLabel, weightLabel, optionLabel };
}

function isRealImage(img?: string): boolean {
  return Boolean(img && !img.includes('no-image-available') && !img.includes('unsplash.com'));
}

function isItemSoldOut(item: MenuItem): boolean {
  return item.isAvailable === false || (typeof item.stockQuantity === 'number' && item.stockQuantity <= 0);
}

/**
 * Groups items that share the same base name & category (e.g. "Chocolate Delight Cake (1/2 KG)" and "(1 KG)",
 * or "Plum Cake (400 gm - Eggless)", "(400 gm - With Egg)", "Plum Cake with Extra Nuts & Rum (500 gm)", etc.)
 * into a single MenuItem with a `variants` array so customers can switch weights & options cleanly on one card.
 */
export function groupProductVariants(items: MenuItem[]): MenuItem[] {
  const groups = new Map<
    string,
    {
      baseName: string;
      entries: {
        item: MenuItem;
        sizeLabel: string | null;
        weightLabel: string | null;
        optionLabel: string | null;
      }[];
    }
  >();
  const orderedKeys: string[] = [];

  for (const item of items) {
    const { baseName, sizeLabel, weightLabel, optionLabel } = parseSizeFromName(item.name);
    const key = sizeLabel
      ? `${item.category.toLowerCase()}::${baseName.toLowerCase()}`
      : `single::${item.id}`;

    if (!groups.has(key)) {
      groups.set(key, { baseName, entries: [] });
      orderedKeys.push(key);
    }
    groups.get(key)!.entries.push({ item, sizeLabel, weightLabel, optionLabel });
  }

  return orderedKeys.map((key) => {
    const group = groups.get(key)!;
    if (group.entries.length === 1) {
      const { item, sizeLabel, weightLabel, optionLabel } = group.entries[0];
      if (!sizeLabel) return item;
      const isPreOrder = /pre-?order/i.test(item.description || '');
      return {
        ...item,
        baseName: group.baseName,
        variants: [
          {
            id: item.id,
            label: sizeLabel,
            weightLabel: weightLabel || undefined,
            optionLabel: optionLabel || undefined,
            isPreOrder,
            item,
          },
        ],
      };
    }

    // Sort variants by weight ascending, then Eggless before With Egg / Classic before Extra Nuts
    const sorted = [...group.entries].sort((a, b) => {
      const wDiff = getWeightOrder(a.weightLabel || a.sizeLabel || '') - getWeightOrder(b.weightLabel || b.sizeLabel || '');
      if (wDiff !== 0) return wDiff;
      if (a.item.isVeg !== b.item.isVeg) return a.item.isVeg ? -1 : 1;
      return (a.optionLabel || '').localeCompare(b.optionLabel || '');
    });

    const bestImage = sorted.find((e) => isRealImage(e.item.image))?.item.image;

    const variants: ProductVariant[] = sorted.map((e) => {
      const enrichedItem =
        bestImage && !isRealImage(e.item.image) ? { ...e.item, image: bestImage } : e.item;
      const isPreOrder = /pre-?order/i.test(e.item.description || '');
      return {
        id: e.item.id,
        label: e.sizeLabel || 'Standard',
        weightLabel: e.weightLabel || undefined,
        optionLabel: e.optionLabel || undefined,
        isPreOrder,
        item: enrichedItem,
      };
    });

    const primaryVariant = variants.find((v) => !isItemSoldOut(v.item)) || variants[0];

    return {
      ...primaryVariant.item,
      baseName: group.baseName,
      variants,
    };
  });
}

/**
 * Builds a 2-level selection model (Primary Weight pills + Secondary Option pills)
 * when variants include option labels (e.g. Plum Cake: 400 gm / 500 gm / 1 KG -> Eggless / With Egg / Extra Nuts & Rum).
 */
export function getVariantSelectionModel(variants: ProductVariant[], activeId: string) {
  const active = variants.find((v) => v.id === activeId) || variants[0];
  const hasOptionLabels = variants.some((v) => Boolean(v.optionLabel));
  const distinctWeights = Array.from(
    new Set(variants.map((v) => v.weightLabel || v.label))
  );

  const activeWeight = active.weightLabel || active.label;
  const optionsForActiveWeight = hasOptionLabels
    ? variants.filter((v) => (v.weightLabel || v.label) === activeWeight)
    : [];

  return {
    active,
    hasTwoLevel: hasOptionLabels && distinctWeights.length > 1,
    weights: distinctWeights.map((w) => {
      const matching = variants.filter((v) => (v.weightLabel || v.label) === w);
      const firstAvailable =
        matching.find(
          (v) =>
            v.item.isAvailable !== false &&
            !(typeof v.item.stockQuantity === 'number' && v.item.stockQuantity <= 0)
        ) || matching[0];
      return {
        weight: w,
        targetId: firstAvailable.id,
        isSelected: w === activeWeight,
        isSoldOut: matching.every(
          (v) =>
            v.item.isAvailable === false ||
            (typeof v.item.stockQuantity === 'number' && v.item.stockQuantity <= 0)
        ),
      };
    }),
    optionsForActiveWeight,
  };
}
