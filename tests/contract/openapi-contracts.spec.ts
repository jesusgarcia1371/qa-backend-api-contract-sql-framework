import { describe, expect, it } from 'vitest';
import {
  apiRequest,
  loginAsAdmin,
  registerAndLoginCustomer,
  uniqueEmail,
  uniqueSku,
} from '../../src/helpers/apiClient';
import { assertMatchesOpenApiSchema } from '../../src/helpers/openApiValidator';

describe('OpenAPI 3.0 Runtime Contract Validation', () => {
  it('GET /health conforms strictly to HealthResponse schema', async () => {
    const res = await apiRequest('/health');
    expect(res.status).toBe(200);
    assertMatchesOpenApiSchema('HealthResponse', res.body);
  });

  it('POST /api/auth/register and /login conform strictly to UserPublic & LoginResponse', async () => {
    const email = uniqueEmail('contract.auth');
    const password = 'ContractPass!123';

    const regRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { email, password },
    });
    expect(regRes.status).toBe(201);
    assertMatchesOpenApiSchema('UserPublic', regRes.body);

    const loginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    expect(loginRes.status).toBe(200);
    assertMatchesOpenApiSchema('LoginResponse', loginRes.body);
  });

  it('GET /api/products conforms strictly to ProductListResponse schema', async () => {
    const res = await apiRequest<{ items: unknown[]; total: number }>('/api/products');
    expect(res.status).toBe(200);
    expect(res.body.total).toBeGreaterThanOrEqual(4);
    assertMatchesOpenApiSchema('ProductListResponse', res.body);
  });

  it('POST /api/products (admin) conforms strictly to Product schema', async () => {
    const admin = await loginAsAdmin();
    const res = await apiRequest('/api/products', {
      method: 'POST',
      token: admin.token,
      body: {
        sku: uniqueSku('SKU-CTR'),
        name: 'Contract Validated SSD 2TB',
        price_cents: 19900,
        stock_quantity: 25,
      },
    });
    expect(res.status).toBe(201);
    assertMatchesOpenApiSchema('Product', res.body);
  });

  it('Order lifecycle endpoints (POST, GET, PATCH cancel) conform strictly to OrderResponse', async () => {
    const customer = await registerAndLoginCustomer('contract.order');
    const admin = await loginAsAdmin();

    const prod = await apiRequest<{ id: number }>('/api/products', {
      method: 'POST',
      token: admin.token,
      body: {
        sku: uniqueSku('SKU-ORD'),
        name: 'Contract Order Widget',
        price_cents: 4500,
        stock_quantity: 10,
      },
    });

    const created = await apiRequest<{ id: number }>('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: { items: [{ product_id: prod.body.id, quantity: 2 }] },
    });
    expect(created.status).toBe(201);
    assertMatchesOpenApiSchema('OrderResponse', created.body);

    const fetched = await apiRequest(`/api/orders/${created.body.id}`, {
      token: customer.token,
    });
    expect(fetched.status).toBe(200);
    assertMatchesOpenApiSchema('OrderResponse', fetched.body);

    const cancelled = await apiRequest(`/api/orders/${created.body.id}/cancel`, {
      method: 'PATCH',
      token: customer.token,
    });
    expect(cancelled.status).toBe(200);
    assertMatchesOpenApiSchema('OrderResponse', cancelled.body);
  });

  it('Error responses (400, 401, 404) conform strictly to ErrorResponse contract', async () => {
    const badReg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { email: 'invalid-email', password: '123' },
    });
    expect(badReg.status).toBe(400);
    assertMatchesOpenApiSchema('ErrorResponse', badReg.body);

    const unauth = await apiRequest('/api/orders/1');
    expect(unauth.status).toBe(401);
    assertMatchesOpenApiSchema('ErrorResponse', unauth.body);

    const customer = await registerAndLoginCustomer('contract.404');
    const notFound = await apiRequest('/api/orders/9999999', { token: customer.token });
    expect(notFound.status).toBe(404);
    assertMatchesOpenApiSchema('ErrorResponse', notFound.body);
  });
});
