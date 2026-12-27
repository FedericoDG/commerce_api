import { Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';
import { getEnv } from '../../config/env.js';
import { BusinessRuleError, ValidationError } from '../../shared/errors/index.js';
import type { CreateOrderInput } from './orders.schemas.js';
import { toPublicOrder, type PublicOrder } from './orders.types.js';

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
