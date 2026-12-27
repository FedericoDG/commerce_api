import type { Customer, Prisma } from '@prisma/client';
import { getPrisma } from '../../config/database.js';

export function findCustomerById(id: string): Promise<Customer | null> {
  return getPrisma().customer.findUnique({ where: { id } });
}

export function createCustomer(data: Prisma.CustomerCreateInput): Promise<Customer> {
  return getPrisma().customer.create({ data });
}

export function findCustomers(skip: number, take: number): Promise<Customer[]> {
  return getPrisma().customer.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip,
    take,
  });
}

export function countCustomers(): Promise<number> {
  return getPrisma().customer.count();
}
