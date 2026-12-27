import { getPrisma } from '../../src/config/database.js';

const TABLES_IN_TRUNCATE_ORDER = [
  'InventoryMovement',
  'OrderItem',
  'Order',
  'RefreshToken',
  'Customer',
  'Product',
  'Category',
  'User',
] as const;

export async function resetDatabase(): Promise<void> {
  const tableList = TABLES_IN_TRUNCATE_ORDER.map((table) => `"${table}"`).join(', ');
  await getPrisma().$executeRawUnsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
}
