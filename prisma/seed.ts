import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { hashPassword } from '../src/shared/security/password.js';

loadDotenv({ quiet: true });

const DEMO_CATEGORY_ID = '11111111-1111-4111-8111-111111111111';
const DEMO_CATEGORY_NAME = 'Demo Category';
const DEMO_CATEGORY_NORMALIZED_NAME = 'demo category';
const DEMO_PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const DEMO_PRODUCT_SKU = 'DEMO-001';
const DEMO_PRODUCT_NAME = 'Demo Product';
const DEMO_PRODUCT_PRICE = '19.90';
const DEMO_CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const DEMO_CUSTOMER_EMAIL = 'demo-customer@example.com';
const DEMO_MOVEMENT_ID = '44444444-4444-4444-8444-444444444444';
const DEMO_INITIAL_STOCK = 25;

const seedEnvSchema = z.object({
  SEED_ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
  SEED_ADMIN_PASSWORD: z
    .string()
    .min(12, 'SEED_ADMIN_PASSWORD must be at least 12 characters long'),
});

export type SeedEnv = z.infer<typeof seedEnvSchema>;

export function parseSeedEnv(source: NodeJS.ProcessEnv = process.env): SeedEnv {
  const result = seedEnvSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'seed'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid seed environment configuration: ${details}`);
  }

  return result.data;
}

export async function runSeed(prisma: PrismaClient): Promise<void> {
  const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = parseSeedEnv();

  const existingAdmin = await prisma.user.findUnique({ where: { email: SEED_ADMIN_EMAIL } });
  let adminId: string;

  if (existingAdmin === null) {
    const createdAdmin = await prisma.user.create({
      data: {
        name: 'Development Admin',
        email: SEED_ADMIN_EMAIL,
        passwordHash: await hashPassword(SEED_ADMIN_PASSWORD),
        role: 'ADMIN',
        isActive: true,
      },
    });
    adminId = createdAdmin.id;
  } else {
    if (existingAdmin.role !== 'ADMIN' || !existingAdmin.isActive) {
      await prisma.user.update({
        where: { id: existingAdmin.id },
        data: { role: 'ADMIN', isActive: true },
      });
    }
    adminId = existingAdmin.id;
  }

  await prisma.category.upsert({
    where: { id: DEMO_CATEGORY_ID },
    update: {
      name: DEMO_CATEGORY_NAME,
      normalizedName: DEMO_CATEGORY_NORMALIZED_NAME,
      description: 'Demo catalog category',
      isActive: true,
    },
    create: {
      id: DEMO_CATEGORY_ID,
      name: DEMO_CATEGORY_NAME,
      normalizedName: DEMO_CATEGORY_NORMALIZED_NAME,
      description: 'Demo catalog category',
    },
  });

  await prisma.product.upsert({
    where: { id: DEMO_PRODUCT_ID },
    update: {
      categoryId: DEMO_CATEGORY_ID,
      sku: DEMO_PRODUCT_SKU,
      name: DEMO_PRODUCT_NAME,
      description: 'Demo product for local development',
      price: DEMO_PRODUCT_PRICE,
      isActive: true,
    },
    create: {
      id: DEMO_PRODUCT_ID,
      categoryId: DEMO_CATEGORY_ID,
      sku: DEMO_PRODUCT_SKU,
      name: DEMO_PRODUCT_NAME,
      description: 'Demo product for local development',
      price: DEMO_PRODUCT_PRICE,
      stock: 0,
    },
  });

  await prisma.customer.upsert({
    where: { id: DEMO_CUSTOMER_ID },
    update: {
      name: 'Demo Customer',
      email: DEMO_CUSTOMER_EMAIL,
      phone: '+5491100000000',
    },
    create: {
      id: DEMO_CUSTOMER_ID,
      name: 'Demo Customer',
      email: DEMO_CUSTOMER_EMAIL,
      phone: '+5491100000000',
    },
  });

  await prisma.$transaction(async (tx) => {
    const existingMovement = await tx.inventoryMovement.findUnique({
      where: { id: DEMO_MOVEMENT_ID },
    });

    if (existingMovement !== null) {
      return;
    }

    const product = await tx.product.findUniqueOrThrow({ where: { id: DEMO_PRODUCT_ID } });
    const stockBefore = product.stock;
    const stockAfter = stockBefore + DEMO_INITIAL_STOCK;

    await tx.product.update({
      where: { id: DEMO_PRODUCT_ID },
      data: { stock: { increment: DEMO_INITIAL_STOCK } },
    });

    await tx.inventoryMovement.create({
      data: {
        id: DEMO_MOVEMENT_ID,
        productId: DEMO_PRODUCT_ID,
        userId: adminId,
        type: 'ENTRY',
        quantity: DEMO_INITIAL_STOCK,
        stockBefore,
        stockAfter,
        reason: 'Seed initial stock',
      },
    });
  });
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();

  try {
    await runSeed(prisma);
    console.log('Seed completed successfully');
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Seed failed');
    process.exitCode = 1;
  });
}
