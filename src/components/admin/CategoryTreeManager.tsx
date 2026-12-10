'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Edit2,
  FolderTree,
  GripVertical,
  Package,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { Category, MenuItem, SubCategory } from '@/types';
import {
  CATEGORY_ICON_OPTIONS,
  CategoryIcon,
  isCustomIconUrl,
  resolveCategoryIconKey,
} from '@/lib/utils/category-icons';

interface CategoryTreeManagerProps {
  categories: Category[];
  products: MenuItem[];
  onMoveProduct: (
    productId: string,
    targetCategory: Category,
    targetSubCategory?: SubCategory
  ) => Promise<void>;
  onCreateCategory: (name: string) => Promise<Category | null>;
  onUpdateCategory: (categoryId: string, name: string) => Promise<void>;
  onUpdateCategoryIcon: (categoryId: string, icon: string) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onCreateSubCategory: (categoryId: string, name: string) => Promise<SubCategory | null>;
  onUpdateSubCategory: (
    categoryId: string,
    subCategoryId: string,
    name: string
  ) => Promise<void>;
  onDeleteSubCategory: (categoryId: string, subCategoryId: string) => Promise<void>;
  onReorderCategories: (orderedCategoryIds: string[]) => Promise<void>;
  onReorderSubCategories: (
    categoryId: string,
    orderedSubCategoryIds: string[]
  ) => Promise<void>;
  onClose: () => void;
}

type DragItem =
  | { kind: 'product'; productId: string }
  | { kind: 'category'; categoryId: string }
  | { kind: 'subcategory'; categoryId: string; subCategoryId: string }
  | null;

type DropTarget =
  | { type: 'category'; categoryId: string }
  | { type: 'subcategory'; categoryId: string; subCategoryId: string }
  | null;

export function CategoryTreeManager({
  categories,
  products,
  onMoveProduct,
  onCreateCategory,
  onUpdateCategory,
  onUpdateCategoryIcon,
  onDeleteCategory,
  onCreateSubCategory,
  onUpdateSubCategory,
  onDeleteSubCategory,
  onReorderCategories,
  onReorderSubCategories,
  onClose,
}: CategoryTreeManagerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (categories.length > 0) initial[categories[0].id] = true;
    return initial;
  });
  const [collapsedSubs, setCollapsedSubs] = useState<Record<string, boolean>>({});

  const [dragItem, setDragItem] = useState<DragItem>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const draggedProductId = dragItem?.kind === 'product' ? dragItem.productId : null;

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newSubCategoryNames, setNewSubCategoryNames] = useState<Record<string, string>>({});

  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [iconPickerCatId, setIconPickerCatId] = useState<string | null>(null);
  const [customIconUrl, setCustomIconUrl] = useState('');
  const [isUploadingIcon, setIsUploadingIcon] = useState(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editingSubName, setEditingSubName] = useState('');

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Build lookup of products grouped by category -> subcategory (and direct/unmatched)
  const treeData = useMemo(() => {
    const categoryNames = new Set(categories.map((c) => c.name));
    const orphanProducts = products.filter((p) => !categoryNames.has(p.category));

    const branches = categories.map((cat) => {
      const catProducts = products.filter((p) => p.category === cat.name);
      const assignedIds = new Set<string>();

      const subBranches = (cat.subCategories || []).map((sub) => {
        const subProducts = catProducts.filter(
          (p) => p.subCategoryId === sub.id || p.subCategory === sub.name
        );
        subProducts.forEach((p) => assignedIds.add(p.id));
        return { sub, products: subProducts };
      });

      const directProducts = catProducts.filter((p) => !assignedIds.has(p.id));

      return {
        category: cat,
        totalCount: catProducts.length,
        subBranches,
        directProducts,
      };
    });

    return { branches, orphanProducts };
  }, [categories, products]);

  // Filter branches when searchQuery is active
  const filteredBranches = useMemo(() => {
    if (!normalizedQuery) return treeData.branches;

    return treeData.branches
      .map((branch) => {
        const catMatches = branch.category.name.toLowerCase().includes(normalizedQuery);
        const matchingDirect = catMatches
          ? branch.directProducts
          : branch.directProducts.filter((p) =>
              p.name.toLowerCase().includes(normalizedQuery)
            );

        const matchingSubs = branch.subBranches
          .map((sb) => {
            const subMatches = sb.sub.name.toLowerCase().includes(normalizedQuery);
            const matchingProds =
              catMatches || subMatches
                ? sb.products
                : sb.products.filter((p) => p.name.toLowerCase().includes(normalizedQuery));
            return { ...sb, products: matchingProds, matched: subMatches || matchingProds.length > 0 };
          })
          .filter((sb) => catMatches || sb.matched);

        const hasMatch =
          catMatches || matchingDirect.length > 0 || matchingSubs.length > 0;
        if (!hasMatch) return null;

        return {
          ...branch,
          directProducts: matchingDirect,
          subBranches: matchingSubs,
        };
      })
      .filter((b): b is NonNullable<typeof b> => b !== null);
  }, [treeData.branches, normalizedQuery]);

  const toggleCategory = (catId: string) => {
    setExpandedCats((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const toggleSubCategory = (subId: string) => {
    setCollapsedSubs((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  const expandAll = () => {
    const nextCats: Record<string, boolean> = {};
    categories.forEach((c) => {
      nextCats[c.id] = true;
    });
    setExpandedCats(nextCats);
    setCollapsedSubs({});
  };

  const collapseAll = () => {
    setExpandedCats({});
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    const created = await onCreateCategory(trimmed);
    if (created) {
      setNewCategoryName('');
      setExpandedCats((prev) => ({ ...prev, [created.id]: true }));
    }
  };

  const handleAddSubCategory = async (e: React.FormEvent, categoryId: string) => {
    e.preventDefault();
    const trimmed = (newSubCategoryNames[categoryId] || '').trim();
    if (!trimmed) return;
    const created = await onCreateSubCategory(categoryId, trimmed);
    if (created) {
      setNewSubCategoryNames((prev) => ({ ...prev, [categoryId]: '' }));
      setExpandedCats((prev) => ({ ...prev, [categoryId]: true }));
      setCollapsedSubs((prev) => ({ ...prev, [created.id]: false }));
    }
  };

  const handleProductDrop = async (
    e: React.DragEvent,
    targetCategory: Category,
    targetSubCategory?: SubCategory
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const activeDrag = dragItem;
    setDragItem(null);
    setDropTarget(null);

    // 1. Reorder Categories when dragging a category onto another category
    if (activeDrag?.kind === 'category' && !targetSubCategory) {
      if (activeDrag.categoryId === targetCategory.id) return;
      const ids = categories.map((c) => c.id);
      const fromIdx = ids.indexOf(activeDrag.categoryId);
      const toIdx = ids.indexOf(targetCategory.id);
      if (fromIdx === -1 || toIdx === -1) return;
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, activeDrag.categoryId);
      await onReorderCategories(ids);
      return;
    }

    // 2. Reorder Sub-Categories when dragging a sub-category onto another sub-category in same category
    if (
      activeDrag?.kind === 'subcategory' &&
      targetSubCategory &&
      activeDrag.categoryId === targetCategory.id
    ) {
      if (activeDrag.subCategoryId === targetSubCategory.id) return;
      const ids = (targetCategory.subCategories || []).map((s) => s.id);
      const fromIdx = ids.indexOf(activeDrag.subCategoryId);
      const toIdx = ids.indexOf(targetSubCategory.id);
      if (fromIdx === -1 || toIdx === -1) return;
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, activeDrag.subCategoryId);
      await onReorderSubCategories(targetCategory.id, ids);
      return;
    }

    // 3. Move Product into target Category / Sub-Category
    const pid = e.dataTransfer.getData('text/plain') || (activeDrag?.kind === 'product' ? activeDrag.productId : null);
    if (!pid) return;

    setExpandedCats((prev) => ({ ...prev, [targetCategory.id]: true }));
    if (targetSubCategory) {
      setCollapsedSubs((prev) => ({ ...prev, [targetSubCategory.id]: false }));
    }

    await onMoveProduct(pid, targetCategory, targetSubCategory);
  };

  const renderProductPill = (product: MenuItem, showUnmatchedHint = false) => {
    const isDragging = draggedProductId === product.id;
    return (
      <div
        key={product.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', product.id);
          e.dataTransfer.effectAllowed = 'move';
          setDragItem({ kind: 'product', productId: product.id });
        }}
        onDragEnd={() => {
          setDragItem(null);
          setDropTarget(null);
        }}
        className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition select-none cursor-grab active:cursor-grabbing ${
          isDragging
            ? 'opacity-40 border-amber-400 bg-amber-50 scale-[0.98]'
            : 'bg-white border-stone-200 hover:border-amber-400 hover:shadow-2xs text-stone-800'
        }`}
        title={`Drag "${product.name}" to move to another category or sub-category`}
      >
        <GripVertical className="w-3.5 h-3.5 text-stone-300 group-hover:text-amber-600 shrink-0" />
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            product.isVeg ? 'bg-emerald-500' : 'bg-rose-500'
          }`}
          title={product.isVeg ? 'Veg' : 'Non-Veg'}
        />
        <span className="font-medium truncate max-w-[200px] sm:max-w-[240px]">
          {product.name}
        </span>
        {showUnmatchedHint && product.subCategory && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
            {product.subCategory}
          </span>
        )}
        <span className="text-[10px] font-mono text-stone-400 ml-auto shrink-0">
          ₹{product.price}
        </span>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-60 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in">
      <div className="bg-[#FAF8F5] border border-stone-200 rounded-3xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-5 sm:px-7 py-4 bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <FolderTree className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-lg text-stone-900">
                Category &amp; Product Tree Manager
              </h3>
              <p className="text-xs text-stone-500">
                Drag any product onto a category or sub-category to reorganize, or add new branches inline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-800 rounded-full hover:bg-stone-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar: Search, Expand/Collapse, Add Category */}
        <div className="px-5 sm:px-7 py-3.5 border-b border-stone-200 bg-[#FAF8F5] flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search categories, sub-categories, or products..."
                className="w-full pl-9 pr-8 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={expandAll}
              className="px-2.5 py-2 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-[11px] font-semibold text-stone-700 flex items-center gap-1 transition cursor-pointer shrink-0"
              title="Expand all categories"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Expand All</span>
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="px-2.5 py-2 bg-white hover:bg-stone-100 border border-stone-200 rounded-xl text-[11px] font-semibold text-stone-700 flex items-center gap-1 transition cursor-pointer shrink-0"
              title="Collapse all categories"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Collapse All</span>
            </button>
          </div>

          <form onSubmit={handleAddCategory} className="flex items-center gap-2">
            <input
              type="text"
              placeholder="+ New Category name..."
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              className="flex-1 sm:w-56 px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
            />
            <button
              type="submit"
              disabled={!newCategoryName.trim()}
              className="px-3.5 py-2 bg-[#1C1917] hover:bg-stone-800 disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Category</span>
            </button>
          </form>
        </div>

        {/* Scrollable Tree Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-3">
          {filteredBranches.length === 0 ? (
            <div className="text-center py-14 bg-white rounded-2xl border border-dashed border-stone-200">
              <Package className="w-8 h-8 text-stone-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-stone-700">No matching branches found</p>
              <p className="text-xs text-stone-400 mt-0.5">
                Try a different search term or add a new category above.
              </p>
            </div>
          ) : (
            filteredBranches.map(({ category: cat, totalCount, subBranches, directProducts }) => {
              const isCatExpanded = Boolean(normalizedQuery) || Boolean(expandedCats[cat.id]);
              const isEditingCat = editingCatId === cat.id;
              const isCatDropHovered =
                dropTarget?.type === 'category' && dropTarget.categoryId === cat.id;

              return (
                <div
                  key={cat.id}
                  className="bg-white rounded-2xl border border-stone-200 shadow-2xs overflow-hidden"
                >
                  {/* Level 1: Category Header (Draggable for ranking + Drop Target) */}
                  <div
                    draggable={!isEditingCat && !normalizedQuery}
                    onDragStart={(e) => {
                      if (isEditingCat || normalizedQuery) return;
                      e.stopPropagation();
                      e.dataTransfer.setData('application/x-pnr-category', cat.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setDragItem({ kind: 'category', categoryId: cat.id });
                    }}
                    onDragEnd={() => {
                      setDragItem(null);
                      setDropTarget(null);
                    }}
                    onDragOver={(e) => {
                      if (dragItem?.kind === 'subcategory') return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (
                        dropTarget?.type !== 'category' ||
                        dropTarget.categoryId !== cat.id
                      ) {
                        setDropTarget({ type: 'category', categoryId: cat.id });
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDropTarget(null);
                      }
                    }}
                    onDrop={(e) => handleProductDrop(e, cat)}
                    onClick={() => {
                      if (!isEditingCat) toggleCategory(cat.id);
                    }}
                    className={`flex items-center justify-between px-4 py-3 transition cursor-pointer gap-3 ${
                      isCatDropHovered
                        ? 'bg-amber-50 ring-2 ring-inset ring-amber-500'
                        : isCatExpanded
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-50 hover:bg-stone-100 text-stone-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      {!normalizedQuery && (
                        <span
                          className="shrink-0 cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100"
                          title="Drag to reorder category ranking"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                      )}
                      <span className="shrink-0">
                        {isCatExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIconPickerCatId((prev) => (prev === cat.id ? null : cat.id));
                        }}
                        className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 ${
                          isCatDropHovered
                            ? 'bg-amber-100 border-amber-300 text-amber-700'
                            : isCatExpanded
                              ? 'bg-stone-800 border-stone-700 hover:border-amber-400 text-amber-400'
                              : 'bg-white border-stone-200 hover:border-stone-400'
                        }`}
                        title="Change category icon"
                      >
                        <CategoryIcon
                          icon={cat.icon}
                          categoryId={cat.id}
                          categoryName={cat.name}
                          className="w-4 h-4"
                          inheritColor={isCatExpanded && !isCatDropHovered}
                        />
                      </button>

                      {isEditingCat ? (
                        <div
                          className="flex items-center gap-1.5 flex-1 max-w-sm"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingCatName}
                            onChange={(e) => setEditingCatName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                onUpdateCategory(cat.id, editingCatName.trim());
                                setEditingCatId(null);
                              } else if (e.key === 'Escape') {
                                setEditingCatId(null);
                              }
                            }}
                            data-testid={`edit-category-input-${cat.id}`}
                            className="flex-1 min-w-0 px-2.5 py-1 bg-white text-stone-900 border border-stone-300 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateCategory(cat.id, editingCatName.trim());
                              setEditingCatId(null);
                            }}
                            data-testid={`save-category-btn-${cat.id}`}
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
                            title="Save category name"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCatId(null)}
                            className="p-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 transition cursor-pointer"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                          <span
                            className={`text-sm font-bold truncate ${
                              isCatDropHovered ? 'text-stone-900' : ''
                            }`}
                          >
                            {cat.name}
                          </span>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                              isCatDropHovered
                                ? 'bg-amber-200 text-amber-900'
                                : isCatExpanded
                                  ? 'bg-stone-800 text-stone-300'
                                  : 'bg-stone-200/80 text-stone-600'
                            }`}
                          >
                            {cat.subCategories?.length || 0} sub-categories &bull; {totalCount}{' '}
                            products
                          </span>
                          {isCatDropHovered && (
                            <span className="text-[11px] font-semibold text-amber-700">
                              Drop here to assign directly to {cat.name}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {!isEditingCat && (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setEditingCatName(cat.name);
                          }}
                          data-testid={`edit-category-btn-${cat.id}`}
                          className={`p-1.5 rounded-lg transition cursor-pointer ${
                            isCatExpanded && !isCatDropHovered
                              ? 'hover:bg-stone-700 text-stone-300 hover:text-white'
                              : 'hover:bg-stone-200 text-stone-500 hover:text-stone-900'
                          }`}
                          title={`Rename "${cat.name}"`}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(cat.id)}
                          className={`p-1.5 rounded-lg transition cursor-pointer ${
                            isCatExpanded && !isCatDropHovered
                              ? 'hover:bg-rose-900/70 text-stone-400 hover:text-rose-300'
                              : 'hover:bg-rose-50 text-stone-400 hover:text-rose-600'
                          }`}
                          title={`Delete "${cat.name}"`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Inline Category Icon Picker */}
                  {iconPickerCatId === cat.id && (
                    <div
                      className="px-4 py-3 bg-amber-50/70 border-b border-amber-200 space-y-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-stone-800">
                          Choose Icon for &ldquo;{cat.name}&rdquo;
                        </span>
                        <button
                          type="button"
                          onClick={() => setIconPickerCatId(null)}
                          className="text-stone-400 hover:text-stone-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                        {CATEGORY_ICON_OPTIONS.map((opt) => {
                          const IconComp = opt.Icon;
                          const isCurrent =
                            !isCustomIconUrl(cat.icon) &&
                            resolveCategoryIconKey(cat.icon, cat.id, cat.name) === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={async () => {
                                await onUpdateCategoryIcon(cat.id, opt.key);
                                setIconPickerCatId(null);
                              }}
                              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                                isCurrent
                                  ? 'bg-stone-900 text-white border-stone-900'
                                  : 'bg-white hover:bg-stone-100 text-stone-700 border-stone-200'
                              }`}
                            >
                              <IconComp
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isCurrent ? 'text-amber-400' : opt.colorClass
                                }`}
                              />
                              <span className="truncate">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Upload Custom SVG / PNG / WebP Icon or Paste URL */}
                      <div className="pt-2 border-t border-amber-200/70 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <label className="px-3 py-1.5 bg-white border border-stone-300 hover:border-stone-900 rounded-lg text-[11px] font-semibold text-stone-800 flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0">
                          <UploadCloud className="w-3.5 h-3.5 text-amber-700" />
                          <span>{isUploadingIcon ? 'Uploading...' : 'Upload SVG / PNG'}</span>
                          <input
                            type="file"
                            accept="image/svg+xml,image/png,image/jpeg,image/webp,image/x-icon,.svg,.png,.webp,.ico"
                            disabled={isUploadingIcon}
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setIsUploadingIcon(true);
                              try {
                                const fd = new FormData();
                                fd.append('file', file);
                                fd.append('category', 'bakery');
                                const res = await fetch('/api/media', { method: 'POST', body: fd });
                                const data = await res.json();
                                if (data.success && data.media?.url) {
                                  await onUpdateCategoryIcon(cat.id, data.media.url);
                                  setIconPickerCatId(null);
                                }
                              } catch (err) {
                                console.error('Icon upload failed:', err);
                              } finally {
                                setIsUploadingIcon(false);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            placeholder="Or paste icon URL (/api/media/... or https://...)"
                            value={customIconUrl}
                            onChange={(e) => setCustomIconUrl(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-[11px] font-mono text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                          />
                          <button
                            type="button"
                            disabled={!customIconUrl.trim()}
                            onClick={async () => {
                              const url = customIconUrl.trim();
                              if (!url) return;
                              await onUpdateCategoryIcon(cat.id, url);
                              setCustomIconUrl('');
                              setIconPickerCatId(null);
                            }}
                            className="px-2.5 py-1.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-white rounded-lg text-[11px] font-semibold transition cursor-pointer shrink-0"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Expanded Category Children */}
                  {isCatExpanded && (
                    <div className="p-4 pl-5 sm:pl-7 space-y-3 bg-[#FCFBF9]">
                      <div className="border-l-2 border-stone-200 pl-4 space-y-3">
                        {/* Direct / Unassigned Products under this Category */}
                        {directProducts.length > 0 && (
                          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                                Direct in {cat.name} ({directProducts.length})
                              </span>
                              <span className="text-[10px] text-stone-400">
                                Drag onto any sub-category below
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {directProducts.map((prod) => renderProductPill(prod, true))}
                            </div>
                          </div>
                        )}

                        {/* Level 2: Sub-Category Branches */}
                        {subBranches.length === 0 && directProducts.length === 0 && (
                          <div className="text-xs text-stone-400 py-2 italic">
                            No sub-categories or products yet. Add a sub-category below or drop a product onto {cat.name}.
                          </div>
                        )}

                        {subBranches.map(({ sub, products: subProducts }) => {
                          const isSubExpanded =
                            Boolean(normalizedQuery) || !collapsedSubs[sub.id];
                          const isEditingSub = editingSubId === sub.id;
                          const isSubDropHovered =
                            dropTarget?.type === 'subcategory' &&
                            dropTarget.subCategoryId === sub.id;

                          return (
                            <div
                              key={sub.id}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                e.dataTransfer.dropEffect = 'move';
                                if (
                                  dropTarget?.type !== 'subcategory' ||
                                  dropTarget.subCategoryId !== sub.id
                                ) {
                                  setDropTarget({
                                    type: 'subcategory',
                                    categoryId: cat.id,
                                    subCategoryId: sub.id,
                                  });
                                }
                              }}
                              onDragLeave={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                  setDropTarget(null);
                                }
                              }}
                              onDrop={(e) => handleProductDrop(e, cat, sub)}
                              className={`rounded-xl border transition ${
                                isSubDropHovered
                                  ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-400/50'
                                  : 'border-stone-200 bg-white'
                              }`}
                            >
                              {/* Sub-Category Header (Draggable for ranking) */}
                              <div
                                draggable={!isEditingSub && !normalizedQuery}
                                onDragStart={(e) => {
                                  if (isEditingSub || normalizedQuery) return;
                                  e.stopPropagation();
                                  e.dataTransfer.setData('application/x-pnr-subcategory', sub.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                  setDragItem({
                                    kind: 'subcategory',
                                    categoryId: cat.id,
                                    subCategoryId: sub.id,
                                  });
                                }}
                                onDragEnd={() => {
                                  setDragItem(null);
                                  setDropTarget(null);
                                }}
                                onClick={() => {
                                  if (!isEditingSub) toggleSubCategory(sub.id);
                                }}
                                className="flex items-center justify-between px-3 py-2.5 cursor-pointer gap-2"
                              >
                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                  {!normalizedQuery && (
                                    <span
                                      className="text-stone-300 hover:text-stone-600 shrink-0 cursor-grab active:cursor-grabbing"
                                      title="Drag to reorder sub-category ranking"
                                    >
                                      <GripVertical className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                  <span className="text-stone-400 shrink-0">
                                    {isSubExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                  </span>

                                  {isEditingSub ? (
                                    <div
                                      className="flex items-center gap-1.5 flex-1 max-w-xs"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingSubName}
                                        onChange={(e) => setEditingSubName(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            onUpdateSubCategory(
                                              cat.id,
                                              sub.id,
                                              editingSubName.trim()
                                            );
                                            setEditingSubId(null);
                                          } else if (e.key === 'Escape') {
                                            setEditingSubId(null);
                                          }
                                        }}
                                        data-testid={`edit-subcategory-input-${sub.id}`}
                                        className="flex-1 min-w-0 px-2.5 py-1 bg-white text-stone-900 border border-stone-300 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onUpdateSubCategory(
                                            cat.id,
                                            sub.id,
                                            editingSubName.trim()
                                          );
                                          setEditingSubId(null);
                                        }}
                                        data-testid={`save-subcategory-btn-${sub.id}`}
                                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition cursor-pointer"
                                        title="Save sub-category name"
                                      >
                                        <Check className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingSubId(null)}
                                        className="p-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 transition cursor-pointer"
                                        title="Cancel"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                      <span className="text-xs font-bold text-stone-800 truncate">
                                        {sub.name}
                                      </span>
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-500 font-medium">
                                        {subProducts.length} products
                                      </span>
                                      {isSubDropHovered && (
                                        <span className="text-[10px] font-semibold text-amber-700">
                                          Drop to move here
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {!isEditingSub && (
                                  <div
                                    className="flex items-center gap-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSubId(sub.id);
                                        setEditingSubName(sub.name);
                                      }}
                                      data-testid={`edit-subcategory-btn-${sub.id}`}
                                      className="p-1 rounded-lg hover:bg-stone-100 text-stone-400 hover:text-stone-800 transition cursor-pointer"
                                      title={`Rename "${sub.name}"`}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteSubCategory(cat.id, sub.id)}
                                      className="p-1 rounded-lg hover:bg-rose-50 text-stone-400 hover:text-rose-600 transition cursor-pointer"
                                      title={`Delete "${sub.name}"`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Level 3: Products under Sub-Category */}
                              {isSubExpanded && (
                                <div className="px-3 pb-3 pt-1 border-t border-stone-100">
                                  {subProducts.length === 0 ? (
                                    <div className="py-3 text-center rounded-lg border border-dashed border-stone-200 bg-stone-50/60 text-[11px] text-stone-400">
                                      Drag &amp; drop products here
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1.5">
                                      {subProducts.map((prod) => renderProductPill(prod))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {/* Inline + Add Sub-Category Form */}
                        <form
                          onSubmit={(e) => handleAddSubCategory(e, cat.id)}
                          className="flex items-center gap-2 pt-1"
                        >
                          <input
                            type="text"
                            placeholder={`+ Add sub-category to ${cat.name}...`}
                            value={newSubCategoryNames[cat.id] || ''}
                            onChange={(e) =>
                              setNewSubCategoryNames((prev) => ({
                                ...prev,
                                [cat.id]: e.target.value,
                              }))
                            }
                            className="flex-1 max-w-sm px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900"
                          />
                          <button
                            type="submit"
                            disabled={!(newSubCategoryNames[cat.id] || '').trim()}
                            className="px-3 py-1.5 bg-stone-800 hover:bg-stone-900 disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Sub-Category</span>
                          </button>
                        </form>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Orphan products whose category doesn't match any existing category */}
          {treeData.orphanProducts.length > 0 && !normalizedQuery && (
            <div className="bg-white rounded-2xl border border-dashed border-amber-300 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-800">
                  Uncategorized Products ({treeData.orphanProducts.length})
                </span>
                <span className="text-[11px] text-amber-600">
                  Drag these into any category or sub-category above
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {treeData.orphanProducts.map((prod) => renderProductPill(prod, true))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-7 py-3.5 border-t border-stone-200 bg-white flex items-center justify-between shrink-0">
          <span className="text-[11px] text-stone-500">
            Changes save immediately and cascade to the master catalog and outlet menus.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#1C1917] hover:bg-stone-800 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
