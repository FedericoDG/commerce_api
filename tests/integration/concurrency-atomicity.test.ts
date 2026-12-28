import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Customer, Product, User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface OrderBody {
  success: boolean;
  data: { id: string; status: string };
}

const FIRST_PRODUCT_ID = '00000000-0000-4000-8000-000000000001';
const FORCED_FAIL_PRODUCT_ID = '00000000-0000-4000-8000-000000000002';

describe('concurrency and transaction atomicity', () => {
  const app = createApp();
  let adminToken: string;
  let staffToken: string;
  let customer: Customer;
  let firstProduct: Product;
  let limitedProduct: Product;
  let forcedFailProduct: Product;

  beforeEach(async () => {
    await resetDatabase();
    const admin: User = await createTestUser({
      role: 'ADMIN',
      email: 'admin-concurrency@example.com',
    });
    const staff: User = await createTestUser({
      role: 'STAFF',
      email: 'staff-concurrency@example.com',
    });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);

    const category: Category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    customer = await getPrisma().customer.create({
      data: { name: 'Concurrency Customer', email: 'concurrency@example.com' },
    });
    firstProduct = await getPrisma().product.create({
      data: {
        id: FIRST_PRODUCT_ID,
        categoryId: category.id,
        sku: 'CONCURRENT-A',
        name: 'Concurrent Product A',
        price: '10.00',
        stock: 10,
      },
    });
    forcedFailProduct = await getPrisma().product.create({
      data: {
        id: FORCED_FAIL_PRODUCT_ID,
        categoryId: category.id,
        sku: 'FORCED-FAIL',
        name: 'Forced Fail Product',
        price: '20.00',
        stock: 5,
      },
    });
    limitedProduct = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'CONCURRENT-LIMITED',
        name: 'Limited Concurrent Product',
        price: '5.00',
        stock: 5,
      },
    });
  });

  afterEach(async () => {
    await removeMovementFailureTrigger();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function installMovementFailureTrigger(): Promise<void> {
    await getPrisma().$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION fail_movement_for_sku() RETURNS trigger AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "Product" WHERE id = NEW."productId" AND sku = 'FORCED-FAIL') THEN
          RAISE EXCEPTION 'forced transaction failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await getPrisma().$executeRawUnsafe(
      'CREATE TRIGGER fail_movement_for_sku_trigger BEFORE INSERT ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION fail_movement_for_sku()',
    );
  }

  async function removeMovementFailureTrigger(): Promise<void> {
    await getPrisma().$executeRawUnsafe(
      'DROP TRIGGER IF EXISTS fail_movement_for_sku_trigger ON "InventoryMovement"',
    );
    await getPrisma().$executeRawUnsafe('DROP FUNCTION IF EXISTS fail_movement_for_sku()');
  }

  async function createOrder(
    items: Array<{ productId: string; quantity: number }>,
  ): Promise<string> {
    const response = await request(app)
      .post('/api/v1/orders')
      .set(authHeader(staffToken))
      .send({ customerId: customer.id, items });
    expect(response.status).toBe(201);
    return (response.body as OrderBody).data.id;
  }

  function confirmOrder(orderId: string) {
    return request(app).post(`/api/v1/orders/${orderId}/confirm`).set(authHeader(adminToken));
  }

  function cancelOrder(orderId: string) {
    return request(app).post(`/api/v1/orders/${orderId}/cancel`).set(authHeader(adminToken));
  }

  it('deducts stock exactly once when the same order is confirmed concurrently', async () => {
    const orderId = await createOrder([{ productId: firstProduct.id, quantity: 2 }]);

    const responses = await Promise.all([confirmOrder(orderId), confirmOrder(orderId)]);

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 422]);
    const failure = responses.find((response) => response.status === 422);
    expect((failure?.body as ErrorBody | undefined)?.error.code).toBe('INVALID_ORDER_TRANSITION');

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: firstProduct.id } }),
    ).resolves.toMatchObject({ stock: 8 });
    const movements = await getPrisma().inventoryMovement.findMany({ where: { orderId } });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ type: 'ORDER_OUT', quantity: 2 });
  });

  it('never overdraws stock under several concurrent EXIT movements', async () => {
    const requests = Array.from({ length: 6 }, (_, index) =>
      request(app)
        .post('/api/v1/inventory/movements')
        .set(authHeader(index % 2 === 0 ? staffToken : adminToken))
        .send({
          productId: limitedProduct.id,
          type: 'EXIT',
          quantity: 2,
          reason: `Concurrent exit ${index}`,
        }),
    );

    const responses = await Promise.all(requests);

    const successCount = responses.filter((response) => response.status === 201).length;
    const failedResponses = responses.filter((response) => response.status !== 201);
    expect(successCount).toBe(2);
    expect(failedResponses).toHaveLength(4);
    for (const response of failedResponses) {
      expect(response.status).toBe(422);
      expect((response.body as ErrorBody).error.code).toBe('INSUFFICIENT_STOCK');
    }

    const stored = await getPrisma().product.findUniqueOrThrow({
      where: { id: limitedProduct.id },
    });
    expect(stored.stock).toBe(1);
    expect(stored.stock).toBeGreaterThanOrEqual(0);

    const movements = await getPrisma().inventoryMovement.findMany({
      where: { productId: limitedProduct.id },
    });
    expect(movements).toHaveLength(2);
    expect(
      movements.every((movement) => movement.type === 'EXIT' && movement.stockAfter >= 0),
    ).toBe(true);
  });

  it('AC-023: rolls back stock and movements when a failure occurs mid-confirmation', async () => {
    const orderId = await createOrder([
      { productId: firstProduct.id, quantity: 1 },
      { productId: forcedFailProduct.id, quantity: 1 },
    ]);
    await installMovementFailureTrigger();

    const response = await confirmOrder(orderId);

    expect(response.status).toBe(500);
    expect((response.body as ErrorBody).error.code).toBe('INTERNAL_ERROR');

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: firstProduct.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: forcedFailProduct.id } }),
    ).resolves.toMatchObject({ stock: 5 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('AC-023: rolls back stock when a manual movement fails to persist its audit row', async () => {
    await installMovementFailureTrigger();

    const response = await request(app)
      .post('/api/v1/inventory/movements')
      .set(authHeader(staffToken))
      .send({
        productId: forcedFailProduct.id,
        type: 'ENTRY',
        quantity: 5,
        reason: 'Will fail audit insert',
      });

    expect(response.status).toBe(500);
    expect((response.body as ErrorBody).error.code).toBe('INTERNAL_ERROR');
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: forcedFailProduct.id } }),
    ).resolves.toMatchObject({ stock: 5 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);
  });

  it('AC-023: rolls back returned stock when cancellation fails mid-transaction', async () => {
    const orderId = await createOrder([
      { productId: firstProduct.id, quantity: 1 },
      { productId: forcedFailProduct.id, quantity: 1 },
    ]);
    const confirmed = await confirmOrder(orderId);
    expect(confirmed.status).toBe(200);

    await installMovementFailureTrigger();
    const cancellation = await cancelOrder(orderId);

    expect(cancellation.status).toBe(500);
    expect((cancellation.body as ErrorBody).error.code).toBe('INTERNAL_ERROR');
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: firstProduct.id } }),
    ).resolves.toMatchObject({ stock: 9 });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: forcedFailProduct.id } }),
    ).resolves.toMatchObject({ stock: 4 });
    await expect(
      getPrisma().order.findUniqueOrThrow({ where: { id: orderId } }),
    ).resolves.toMatchObject({ status: 'CONFIRMED' });

    const movements = await getPrisma().inventoryMovement.findMany({ where: { orderId } });
    expect(movements).toHaveLength(2);
    expect(movements.every((movement) => movement.type === 'ORDER_OUT')).toBe(true);
  });
});
