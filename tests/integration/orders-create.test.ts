import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category, Customer, Product, User } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { disconnectDatabase, getPrisma } from '../../src/config/database.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string; details?: unknown };
}

interface OrderItemData {
  id: string;
  orderId: string;
  productId: string;
  productSku: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  subtotal: string;
}

interface OrderData {
  id: string;
  customerId: string;
  userId: string;
  status: string;
  total: string;
  currency: string;
  items: OrderItemData[];
  createdAt: string;
  updatedAt: string;
}

interface OrderBody {
  success: boolean;
  data: OrderData;
}

describe('order creation', () => {
  const app = createApp();
  let staff: User;
  let admin: User;
  let staffToken: string;
  let adminToken: string;
  let category: Category;
  let customer: Customer;
  let keyboard: Product;
  let mouse: Product;
  let inactiveProduct: Product;

  beforeEach(async () => {
    await resetDatabase();
    admin = await createTestUser({ role: 'ADMIN', email: 'admin-orders@example.com' });
    staff = await createTestUser({ role: 'STAFF', email: 'staff-orders@example.com' });
    adminToken = getTestAccessToken(admin);
    staffToken = getTestAccessToken(staff);
    category = await getPrisma().category.create({
      data: { name: 'Electronics', normalizedName: 'electronics' },
    });
    customer = await getPrisma().customer.create({
      data: { name: 'Order Customer', email: 'customer-orders@example.com' },
    });
    keyboard = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'ORDER-KEYBOARD',
        name: 'Order Keyboard',
        price: '89.90',
        stock: 10,
      },
    });
    mouse = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'ORDER-MOUSE',
        name: 'Order Mouse',
        price: '20.50',
        stock: 5,
      },
    });
    inactiveProduct = await getPrisma().product.create({
      data: {
        categoryId: category.id,
        sku: 'ORDER-INACTIVE',
        name: 'Inactive Product',
        price: '10.00',
        stock: 3,
        isActive: false,
      },
    });
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  function createOrder(token: string, body: object) {
    return request(app).post('/api/v1/orders').set(authHeader(token)).send(body);
  }

  it('AC-016: creates a PENDING order with snapshots and backend-calculated amounts without touching stock', async () => {
    const response = await createOrder(staffToken, {
      customerId: customer.id,
      items: [
        { productId: keyboard.id, quantity: 2 },
        { productId: mouse.id, quantity: 1 },
      ],
    });
    const body = response.body as OrderBody;

    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({
      customerId: customer.id,
      userId: staff.id,
      status: 'PENDING',
      total: '200.30',
      currency: 'USD',
    });
    expect(body.data.items).toHaveLength(2);

    const keyboardItem = body.data.items.find((item) => item.productId === keyboard.id);
    expect(keyboardItem).toMatchObject({
      orderId: body.data.id,
      productSku: 'ORDER-KEYBOARD',
      productName: 'Order Keyboard',
      quantity: 2,
      unitPrice: '89.90',
      subtotal: '179.80',
    });
    const mouseItem = body.data.items.find((item) => item.productId === mouse.id);
    expect(mouseItem).toMatchObject({
      productSku: 'ORDER-MOUSE',
      productName: 'Order Mouse',
      quantity: 1,
      unitPrice: '20.50',
      subtotal: '20.50',
    });

    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: keyboard.id } }),
    ).resolves.toMatchObject({ stock: 10 });
    await expect(
      getPrisma().product.findUniqueOrThrow({ where: { id: mouse.id } }),
    ).resolves.toMatchObject({ stock: 5 });
    await expect(getPrisma().inventoryMovement.count()).resolves.toBe(0);

    await getPrisma().product.update({
      where: { id: keyboard.id },
      data: { price: '99.90', name: 'Renamed Keyboard' },
    });
    const storedOrder = await getPrisma().order.findUniqueOrThrow({
      where: { id: body.data.id },
      include: { items: true },
    });
    expect(storedOrder.total.toFixed(2)).toBe('200.30');
    const storedKeyboardItem = storedOrder.items.find((item) => item.productId === keyboard.id);
    expect(storedKeyboardItem?.productName).toBe('Order Keyboard');
    expect(storedKeyboardItem?.unitPrice.toFixed(2)).toBe('89.90');
    expect(storedKeyboardItem?.subtotal.toFixed(2)).toBe('179.80');
  });

  it('AC-014: rejects orders without items or with more than 50 items', async () => {
    const withoutItems = await createOrder(staffToken, { customerId: customer.id, items: [] });
    expect(withoutItems.status).toBe(400);
    expect((withoutItems.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const missingItems = await createOrder(staffToken, { customerId: customer.id });
    expect(missingItems.status).toBe(400);

    const tooManyItems = await createOrder(staffToken, {
      customerId: customer.id,
      items: Array.from({ length: 51 }, () => ({ productId: randomUUID(), quantity: 1 })),
    });
    expect(tooManyItems.status).toBe(400);
    await expect(getPrisma().order.count()).resolves.toBe(0);
  });

  it('AC-015: rejects client-supplied prices, subtotals or totals', async () => {
    const manipulatedPayloads = [
      {
        customerId: customer.id,
        total: '1.00',
        items: [{ productId: keyboard.id, quantity: 1 }],
      },
      {
        customerId: customer.id,
        subtotal: '1.00',
        items: [{ productId: keyboard.id, quantity: 1 }],
      },
      {
        customerId: customer.id,
        items: [{ productId: keyboard.id, quantity: 1, price: '0.01' }],
      },
      {
        customerId: customer.id,
        items: [{ productId: keyboard.id, quantity: 1, unitPrice: '0.01' }],
      },
      {
        customerId: customer.id,
        items: [{ productId: keyboard.id, quantity: 1, subtotal: '0.01' }],
      },
    ];

    for (const payload of manipulatedPayloads) {
      const response = await createOrder(staffToken, payload);
      expect(response.status).toBe(400);
      expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    }

    await expect(getPrisma().order.count()).resolves.toBe(0);
  });

  it('validates customer, duplicate products, quantities, inactive products and permissions', async () => {
    const duplicateProducts = await createOrder(staffToken, {
      customerId: customer.id,
      items: [
        { productId: keyboard.id, quantity: 1 },
        { productId: keyboard.id, quantity: 2 },
      ],
    });
    expect(duplicateProducts.status).toBe(400);
    expect((duplicateProducts.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const invalidQuantities = [0, -1, 1.5, '2'];
    for (const quantity of invalidQuantities) {
      const response = await createOrder(staffToken, {
        customerId: customer.id,
        items: [{ productId: keyboard.id, quantity }],
      });
      expect(response.status).toBe(400);
    }

    const missingCustomer = await createOrder(staffToken, {
      customerId: randomUUID(),
      items: [{ productId: keyboard.id, quantity: 1 }],
    });
    expect(missingCustomer.status).toBe(400);
    expect((missingCustomer.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const missingProduct = await createOrder(staffToken, {
      customerId: customer.id,
      items: [{ productId: randomUUID(), quantity: 1 }],
    });
    expect(missingProduct.status).toBe(400);
    expect((missingProduct.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const inactive = await createOrder(staffToken, {
      customerId: customer.id,
      items: [{ productId: inactiveProduct.id, quantity: 1 }],
    });
    expect(inactive.status).toBe(422);
    expect((inactive.body as ErrorBody).error).toMatchObject({
      code: 'PRODUCT_INACTIVE',
      message: 'Product is not active',
    });

    const unknownField = await createOrder(staffToken, {
      customerId: customer.id,
      items: [{ productId: keyboard.id, quantity: 1 }],
      notes: 'not allowed',
    });
    expect(unknownField.status).toBe(400);

    const anonymous = await request(app)
      .post('/api/v1/orders')
      .send({
        customerId: customer.id,
        items: [{ productId: keyboard.id, quantity: 1 }],
      });
    expect(anonymous.status).toBe(401);

    const adminCreated = await createOrder(adminToken, {
      customerId: customer.id,
      items: [{ productId: keyboard.id, quantity: 1 }],
    });
    expect(adminCreated.status).toBe(201);
    expect((adminCreated.body as OrderBody).data.userId).toBe(admin.id);
    await expect(getPrisma().order.count()).resolves.toBe(1);
  });
});
