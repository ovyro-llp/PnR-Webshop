import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { requireAdminSession } from '@/lib/auth/server-session';

export async function GET() {
  try {
    const categories = await orderStore.getCategoriesAsync();
    return NextResponse.json({ success: true, categories });
  } catch (err: any) {
    console.error('Error in GET /api/categories:', err.message);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const body = await request.json();
    const { action } = body;

    // Ensure categories are hydrated from PostgreSQL before any mutation
    await orderStore.getCategoriesAsync();

    switch (action) {
      case 'CREATE_CATEGORY': {
        const { name, description, icon } = body;
        if (!name || !name.trim()) {
          return NextResponse.json(
            { success: false, error: 'Category name is required' },
            { status: 400 }
          );
        }
        const category = orderStore.createCategory({ name, description, icon });
        return NextResponse.json({
          success: true,
          message: `Category "${category.name}" created successfully`,
          category,
          categories: orderStore.getCategories(),
        });
      }

      case 'UPDATE_CATEGORY': {
        const { categoryId, name, description, icon } = body;
        if (!categoryId || (!name?.trim() && icon === undefined && description === undefined)) {
          return NextResponse.json(
            { success: false, error: 'Category ID and at least one update field are required' },
            { status: 400 }
          );
        }
        const category = await orderStore.updateCategoryAsync(categoryId, { name, description, icon });
        if (!category) {
          return NextResponse.json(
            { success: false, error: 'Category not found' },
            { status: 404 }
          );
        }
        return NextResponse.json({
          success: true,
          message: `Category updated to "${category.name}"`,
          category,
          categories: orderStore.getCategories(),
        });
      }

      case 'DELETE_CATEGORY': {
        const { categoryId } = body;
        if (!categoryId) {
          return NextResponse.json(
            { success: false, error: 'Category ID is required' },
            { status: 400 }
          );
        }
        const success = orderStore.deleteCategory(categoryId);
        return NextResponse.json({
          success,
          message: success ? 'Category deleted successfully' : 'Category not found',
          categories: orderStore.getCategories(),
        });
      }

      case 'CREATE_SUB_CATEGORY': {
        const { categoryId, name, description } = body;
        if (!categoryId || !name || !name.trim()) {
          return NextResponse.json(
            { success: false, error: 'Category ID and Sub-Category name are required' },
            { status: 400 }
          );
        }
        const subCategory = orderStore.createSubCategory(categoryId, { name, description });
        if (!subCategory) {
          return NextResponse.json(
            { success: false, error: 'Parent category not found' },
            { status: 404 }
          );
        }
        return NextResponse.json({
          success: true,
          message: `Sub-Category "${subCategory.name}" created successfully`,
          subCategory,
          categories: orderStore.getCategories(),
        });
      }

      case 'UPDATE_SUB_CATEGORY': {
        const { categoryId, subCategoryId, name, description } = body;
        if (!categoryId || !subCategoryId || !name || !name.trim()) {
          return NextResponse.json(
            { success: false, error: 'Category ID, Sub-Category ID, and name are required' },
            { status: 400 }
          );
        }
        const subCategory = await orderStore.updateSubCategoryAsync(categoryId, subCategoryId, {
          name,
          description,
        });
        if (!subCategory) {
          return NextResponse.json(
            { success: false, error: 'Category or Sub-Category not found' },
            { status: 404 }
          );
        }
        return NextResponse.json({
          success: true,
          message: `Sub-Category updated to "${subCategory.name}"`,
          subCategory,
          categories: orderStore.getCategories(),
        });
      }

      case 'DELETE_SUB_CATEGORY': {
        const { categoryId, subCategoryId } = body;
        if (!categoryId || !subCategoryId) {
          return NextResponse.json(
            { success: false, error: 'Category ID and Sub-Category ID are required' },
            { status: 400 }
          );
        }
        const success = orderStore.deleteSubCategory(categoryId, subCategoryId);
        return NextResponse.json({
          success,
          message: success ? 'Sub-Category deleted successfully' : 'Sub-Category not found',
          categories: orderStore.getCategories(),
        });
      }

      case 'REORDER_CATEGORIES': {
        const { orderedCategoryIds } = body;
        if (!Array.isArray(orderedCategoryIds)) {
          return NextResponse.json(
            { success: false, error: 'orderedCategoryIds array is required' },
            { status: 400 }
          );
        }
        const categories = await orderStore.reorderCategories(orderedCategoryIds);
        return NextResponse.json({
          success: true,
          message: 'Category ranking updated',
          categories,
        });
      }

      case 'REORDER_SUB_CATEGORIES': {
        const { categoryId, orderedSubCategoryIds } = body;
        if (!categoryId || !Array.isArray(orderedSubCategoryIds)) {
          return NextResponse.json(
            { success: false, error: 'categoryId and orderedSubCategoryIds array are required' },
            { status: 400 }
          );
        }
        const category = await orderStore.reorderSubCategories(categoryId, orderedSubCategoryIds);
        if (!category) {
          return NextResponse.json(
            { success: false, error: 'Category not found' },
            { status: 404 }
          );
        }
        return NextResponse.json({
          success: true,
          message: `Sub-category ranking updated for "${category.name}"`,
          category,
          categories: orderStore.getCategories(),
        });
      }

      default:
        return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
    }
  } catch (err: any) {
    console.error('Error in POST /api/categories:', err.message);
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
