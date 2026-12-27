import { PrismaClient } from '@prisma/client';

let prismaInstance: PrismaClient | null = null;

export function getPrisma(): PrismaClient {
  if (prismaInstance === null) {
    prismaInstance = new PrismaClient();
  }

  return prismaInstance;
}

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (prismaInstance !== null) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}
