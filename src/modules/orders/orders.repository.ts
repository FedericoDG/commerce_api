import type { Order, OrderItem, Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';

export type OrderWithItems = Order & { items: OrderItem[] };

export function findOrderById(id: string): Promise<OrderWithItems | null> {
  return getPrisma().order.findUnique({
    where: { id },
    include: { items: true },
  });
}

export function findOrders(params: {
  where: Prisma.OrderWhereInput;
  skip: number;
  take: number;
  orderBy: Prisma.OrderOrderByWithRelationInput[];
}): Promise<OrderWithItems[]> {
  return getPrisma().order.findMany({
    where: params.where,
    include: { items: true },
    orderBy: params.orderBy,
    skip: params.skip,
    take: params.take,
  });
}

export function countOrders(where: Prisma.OrderWhereInput): Promise<number> {
  return getPrisma().order.count({ where });
}
