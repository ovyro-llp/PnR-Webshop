import { NextRequest, NextResponse } from 'next/server';
import { orderStore } from '@/lib/store/order-store';
import { fetchMangwaleOrderStatus, getMangwaleTrackingUrl } from '@/lib/logistics/mangwale';
import { Order } from '@/types';
import { requireAdminPermission } from '@/lib/auth/server-session';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    let order = (await orderStore.getOrderByIdAsync(id)) || orderStore.getOrderById(id);

    if (!order) {
      return NextResponse.json(
        { success: false, message: 'Order not found' },
        { status: 404 }
      );
    }

    // If order has an active Mangwale delivery task and is not finished, sync live status from Mangwale
    if (
      order.mangwale?.taskId &&
      order.orderStatus !== 'DELIVERED' &&
      order.orderStatus !== 'CANCELLED'
    ) {
      try {
        const outlet = orderStore.getOutletBySlug(order.outletSlug);
        const liveStatus = await fetchMangwaleOrderStatus(order.mangwale.taskId, outlet);
        if (liveStatus.success) {
          const updated = orderStore.updateMangwaleStatus(order.mangwale.taskId, {
            status: liveStatus.status,
            riderName: liveStatus.rider?.name,
            riderPhone: liveStatus.rider?.phone,
            riderVehicleNo: liveStatus.rider?.vehicleNo,
            trackingUrl:
              liveStatus.trackingUrl ||
              order.mangwale.trackingUrl ||
              (order.mangwale.taskId && order.customer?.phone
                ? getMangwaleTrackingUrl(order.mangwale.taskId, order.customer.phone)
                : undefined),
            estimatedDeliveryMinutes:
              liveStatus.estimatedDeliveryMinutes || order.mangwale.estimatedDeliveryMinutes,
            orderStatus:
              liveStatus.status === 'DELIVERED'
                ? 'DELIVERED'
                : liveStatus.status === 'IN_TRANSIT'
                ? 'OUT_FOR_DELIVERY'
                : liveStatus.status === 'PICKED_UP'
                ? 'DISPATCHED'
                : order.orderStatus,
          });
          if (updated) {
            order = updated;
          }
        }
      } catch (err) {
        // Continue with current order state if real-time Mangwale polling fails
      }
    }

    // Ensure trackingUrl is always derived if taskId and phone exist
    if (order.mangwale?.taskId && !order.mangwale.trackingUrl && order.customer?.phone) {
      order.mangwale.trackingUrl = getMangwaleTrackingUrl(order.mangwale.taskId, order.customer.phone);
    }

    return NextResponse.json({ success: true, order });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Failed to fetch order';
    return NextResponse.json({ success: false, message: errorMsg }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminPermission(req, ['orders:manage_status', 'orders:dispatch']);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    const { id } = await params;
    const body = await req.json();
    const { orderStatus, riderName, riderPhone, riderVehicleNo, estimatedMinutes, notes, isRead, readBy } = body;

    const existingOrder = (await orderStore.getOrderByIdAsync(id)) || orderStore.getOrderById(id);
    if (!existingOrder) {
      return NextResponse.json(
        { success: false, message: 'Order not found' },
        { status: 404 }
      );
    }

    let updated = existingOrder;
    if (isRead) {
      const res = await orderStore.markOrderAsRead(id, readBy);
      if (res) updated = res;
    }

    if (orderStatus) {
      const res = orderStore.updateOrderStatus(id, orderStatus);
      if (res) updated = res;
      if (orderStatus === 'DELIVERED' && updated.mangwale?.taskId && updated.mangwale.status !== 'DELIVERED') {
        const synced = orderStore.updateMangwaleStatus(updated.mangwale.taskId, {
          status: 'DELIVERED',
          deliveredAt: updated.mangwale.deliveredAt || new Date().toISOString(),
        });
        if (synced) updated = synced;
      }
    }

    if (riderName || riderPhone || riderVehicleNo || estimatedMinutes !== undefined || notes) {
      const taskId = updated.mangwale?.taskId || `task-${updated.id}`;
      const logisticsUpdate: Partial<Order['mangwale']> = {};
      if (riderName) logisticsUpdate.riderName = riderName;
      if (riderPhone) logisticsUpdate.riderPhone = riderPhone;
      if (riderVehicleNo) logisticsUpdate.riderVehicleNo = riderVehicleNo;
      if (estimatedMinutes !== undefined) logisticsUpdate.estimatedDeliveryMinutes = estimatedMinutes;
      if (notes) logisticsUpdate.notes = notes;

      const res = orderStore.updateMangwaleStatus(taskId, logisticsUpdate);
      if (res) updated = res;
    }

    return NextResponse.json({ success: true, order: updated });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Failed to update order';
    return NextResponse.json({ success: false, message: errorMsg }, { status: 500 });
  }
}
