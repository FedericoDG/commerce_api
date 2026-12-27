import { getPrisma } from '../../config/database.js';
import { NotFoundError, ValidationError } from '../../shared/errors/index.js';
import {
  buildPaginationMeta,
  getPaginationWindow,
  type PaginationMeta,
  type PaginationQuery,
} from '../../shared/pagination/index.js';
import {
  countCustomers,
  createCustomer,
  findCustomerById,
  findCustomers,
} from './customers.repository.js';
import type { CreateCustomerInput, UpdateCustomerInput } from './customers.schemas.js';
import { toPublicCustomer, type PublicCustomer } from './customers.types.js';

export interface PaginatedCustomers {
  data: PublicCustomer[];
  meta: PaginationMeta;
}

export async function createManagedCustomer(input: CreateCustomerInput): Promise<PublicCustomer> {
  const customer = await createCustomer({
    name: input.name.trim(),
    email: input.email.trim(),
    phone: input.phone ?? null,
  });

  return toPublicCustomer(customer);
}

export async function listCustomers(pagination: PaginationQuery): Promise<PaginatedCustomers> {
  const { skip, take } = getPaginationWindow(pagination);
  const [customers, total] = await Promise.all([findCustomers(skip, take), countCustomers()]);

  return {
    data: customers.map(toPublicCustomer),
    meta: buildPaginationMeta(pagination.page, pagination.limit, total),
  };
}

export async function getManagedCustomer(id: string): Promise<PublicCustomer> {
  const customer = await findCustomerById(id);

  if (customer === null) {
    throw new NotFoundError('Customer not found', { customerId: id });
  }

  return toPublicCustomer(customer);
}

export async function updateManagedCustomer(
  id: string,
  input: UpdateCustomerInput,
): Promise<PublicCustomer> {
  if (Object.keys(input).length === 0) {
    throw new ValidationError({
      issues: [
        {
          source: 'body',
          path: '',
          message: 'At least one field must be provided',
          code: 'custom',
        },
      ],
    });
  }

  const existing = await findCustomerById(id);

  if (existing === null) {
    throw new NotFoundError('Customer not found', { customerId: id });
  }

  const updated = await getPrisma().customer.update({
    where: { id },
    data: {
      ...(input.name === undefined ? {} : { name: input.name.trim() }),
      ...(input.email === undefined ? {} : { email: input.email.trim() }),
      ...(input.phone === undefined ? {} : { phone: input.phone }),
    },
  });

  return toPublicCustomer(updated);
}
