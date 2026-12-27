import express from 'express';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnectDatabase } from '../../src/config/database.js';
import { authenticate, getAuthenticatedUser } from '../../src/middlewares/authenticate.js';
import { authorize } from '../../src/middlewares/authorize.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { signAccessToken } from '../../src/shared/security/jwt.js';
import { createTestUser, getTestAccessToken } from '../helpers/auth.js';
import { resetDatabase } from '../helpers/database.js';

interface ErrorBody {
  success: boolean;
  error: { code: string; message: string };
}

interface AuthenticatedBody {
  success: boolean;
  data: { id: string; email: string; role: string };
}

function createRoleProtectedApp() {
  const app = express();
  app.get('/admin-only', authenticate, authorize('ADMIN'), (request, response) => {
    response.status(200).json({ success: true, data: getAuthenticatedUser(request) });
  });
  app.get('/staff-or-admin', authenticate, authorize('ADMIN', 'STAFF'), (request, response) => {
    response.status(200).json({ success: true, data: getAuthenticatedUser(request) });
  });
  app.use(errorHandler);
  return app;
}

describe('role authorization', () => {
  const app = createRoleProtectedApp();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('allows ADMIN on ADMIN-only routes and both roles on shared routes', async () => {
    const admin = await createTestUser({ role: 'ADMIN', email: 'admin-role@example.com' });
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-role@example.com' });

    const adminOnly = await request(app)
      .get('/admin-only')
      .set('Authorization', `Bearer ${getTestAccessToken(admin)}`);
    const adminShared = await request(app)
      .get('/staff-or-admin')
      .set('Authorization', `Bearer ${getTestAccessToken(admin)}`);
    const staffShared = await request(app)
      .get('/staff-or-admin')
      .set('Authorization', `Bearer ${getTestAccessToken(staff)}`);

    expect(adminOnly.status).toBe(200);
    expect((adminOnly.body as AuthenticatedBody).data.role).toBe('ADMIN');
    expect(adminShared.status).toBe(200);
    expect(staffShared.status).toBe(200);
    expect((staffShared.body as AuthenticatedBody).data.role).toBe('STAFF');
  });

  it('denies STAFF on ADMIN-only routes with a 403 FORBIDDEN envelope', async () => {
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-denied@example.com' });

    const response = await request(app)
      .get('/admin-only')
      .set('Authorization', `Bearer ${getTestAccessToken(staff)}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Insufficient permissions' },
    });
  });

  it('rejects unauthenticated requests on role-protected routes with 401', async () => {
    const adminOnly = await request(app).get('/admin-only');
    const shared = await request(app).get('/staff-or-admin');

    expect(adminOnly.status).toBe(401);
    expect(shared.status).toBe(401);
    expect((adminOnly.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
    expect((shared.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });

  it('never trusts a role claim from the token over the persisted database role', async () => {
    const staff = await createTestUser({ role: 'STAFF', email: 'staff-forged@example.com' });
    const admin = await createTestUser({ role: 'ADMIN', email: 'admin-forged@example.com' });
    const forgedAdminToken = signAccessToken({ id: staff.id, role: 'ADMIN' });
    const forgedStaffToken = signAccessToken({ id: admin.id, role: 'STAFF' });

    const staffWithAdminClaim = await request(app)
      .get('/admin-only')
      .set('Authorization', `Bearer ${forgedAdminToken}`);
    const staffShared = await request(app)
      .get('/staff-or-admin')
      .set('Authorization', `Bearer ${forgedAdminToken}`);
    const adminWithStaffClaim = await request(app)
      .get('/admin-only')
      .set('Authorization', `Bearer ${forgedStaffToken}`);

    expect(staffWithAdminClaim.status).toBe(403);
    expect((staffWithAdminClaim.body as ErrorBody).error.code).toBe('FORBIDDEN');
    expect(staffShared.status).toBe(200);
    expect((staffShared.body as AuthenticatedBody).data.role).toBe('STAFF');
    expect(adminWithStaffClaim.status).toBe(200);
    expect((adminWithStaffClaim.body as AuthenticatedBody).data.role).toBe('ADMIN');
  });
});
