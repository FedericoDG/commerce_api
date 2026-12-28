import { Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';
import { getEnv } from '../../config/env.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors/index.js';
import {
  buildPaginationMeta,
  getPaginationWindow,
  type PaginationMeta,
} from '../../shared/pagination/index.js';
import type { CreateOrderInput, OrderListQuery } from './orders.schemas.js';
import { countOrders, findOrderById, findOrders } from './orders.repository.js';
import { toPublicOrder, type PublicOrder } from './orders.types.js';

export interface PaginatedOrders {
  data: PublicOrder[];
  meta: PaginationMeta;
}

export async function createManagedOrder(
  input: CreateOrderInput,
  userId: string,
): Promise<PublicOrder> {
  const env = getEnv();

  const order = await getPrisma().$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });

    if (customer === null) {
      throw new ValidationError({
        issues: [
          {
            source: 'body',
            path: 'customerId',
            message: 'Customer does not exist',
            code: 'custom',
          },
        ],
      });
    }

    const productIds = input.items.map((item) => item.productId);
    const products = await tx.product.findMany({ where: { id: { in: productIds } } });
    const productById = new Map(products.map((product) => [product.id, product]));

    let total = new Prisma.Decimal(0);

    const itemsToCreate = input.items.map((item, index) => {
      const product = productById.get(item.productId);

      if (product === undefined) {
        throw new ValidationError({
          issues: [
            {
              source: 'body',
              path: `items.${index}.productId`,
              message: 'Product does not exist',
              code: 'custom',
            },
          ],
        });
      }

      if (!product.isActive) {
        throw new BusinessRuleError(
          'Product is not active',
          { productId: product.id },
          'PRODUCT_INACTIVE',
        );
      }

      const subtotal = product.price.mul(item.quantity);
      total = total.add(subtotal);

      return {
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: product.price,
        subtotal,
      };
    });

    return tx.order.create({
      data: {
        customerId: customer.id,
        userId,
        status: 'PENDING',
        total,
        currency: env.APP_CURRENCY,
        items: { create: itemsToCreate },
      },
      include: { items: true },
    });
  });

  return toPublicOrder(order);
}

export async function listManagedOrders(query: OrderListQuery): Promise<PaginatedOrders> {
  const { skip, take } = getPaginationWindow(query);
  const createdAt: Prisma.DateTimeFilter = {
    ...(query.from === undefined ? {} : { gte: new Date(query.from) }),
    ...(query.to === undefined ? {} : { lte: new Date(query.to) }),
  };
  const where: Prisma.OrderWhereInput = {
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.customerId === undefined ? {} : { customerId: query.customerId }),
    ...(Object.keys(createdAt).length === 0 ? {} : { createdAt }),
  };
  const orderBy: Prisma.OrderOrderByWithRelationInput[] = [
    { createdAt: query.sortOrder },
    { id: 'asc' },
  ];

  const [orders, total] = await Promise.all([
    findOrders({ where, skip, take, orderBy }),
    countOrders(where),
  ]);

  return {
    data: orders.map(toPublicOrder),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getManagedOrder(id: string): Promise<PublicOrder> {
  const order = await findOrderById(id);

  if (order === null) {
    throw new NotFoundError('Order not found', { orderId: id });
  }

  return toPublicOrder(order);
}

export async function confirmManagedOrder(orderId: string, userId: string): Promise<PublicOrder> {
  const confirmedOrder = await getPrisma().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = CAST(${orderId} AS uuid) FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (order === null) {
      throw new NotFoundError('Order not found', { orderId });
    }

    if (order.status !== 'PENDING') {
      throw new BusinessRuleError(
        'Order cannot be confirmed from its current status',
        { orderId, status: order.status },
        'INVALID_ORDER_TRANSITION',
      );
    }

    const sortedItems = [...order.items].sort((first, second) =>
      first.productId.localeCompare(second.productId),
    );

    for (const item of sortedItems) {
      const stockUpdate = await tx.product.updateMany({
        where: {
          id: item.productId,
          stock: { gte: item.quantity },
          isActive: true,
        },
        data: { stock: { decrement: item.quantity } },
      });

      if (stockUpdate.count === 0) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });

        if (product === null || !product.isActive) {
          throw new BusinessRuleError(
            'Product is not active',
            { productId: item.productId },
            'PRODUCT_INACTIVE',
          );
        }

        throw new BusinessRuleError(
          'Insufficient stock for product',
          { productId: item.productId, available: product.stock, requested: item.quantity },
          'INSUFFICIENT_STOCK',
        );
      }

      const productAfter = await tx.product.findUniqueOrThrow({
        where: { id: item.productId },
      });
      const stockAfter = productAfter.stock;
      const stockBefore = stockAfter + item.quantity;

      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          userId,
          orderId: order.id,
          type: 'ORDER_OUT',
          quantity: item.quantity,
          stockBefore,
          stockAfter,
        },
      });
    }

    return tx.order.update({
      where: { id: order.id },
      data: { status: 'CONFIRMED' },
      include: { items: true },
    });
  });

  return toPublicOrder(confirmedOrder);
}

export async function completeManagedOrder(orderId: string): Promise<PublicOrder> {
  const completedOrder = await getPrisma().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = CAST(${orderId} AS uuid) FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (order === null) {
      throw new NotFoundError('Order not found', { orderId });
    }

    if (order.status !== 'CONFIRMED') {
      throw new BusinessRuleError(
        'Order cannot be completed from its current status',
        { orderId, status: order.status },
        'INVALID_ORDER_TRANSITION',
      );
    }

    return tx.order.update({
      where: { id: order.id },
      data: { status: 'COMPLETED' },
      include: { items: true },
    });
  });

  return toPublicOrder(completedOrder);
}

export async function cancelManagedOrder(orderId: string, userId: string): Promise<PublicOrder> {
  const cancelledOrder = await getPrisma().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = CAST(${orderId} AS uuid) FOR UPDATE`;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (order === null) {
      throw new NotFoundError('Order not found', { orderId });
    }

    if (order.status === 'CONFIRMED') {
      const sortedItems = [...order.items].sort((first, second) =>
        first.productId.localeCompare(second.productId),
      );

      for (const item of sortedItems) {
        const productAfter = await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
        const stockAfter = productAfter.stock;
        const stockBefore = stockAfter - item.quantity;

        await tx.inventoryMovement.create({
          data: {
            productId: item.productId,
            userId,
            orderId: order.id,
            type: 'ORDER_RETURN',
            quantity: item.quantity,
            stockBefore,
            stockAfter,
          },
        });
      }
    } else if (order.status !== 'PENDING') {
      throw new BusinessRuleError(
        'Order cannot be cancelled from its current status',
        { orderId, status: order.status },
        'INVALID_ORDER_TRANSITION',
      );
    }

    return tx.order.update({
      where: { id: order.id },
      data: { status: 'CANCELLED' },
      include: { items: true },
    });
  });

  return toPublicOrder(cancelledOrder);
}
