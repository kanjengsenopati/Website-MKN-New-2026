import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

export type DbErrorCode =
  | 'OK'
  | 'DB_MISSING_ENV'
  | 'DB_POOL_EXHAUSTED'
  | 'DB_CONNECTION_CLOSED'
  | 'DB_AUTH_FAILED'
  | 'DB_SCHEMA_MISMATCH'
  | 'DB_UNREACHABLE'
  | 'DB_COLD_START_TIMEOUT'
  | 'DB_QUERY_INTERRUPTED';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient | null;
  dbReady?: boolean;
  dbStatusReason?: string;
  dbErrorCode?: DbErrorCode;
  schemaVerified?: boolean;
};

export function hasValidPostgresUrl(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  return url.startsWith('postgresql://') || url.startsWith('postgres://');
}

export function getPrismaClient(): PrismaClient | null {
  if (!hasValidPostgresUrl()) {
    globalForPrisma.dbErrorCode = 'DB_MISSING_ENV';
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
      globalForPrisma.dbErrorCode = 'DB_UNREACHABLE';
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

export function getDatabaseErrorCode(): DbErrorCode {
  return globalForPrisma.dbErrorCode || (isDatabaseReady() ? 'OK' : 'DB_UNREACHABLE');
}

export function markDatabaseUnavailable(
  reason: string,
  errorCode: DbErrorCode = 'DB_UNREACHABLE',
): void {
  globalForPrisma.dbReady = false;
  globalForPrisma.dbStatusReason = reason;
  globalForPrisma.dbErrorCode = errorCode;
}

export function isPrismaNotFoundError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2025',
  );
}

export function classifyPrismaError(err: unknown): {
  isConnectionOrSchema: boolean;
  errorCode: DbErrorCode;
  sanitizedReason: string;
} {
  if (!hasValidPostgresUrl()) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_MISSING_ENV',
      sanitizedReason: 'Variabel DATABASE_URL belum dikonfigurasi pada server.',
    };
  }

  if (!err || typeof err !== 'object') {
    return {
      isConnectionOrSchema: false,
      errorCode: 'DB_QUERY_INTERRUPTED',
      sanitizedReason: 'Terjadi gangguan query database.',
    };
  }

  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const name = err instanceof Error ? err.name : String((err as { name?: unknown }).name || '');
  const message =
    err instanceof Error ? err.message : String((err as { message?: unknown }).message || '');

  if (code === 'P2024' || /connection pool|Timed out fetching a new connection/i.test(message)) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_POOL_EXHAUSTED',
      sanitizedReason: 'Pool koneksi NeonDB sedang penuh atau timeout sementara.',
    };
  }

  if (
    code === 'P1008' ||
    /ETIMEDOUT|timeout|cold start|canceling statement due to statement timeout/i.test(message)
  ) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_COLD_START_TIMEOUT',
      sanitizedReason: 'Server database NeonDB melewati batas waktu respons (cold start).',
    };
  }

  if (code === 'P1000' || /authentication failed|password authentication failed/i.test(message)) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_AUTH_FAILED',
      sanitizedReason: 'Autentikasi koneksi database NeonDB ditolak.',
    };
  }

  if (
    code === 'P2021' ||
    code === 'P2022' ||
    /does not exist|relation .* does not exist|column .* does not exist/i.test(message)
  ) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_SCHEMA_MISMATCH',
      sanitizedReason: 'Skema tabel atau kolom NeonDB belum lengkap.',
    };
  }

  if (
    code === 'P1017' ||
    /Connection terminated|Server has closed the connection|terminating connection|ECONNRESET|socket hang up|Client network socket disconnected|SSL connection|prepared statement/i.test(
      message,
    )
  ) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_CONNECTION_CLOSED',
      sanitizedReason: 'Koneksi ke NeonDB terputus sementara oleh pooler.',
    };
  }

  if (
    ['P1001', 'P1002', 'P1003', 'P1011', 'P1013', 'P2010'].includes(code) ||
    name === 'PrismaClientInitializationError' ||
    name === 'PrismaClientRustPanicError' ||
    /Can't reach database server|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|tuple concurrently updated|deadlock detected/i.test(
      message,
    )
  ) {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_UNREACHABLE',
      sanitizedReason: 'Server database NeonDB belum terjangkau.',
    };
  }

  if (name === 'PrismaClientUnknownRequestError') {
    return {
      isConnectionOrSchema: true,
      errorCode: 'DB_QUERY_INTERRUPTED',
      sanitizedReason: 'Koneksi query ke NeonDB terganggu sementara.',
    };
  }

  return {
    isConnectionOrSchema: false,
    errorCode: 'DB_QUERY_INTERRUPTED',
    sanitizedReason: 'Kesalahan operasi database.',
  };
}

export function isPrismaConnectionOrSchemaError(err: unknown): boolean {
  return classifyPrismaError(err).isConnectionOrSchema;
}

export function resetSchemaVerification(): void {
  globalForPrisma.schemaVerified = false;
}

async function hasCompleteSchema(client: PrismaClient): Promise<boolean> {
  try {
    const tables = await client.$queryRaw<Array<{ name: string }>>`
      SELECT table_name AS name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('User', 'Unit', 'GalleryItem', 'Article', 'FaqItem', 'MapPoint', 'SiteSettings', 'Inquiry')
    `;
    if (tables.length < 8) return false;

    const cols = await client.$queryRaw<Array<{ name: string }>>`
      SELECT column_name AS name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'SiteSettings'
        AND column_name IN ('kprSettings', 'initialSeedDone', 'showUnitAvailability')
    `;
    return cols.length >= 3;
  } catch {
    return false;
  }
}

export async function ensurePostgresSchemaTables(
  client: PrismaClient,
  force = false,
): Promise<void> {
  if (globalForPrisma.schemaVerified && !force) {
    return;
  }

  // Read-only check avoids DDL lock contention across concurrent serverless cold starts
  if (!force && (await hasCompleteSchema(client))) {
    globalForPrisma.schemaVerified = true;
    return;
  }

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
      "showUnitAvailability" BOOLEAN NOT NULL DEFAULT true,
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
    `ALTER TABLE "SiteSettings" ADD COLUMN IF NOT EXISTS "showUnitAvailability" BOOLEAN NOT NULL DEFAULT true`,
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

  // Serialize DDL migration with a PostgreSQL advisory lock (fallback safely if pooler blocks session locks)
  let lockAcquired = false;
  try {
    await client.$executeRaw`SELECT pg_advisory_lock(74920188)`;
    lockAcquired = true;
  } catch {
    lockAcquired = false;
  }

  try {
    if (!force && (await hasCompleteSchema(client))) {
      globalForPrisma.schemaVerified = true;
      return;
    }
    for (const sql of ddlStatements) {
      await client.$executeRawUnsafe(sql);
    }
    globalForPrisma.schemaVerified = true;
  } finally {
    if (lockAcquired) {
      try {
        await client.$executeRaw`SELECT pg_advisory_unlock(74920188)`;
      } catch {
        // Ignore unlock errors on pooled connections
      }
    }
  }
}

export async function connectDatabase(forceSchema = false): Promise<boolean> {
  if (!hasValidPostgresUrl()) {
    globalForPrisma.dbReady = false;
    globalForPrisma.dbErrorCode = 'DB_MISSING_ENV';
    globalForPrisma.dbStatusReason =
      'Variabel DATABASE_URL belum dikonfigurasi atau bukan string koneksi PostgreSQL.';
    console.warn(`[Database] ${globalForPrisma.dbStatusReason}`);
    return false;
  }

  const client = getPrismaClient();
  if (!client) {
    globalForPrisma.dbReady = false;
    globalForPrisma.dbErrorCode = 'DB_UNREACHABLE';
    globalForPrisma.dbStatusReason = 'Klien Prisma gagal diinisialisasi.';
    return false;
  }

  try {
    await client.$connect();
    await client.$queryRaw`SELECT 1`;
    if (forceSchema) {
      globalForPrisma.schemaVerified = false;
    }
    await ensurePostgresSchemaTables(client, forceSchema);
    globalForPrisma.dbReady = true;
    globalForPrisma.dbErrorCode = 'OK';
    globalForPrisma.dbStatusReason = 'Tersambung ke NeonDB PostgreSQL.';
    console.log('[Database] Connected to NeonDB PostgreSQL.');
    return true;
  } catch (err) {
    const classified = classifyPrismaError(err);
    globalForPrisma.dbReady = false;
    globalForPrisma.dbErrorCode = classified.errorCode;
    globalForPrisma.dbStatusReason = classified.sanitizedReason;
    const message = err instanceof Error ? err.message : 'Unknown connection error';
    console.warn(`[Database] Connection failed (${classified.errorCode}):`, message);
    return false;
  }
}
