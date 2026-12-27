import type { Order, OrderItem, OrderStatus } from '@prisma/client';

export interface PublicOrderItem {
  id: string;
  orderId: string;
  productId: string;
  productSku: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  subtotal: string;
}

export interface PublicOrder {
  id: string;
  customerId: string;
  userId: string;
  status: OrderStatus;
  total: string;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  items: PublicOrderItem[];
}

export function toPublicOrderItem(item: OrderItem): PublicOrderItem {
  return {
    id: item.id,
    orderId: item.orderId,
    productId: item.productId,
    productSku: item.productSku,
    productName: item.productName,
    quantity: item.quantity,
    unitPrice: item.unitPrice.toFixed(2),
    subtotal: item.subtotal.toFixed(2),
  };
}

export function toPublicOrder(order: Order & { items: OrderItem[] }): PublicOrder {
  return {
    id: order.id,
    customerId: order.customerId,
    userId: order.userId,
    status: order.status,
    total: order.total.toFixed(2),
    currency: order.currency,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items.map(toPublicOrderItem),
  };
}
