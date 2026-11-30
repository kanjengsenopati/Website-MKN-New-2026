import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient | null;
  dbReady?: boolean;
  dbStatusReason?: string;
};

export function hasValidPostgresUrl(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  return url.startsWith('postgresql://') || url.startsWith('postgres://');
}

export function getPrismaClient(): PrismaClient | null {
  if (!hasValidPostgresUrl()) {
    return null;
  }

  if (!globalForPrisma.prisma) {
    try {
      const client = new PrismaClient({
        log: [
          { emit: 'event', level: 'error' },
          { emit: 'event', level: 'warn' },
        ],
      });
      client.$on('error', (event) => {
        console.warn('[Database] Connection warning:', event.message);
      });
      globalForPrisma.prisma = client;
    } catch (err) {
      globalForPrisma.dbReady = false;
      globalForPrisma.dbStatusReason =
        err instanceof Error ? err.message : 'Gagal menginisialisasi klien Prisma.';
      return null;
    }
  }

  return globalForPrisma.prisma;
}

export function isDatabaseReady(): boolean {
  return Boolean(globalForPrisma.dbReady && globalForPrisma.prisma);
}

export function getDatabaseStatusReason(): string {
  return globalForPrisma.dbStatusReason || 'Database NeonDB belum terinisialisasi.';
}

export function markDatabaseUnavailable(reason: string): void {
  globalForPrisma.dbReady = false;
  globalForPrisma.dbStatusReason = reason;
}

export function isPrismaNotFoundError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2025',
  );
}

export function isPrismaConnectionOrSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  if (['P1001', 'P1002', 'P1008', 'P1017', 'P2021', 'P2022'].includes(code)) {
    return true;
  }
  const message =
    err instanceof Error ? err.message : String((err as { message?: unknown }).message || '');
  return /Can't reach database server|Connection terminated|ECONNRESET|ETIMEDOUT|ECONNREFUSED|does not exist/i.test(
    message,
  );
}

export async function ensurePostgresSchemaTables(client: PrismaClient): Promise<void> {
  const ddlStatements = [
    `CREATE TABLE IF NOT EXISTS "User" (
      "uid" TEXT NOT NULL PRIMARY KEY,
      "email" TEXT NOT NULL UNIQUE,
      "passwordHash" TEXT,
      "displayName" TEXT NOT NULL,
      "role" TEXT NOT NULL DEFAULT 'pengguna',
      "status" TEXT NOT NULL DEFAULT 'aktif',
      "department" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "Unit" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "cluster" TEXT NOT NULL,
      "typeLabel" TEXT NOT NULL,
      "priceIdr" DOUBLE PRECISION NOT NULL,
      "landAreaSqm" DOUBLE PRECISION NOT NULL,
      "buildingAreaSqm" DOUBLE PRECISION NOT NULL,
      "bedrooms" INTEGER NOT NULL,
      "bathrooms" INTEGER NOT NULL,
      "carports" INTEGER NOT NULL,
      "status" TEXT NOT NULL,
      "heroImage" TEXT NOT NULL,
      "galleryImages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      "description" TEXT NOT NULL DEFAULT '',
      "highlights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      "virtualTourRooms" JSONB NOT NULL,
      "featured" BOOLEAN NOT NULL DEFAULT false,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "GalleryItem" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "title" TEXT NOT NULL,
      "category" TEXT NOT NULL,
      "imageUrl" TEXT NOT NULL,
      "caption" TEXT NOT NULL,
      "unitRefId" TEXT,
      "order" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "Article" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "title" TEXT NOT NULL,
      "category" TEXT NOT NULL,
      "excerpt" TEXT NOT NULL,
      "content" TEXT NOT NULL,
      "coverImage" TEXT NOT NULL,
      "authorName" TEXT NOT NULL,
      "readTimeMinutes" INTEGER NOT NULL DEFAULT 3,
      "published" BOOLEAN NOT NULL DEFAULT true,
      "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "FaqItem" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "question" TEXT NOT NULL,
      "answer" TEXT NOT NULL,
      "category" TEXT NOT NULL,
      "ctaType" TEXT NOT NULL,
      "ctaLabel" TEXT,
      "order" INTEGER NOT NULL DEFAULT 1,
      "published" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "MapPoint" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "category" TEXT NOT NULL,
      "mapLayer" TEXT NOT NULL,
      "xPercent" DOUBLE PRECISION NOT NULL,
      "yPercent" DOUBLE PRECISION NOT NULL,
      "distanceLabel" TEXT NOT NULL,
      "travelMinutes" INTEGER NOT NULL,
      "description" TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS "SiteSettings" (
      "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'siteConfig',
      "developerName" TEXT NOT NULL,
      "logoUrl" TEXT,
      "tagline" TEXT NOT NULL,
      "heroHeadline" TEXT NOT NULL,
      "heroSubheadline" TEXT NOT NULL,
      "officeAddress" TEXT NOT NULL,
      "whatsappNumber" TEXT NOT NULL,
      "marketingContacts" JSONB,
      "kprSettings" JSONB,
      "contactEmail" TEXT NOT NULL,
      "operatingHours" TEXT NOT NULL,
      "mapsExternalUrl" TEXT NOT NULL,
      "unitsDeliveredLabel" TEXT NOT NULL,
      "masterplanAreaLabel" TEXT NOT NULL,
      "greenSpaceLabel" TEXT NOT NULL,
      "initialSeedDone" BOOLEAN NOT NULL DEFAULT false,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "kprSettings" JSONB`,
    `ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "initialSeedDone" BOOLEAN NOT NULL DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS "Inquiry" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "fullName" TEXT NOT NULL,
      "phone" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "interestedUnit" TEXT NOT NULL,
      "preferredDate" TEXT,
      "message" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'Baru',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
  ];

  for (const sql of ddlStatements) {
    await client.$executeRawUnsafe(sql);
  }
}

export async function connectDatabase(): Promise<boolean> {
  if (!hasValidPostgresUrl()) {
    globalForPrisma.dbReady = false;
    globalForPrisma.dbStatusReason =
      'Variabel DATABASE_URL belum dikonfigurasi atau bukan string koneksi PostgreSQL.';
    console.warn(`[Database] ${globalForPrisma.dbStatusReason}`);
    return false;
  }

  const client = getPrismaClient();
  if (!client) {
    globalForPrisma.dbReady = false;
    globalForPrisma.dbStatusReason = 'Klien Prisma gagal diinisialisasi.';
    return false;
  }

  try {
    await client.$connect();
    await client.$queryRaw`SELECT 1`;
    await ensurePostgresSchemaTables(client);
    globalForPrisma.dbReady = true;
    globalForPrisma.dbStatusReason = 'Tersambung ke NeonDB PostgreSQL.';
    console.log('[Database] Connected to NeonDB PostgreSQL.');
    return true;
  } catch (err) {
    globalForPrisma.dbReady = false;
    const message = err instanceof Error ? err.message : 'Unknown connection error';
    globalForPrisma.dbStatusReason = 'Tidak dapat terhubung ke server database NeonDB PostgreSQL.';
    console.warn('[Database] Connection failed:', message);
    return false;
  }
}
