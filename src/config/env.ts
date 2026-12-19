import dotenv from 'dotenv';

dotenv.config();

export const env = {
  apiBaseUrl: (process.env.API_BASE_URL ?? 'http://localhost:4000').replace(/\/+$/, ''),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://qa_user:qa_password@localhost:5433/orders_db',
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@orders.qa',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'AdminPass!123',
} as const;
