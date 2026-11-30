import 'dotenv/config';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import {
  DEFAULT_ARTICLES,
  DEFAULT_FAQS,
  DEFAULT_GALLERY_ITEMS,
  DEFAULT_MAP_POINTS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_UNITS,
} from '../data/seedData.ts';
import { normalizeKprSettings, normalizeWhatsAppNumber } from '../lib/formatters.ts';
import { isSafeImageSrc, MAX_IMAGE_STRING_LENGTH } from '../lib/imageUpload.ts';
import type { PrismaClient } from '@prisma/client';
import {
  classifyPrismaError,
  connectDatabase,
  ensurePostgresSchemaTables,
  getDatabaseErrorCode,
  getDatabaseStatusReason,
  getPrismaClient,
  isDatabaseReady,
  isPrismaConnectionOrSchemaError,
  isPrismaNotFoundError,
  markDatabaseUnavailable,
  resetSchemaVerification,
  type DbErrorCode,
} from '../lib/prisma.ts';
import {
  isBootstrapAdminEmail,
  MAX_MARKETING_CONTACTS,
  type ArticleCategory,
  type FaqCategory,
  type FaqCtaType,
  type GalleryCategory,
  type InquiryStatus,
  type KprSettings,
  type MapCategory,
  type MapLayer,
  type MarketingContact,
  type TourHotspot,
  type UnitStatus,
  type VirtualTourRoom,
} from '../types.ts';

function resolveSessionSecret(): string {
  const explicitSecret = process.env.SESSION_SECRET?.trim();
  if (explicitSecret) return explicitSecret;
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return crypto
      .createHmac('sha256', dbUrl)
      .update('kemala-nawasena-session-key')
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SECRET = resolveSessionSecret();
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DB_INIT_RETRY_COOLDOWN_MS = 1_500;

interface SessionPayload {
  uid: string;
  email: string;
  role: 'admin' | 'staf' | 'pengguna';
  displayName: string;
  exp: number;
}

interface AuthRequest extends Request {
  authUser?: SessionPayload;
}

interface FallbackAdminRecord {
  uid: string;
  email: string;
  passwordHash: string;
  displayName: string;
  role: 'admin';
  status: 'aktif';
  department: string;
  createdAt: string;
}

let fallbackAdmin: FallbackAdminRecord | null = null;
const fallbackInquiries: Array<Record<string, unknown>> = [];

let dbInitPromise: Promise<boolean> | null = null;
let seedPromise: Promise<number> | null = null;
let lastDbInitAttemptAt = 0;

function signAuthToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyAuthToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, signature] = parts;
    const expected = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

const SESSION_COOKIE_NAME = 'kn_session';

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const origin = String(req.headers.origin || '').toLowerCase();
  const appUrl = String(process.env.APP_URL || '').toLowerCase();
  return Boolean(
    req.secure ||
      proto.split(',')[0]?.trim() === 'https' ||
      origin.startsWith('https://') ||
      appUrl.startsWith('https://'),
  );
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyCookieCsrf(req: Request): boolean {
  if (String(req.headers['x-requested-with'] || '') === 'XMLHttpRequest') {
    return true;
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function extractAuthContext(req: Request): { user: SessionPayload; viaCookie: boolean } | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) {
      const verified = verifyAuthToken(token);
      if (verified) return { user: verified, viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const verified = verifyAuthToken(cookieToken);
    if (verified) return { user: verified, viaCookie: true };
  }
  return null;
}

async function canIncludeDrafts(req: Request): Promise<boolean> {
  const ctx = extractAuthContext(req);
  if (!ctx) return false;
  const authUser = ctx.user;
  if (authUser.uid !== 'env-admin') {
    try {
      const dbUser = await withAutoReconnect('canIncludeDrafts', (prisma) =>
        prisma.user.findUnique({ where: { uid: authUser.uid } }),
      );
      if (!dbUser || dbUser.status !== 'aktif') return false;
      return dbUser.role === 'admin' || dbUser.role === 'staf';
    } catch {
      return false;
    }
  }
  return authUser.role === 'admin' || authUser.role === 'staf';
}

function requireAuth(allowedRoles?: Array<'admin' | 'staf'>) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const ctx = extractAuthContext(req);
      if (!ctx) {
        return res.status(401).json({
          error: 'Sesi autentikasi tidak valid atau telah berakhir.',
          errorCode: 'SESSION_EXPIRED',
        });
      }
      if (
        ctx.viaCookie &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
        !verifyCookieCsrf(req)
      ) {
        return res.status(403).json({
          error: 'Verifikasi permintaan mutasi ditolak.',
          errorCode: 'CSRF_REJECTED',
        });
      }

      let resolvedUser = ctx.user;
      if (resolvedUser.uid !== 'env-admin') {
        const dbUser = await withAutoReconnect('requireAuth', (prisma) =>
          prisma.user.findUnique({ where: { uid: resolvedUser.uid } }),
        );
        if (!dbUser || dbUser.status !== 'aktif') {
          clearSessionCookie(req, res);
          return res.status(401).json({
            error: 'Akun tidak ditemukan atau nonaktif.',
            errorCode: 'SESSION_EXPIRED',
          });
        }
        resolvedUser = {
          ...resolvedUser,
          email: dbUser.email,
          displayName: dbUser.displayName,
          role: dbUser.role as 'admin' | 'staf' | 'pengguna',
        };
      }

      if (allowedRoles && !allowedRoles.includes(resolvedUser.role as 'admin' | 'staf')) {
        return res.status(403).json({
          error: 'Anda tidak memiliki izin untuk tindakan ini.',
          errorCode: 'FORBIDDEN',
        });
      }
      req.authUser = resolvedUser;
      next();
    } catch (err) {
      if (err instanceof DatabaseUnavailableError) {
        return res.status(503).json({
          error: err.message,
          errorCode: err.errorCode,
          retryable: true,
        });
      }
      if (isPrismaConnectionOrSchemaError(err)) {
        const classified = classifyPrismaError(err);
        markDatabaseUnavailable(classified.sanitizedReason, classified.errorCode);
        return res.status(503).json({
          error: classified.sanitizedReason,
          errorCode: classified.errorCode,
          retryable: true,
        });
      }
      next(err);
    }
  };
}

class DatabaseUnavailableError extends Error {
  status = 503;
  errorCode: DbErrorCode;
  constructor(message: string, errorCode: DbErrorCode) {
    super(message);
    this.errorCode = errorCode;
  }
}

async function withAutoReconnect<T>(
  context: string,
  operation: (prisma: PrismaClient) => Promise<T>,
): Promise<T> {
  let prisma = getPrismaClient();
  if (!prisma || !isDatabaseReady()) {
    const recovered = await ensureDatabaseInitialized(true);
    prisma = getPrismaClient();
    if (!recovered || !prisma || !isDatabaseReady()) {
      throw new DatabaseUnavailableError(getDatabaseStatusReason(), getDatabaseErrorCode());
    }
  }

  try {
    return await operation(prisma);
  } catch (err) {
    if (!isPrismaConnectionOrSchemaError(err)) {
      throw err;
    }

    const classified = classifyPrismaError(err);
    markDatabaseUnavailable(classified.sanitizedReason, classified.errorCode);
    console.warn(`[Database] ${context} transient error (${classified.errorCode}); retrying once...`);

    const reconnected = await ensureDatabaseInitialized(true);
    const retryPrisma = getPrismaClient();
    if (!reconnected || !retryPrisma || !isDatabaseReady()) {
      throw new DatabaseUnavailableError(getDatabaseStatusReason(), getDatabaseErrorCode());
    }

    try {
      return await operation(retryPrisma);
    } catch (retryErr) {
      if (isPrismaConnectionOrSchemaError(retryErr)) {
        const retryClassified = classifyPrismaError(retryErr);
        markDatabaseUnavailable(retryClassified.sanitizedReason, retryClassified.errorCode);
        throw new DatabaseUnavailableError(
          retryClassified.sanitizedReason,
          retryClassified.errorCode,
        );
      }
      throw retryErr;
    }
  }
}

function handleDbError(context: string, err: unknown): void {
  if (err instanceof DatabaseUnavailableError) {
    markDatabaseUnavailable(err.message, err.errorCode);
    console.warn(`[Database] ${context} unavailable (${err.errorCode}): ${err.message}`);
    return;
  }
  const classified = classifyPrismaError(err);
  if (classified.isConnectionOrSchema) {
    markDatabaseUnavailable(classified.sanitizedReason, classified.errorCode);
    console.warn(`[Database] ${context} connection/schema error (${classified.errorCode})`);
    return;
  }
  console.error(`[Database] ${context} error:`, err instanceof Error ? err.message : err);
}

function sendFallbackHeaders(res: Response): void {
  res.setHeader('X-Data-Source', 'fallback');
  res.setHeader('X-DB-Reason', encodeURIComponent(getDatabaseStatusReason()));
  res.setHeader('X-DB-Error-Code', getDatabaseErrorCode());
}

function sendDatabaseHeaders(res: Response): void {
  res.setHeader('X-Data-Source', 'database');
}

// --- Input Sanitization & Validation Helpers ---

class ValidationError extends Error {
  status = 400;
}

function sanitizeId(raw: unknown, fieldLabel = 'ID'): string {
  if (typeof raw !== 'string') {
    throw new ValidationError(`${fieldLabel} tidak valid.`);
  }
  const clean = raw.trim();
  if (!clean || clean === 'undefined' || clean === 'null' || clean.length > 120) {
    throw new ValidationError(`${fieldLabel} wajib diisi dan maksimal 120 karakter.`);
  }
  return clean;
}

function requireNonEmptyText(raw: unknown, fieldLabel: string, minLen = 1, maxLen = 5000): string {
  if (typeof raw !== 'string') {
    throw new ValidationError(`${fieldLabel} wajib diisi.`);
  }
  const clean = raw.trim();
  if (clean.length < minLen) {
    throw new ValidationError(`${fieldLabel} minimal ${minLen} karakter.`);
  }
  return clean.slice(0, maxLen);
}

function requireNonNegativeNumber(raw: unknown, fieldLabel: string, fallback = 0): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    throw new ValidationError(`${fieldLabel} harus berupa angka bernilai 0 atau lebih.`);
  }
  return num;
}

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

const VALID_UNIT_STATUSES: UnitStatus[] = ['Tersedia', 'Terbatas', 'Terjual'];
const VALID_GALLERY_CATEGORIES: GalleryCategory[] = [
  'Eksterior',
  'Interior',
  'Fasilitas',
  'Progres',
];
const VALID_ARTICLE_CATEGORIES: ArticleCategory[] = [
  'Pembaruan Proyek',
  'Edukasi Properti',
  'Tips KPR & Legalitas',
];
const VALID_FAQ_CATEGORIES: FaqCategory[] = [
  'Simulasi KPR',
  'Booking Fee',
  'Kunjungan Lokasi',
];
const VALID_FAQ_CTAS: FaqCtaType[] = ['none', 'kpr', 'tour360', 'kontak'];
const VALID_MAP_CATEGORIES: MapCategory[] = [
  'Klaster',
  'Transportasi',
  'Kesehatan',
  'Pendidikan',
  'Komersial',
];
const VALID_MAP_LAYERS: MapLayer[] = ['regional', 'masterplan'];
const VALID_INQUIRY_STATUSES: InquiryStatus[] = ['Baru', 'Dihubungi', 'Jadwal Survei', 'Selesai'];

function sanitizeHotspots(rawHotspots: unknown): TourHotspot[] {
  if (!Array.isArray(rawHotspots)) return [];
  const results: TourHotspot[] = [];
  for (let i = 0; i < rawHotspots.length && results.length < 24; i++) {
    const h = rawHotspots[i] as Record<string, unknown> | null;
    if (!h || typeof h !== 'object') continue;
    const label = typeof h.label === 'string' ? h.label.trim() : '';
    const targetRoomId = typeof h.targetRoomId === 'string' ? h.targetRoomId.trim() : '';
    if (!label || !targetRoomId) continue;
    const id =
      typeof h.id === 'string' && h.id.trim()
        ? h.id.trim().slice(0, 80)
        : `hs-${Date.now()}-${i}`;
    results.push({
      id,
      label: label.slice(0, 80),
      targetRoomId: targetRoomId.slice(0, 80),
      yawDeg: Math.round(clampNumber(h.yawDeg, -180, 180, 0)),
      pitchDeg: Math.round(clampNumber(h.pitchDeg, -60, 60, -8)),
    });
  }
  return results;
}

function sanitizeVirtualTourRooms(rawRooms: unknown): VirtualTourRoom[] {
  if (!Array.isArray(rawRooms)) return [];
  const rooms: VirtualTourRoom[] = [];
  for (let i = 0; i < rawRooms.length && rooms.length < 24; i++) {
    const r = rawRooms[i] as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') continue;
    const roomId =
      typeof r.roomId === 'string' && r.roomId.trim()
        ? r.roomId.trim().slice(0, 80)
        : `room-${Date.now()}-${i}`;
    const roomName =
      typeof r.roomName === 'string' && r.roomName.trim()
        ? r.roomName.trim().slice(0, 100)
        : `Ruangan ${rooms.length + 1}`;
    const panoramaUrl = typeof r.panoramaUrl === 'string' ? r.panoramaUrl.trim() : '';
    const description = typeof r.description === 'string' ? r.description.trim() : '';
    rooms.push({
      roomId,
      roomName,
      panoramaUrl,
      description,
      initialYawDeg: Math.round(clampNumber(r.initialYawDeg, -180, 180, 0)),
      hotspots: sanitizeHotspots(r.hotspots),
    });
  }
  const validRoomIds = new Set(rooms.map((r) => r.roomId));
  return rooms.map((room) => ({
    ...room,
    hotspots: room.hotspots.filter(
      (hs) => validRoomIds.has(hs.targetRoomId) && hs.targetRoomId !== room.roomId,
    ),
  }));
}

function validateAndNormalizeUnitPayload(body: unknown, overrideId?: string) {
  const d = (body ?? {}) as Record<string, unknown>;
  const id = sanitizeId(overrideId ?? d.id, 'ID Unit');
  const name = requireNonEmptyText(d.name, 'Nama Unit', 2, 160);
  const cluster = requireNonEmptyText(d.cluster, 'Klaster', 2, 120);
  const typeLabel = requireNonEmptyText(d.typeLabel, 'Label Tipe', 2, 120);
  const heroImage = requireNonEmptyText(d.heroImage, 'Foto Utama Unit', 1, 2_000_000);
  const status = VALID_UNIT_STATUSES.includes(d.status as UnitStatus)
    ? (d.status as UnitStatus)
    : 'Tersedia';

  const galleryImages = Array.isArray(d.galleryImages)
    ? d.galleryImages
        .map((x) => (typeof x === 'string' ? x.trim() : ''))
        .filter((x) => x.length > 0)
        .slice(0, 16)
    : [];

  const highlights = Array.isArray(d.highlights)
    ? d.highlights
        .map((x) => (typeof x === 'string' ? x.trim() : ''))
        .filter((x) => x.length > 0)
        .slice(0, 24)
    : [];

  return {
    id,
    data: {
      name,
      cluster,
      typeLabel,
      priceIdr: Math.round(requireNonNegativeNumber(d.priceIdr, 'Harga Unit', 0)),
      landAreaSqm: requireNonNegativeNumber(d.landAreaSqm, 'Luas Tanah', 0),
      buildingAreaSqm: requireNonNegativeNumber(d.buildingAreaSqm, 'Luas Bangunan', 0),
      bedrooms: Math.round(requireNonNegativeNumber(d.bedrooms, 'Kamar Tidur', 0)),
      bathrooms: Math.round(requireNonNegativeNumber(d.bathrooms, 'Kamar Mandi', 0)),
      carports: Math.round(requireNonNegativeNumber(d.carports, 'Kapasitas Carport', 0)),
      status,
      heroImage,
      galleryImages,
      description: typeof d.description === 'string' ? d.description.trim() : '',
      highlights,
      virtualTourRooms: sanitizeVirtualTourRooms(d.virtualTourRooms) as unknown as object,
      featured: Boolean(d.featured),
    },
  };
}

function validateAndNormalizeGalleryPayload(body: unknown, overrideId?: string) {
  const d = (body ?? {}) as Record<string, unknown>;
  const id = sanitizeId(overrideId ?? d.id, 'ID Galeri');
  const title = requireNonEmptyText(d.title, 'Judul Foto', 2, 160);
  const caption = requireNonEmptyText(d.caption, 'Keterangan Foto', 2, 600);
  const imageUrl = requireNonEmptyText(d.imageUrl, 'URL Foto Galeri', 1, 2_000_000);
  const category = VALID_GALLERY_CATEGORIES.includes(d.category as GalleryCategory)
    ? (d.category as GalleryCategory)
    : 'Eksterior';

  return {
    id,
    data: {
      title,
      category,
      imageUrl,
      caption,
      unitRefId: typeof d.unitRefId === 'string' && d.unitRefId.trim() ? d.unitRefId.trim() : null,
      order: Math.round(requireNonNegativeNumber(d.order, 'Urutan Tampil', 0)),
    },
  };
}

function validateAndNormalizeArticlePayload(body: unknown, overrideId?: string) {
  const d = (body ?? {}) as Record<string, unknown>;
  const id = sanitizeId(overrideId ?? d.id, 'ID Artikel');
  const title = requireNonEmptyText(d.title, 'Judul Artikel', 4, 220);
  const excerpt = requireNonEmptyText(d.excerpt, 'Ringkasan Artikel', 10, 800);
  const content = requireNonEmptyText(d.content, 'Isi Artikel', 20, 40_000);
  const coverImage = requireNonEmptyText(d.coverImage, 'Gambar Sampul Artikel', 1, 2_000_000);
  const authorName =
    typeof d.authorName === 'string' && d.authorName.trim()
      ? d.authorName.trim().slice(0, 100)
      : 'Tim Editorial';
  const category = VALID_ARTICLE_CATEGORIES.includes(d.category as ArticleCategory)
    ? (d.category as ArticleCategory)
    : 'Pembaruan Proyek';

  let parsedPublishedAt: Date | undefined;
  if (typeof d.publishedAt === 'string' || typeof d.publishedAt === 'number') {
    const dt = new Date(d.publishedAt);
    if (!Number.isNaN(dt.getTime())) {
      parsedPublishedAt = dt;
    }
  }

  return {
    id,
    data: {
      title,
      category,
      excerpt,
      content,
      coverImage,
      authorName,
      readTimeMinutes: Math.round(clampNumber(d.readTimeMinutes, 1, 120, 3)),
      published: Boolean(d.published),
      ...(parsedPublishedAt ? { publishedAt: parsedPublishedAt } : {}),
    },
  };
}

function validateAndNormalizeFaqPayload(body: unknown, overrideId?: string) {
  const d = (body ?? {}) as Record<string, unknown>;
  const id = sanitizeId(overrideId ?? d.id, 'ID FAQ');
  const question = requireNonEmptyText(d.question, 'Pertanyaan FAQ', 6, 400);
  const answer = requireNonEmptyText(d.answer, 'Jawaban FAQ', 15, 5000);
  const category = VALID_FAQ_CATEGORIES.includes(d.category as FaqCategory)
    ? (d.category as FaqCategory)
    : 'Simulasi KPR';
  const ctaType = VALID_FAQ_CTAS.includes(d.ctaType as FaqCtaType)
    ? (d.ctaType as FaqCtaType)
    : 'none';
  const ctaLabel =
    ctaType !== 'none' && typeof d.ctaLabel === 'string' && d.ctaLabel.trim()
      ? d.ctaLabel.trim().slice(0, 80)
      : null;

  return {
    id,
    data: {
      question,
      answer,
      category,
      ctaType,
      ctaLabel,
      order: Math.round(clampNumber(d.order, 1, 999, 1)),
      published: Boolean(d.published),
    },
  };
}

function validateAndNormalizeMapPointPayload(body: unknown, overrideId?: string) {
  const d = (body ?? {}) as Record<string, unknown>;
  const id = sanitizeId(overrideId ?? d.id, 'ID Titik Peta');
  const name = requireNonEmptyText(d.name, 'Nama Lokasi', 2, 160);
  const description = requireNonEmptyText(d.description, 'Deskripsi Lokasi', 2, 600);
  const distanceLabel =
    typeof d.distanceLabel === 'string' && d.distanceLabel.trim()
      ? d.distanceLabel.trim().slice(0, 60)
      : '1,0 km';
  const category = VALID_MAP_CATEGORIES.includes(d.category as MapCategory)
    ? (d.category as MapCategory)
    : 'Klaster';
  const mapLayer = VALID_MAP_LAYERS.includes(d.mapLayer as MapLayer)
    ? (d.mapLayer as MapLayer)
    : 'regional';

  return {
    id,
    data: {
      name,
      category,
      mapLayer,
      xPercent: Math.round(clampNumber(d.xPercent, 0, 100, 50) * 10) / 10,
      yPercent: Math.round(clampNumber(d.yPercent, 0, 100, 50) * 10) / 10,
      distanceLabel,
      travelMinutes: Math.round(clampNumber(d.travelMinutes, 0, 240, 5)),
      description,
    },
  };
}

function validateAndNormalizeSettingsPayload(body: unknown) {
  const d = (body ?? {}) as Record<string, unknown>;
  const developerName = requireNonEmptyText(
    d.developerName ?? DEFAULT_SITE_SETTINGS.developerName,
    'Nama Pengembang',
    2,
    140,
  );
  const contactEmail = requireNonEmptyText(
    d.contactEmail ?? DEFAULT_SITE_SETTINGS.contactEmail,
    'Email Resmi',
    4,
    140,
  );
  if (!contactEmail.includes('@')) {
    throw new ValidationError('Format email resmi tidak valid.');
  }

  const rawPrimaryWa = String(d.whatsappNumber ?? DEFAULT_SITE_SETTINGS.whatsappNumber);
  const normalizedPrimaryWa = normalizeWhatsAppNumber(rawPrimaryWa);
  if (!/^[0-9]{8,20}$/.test(normalizedPrimaryWa)) {
    throw new ValidationError('Nomor WhatsApp utama harus terdiri dari 8 hingga 20 digit angka.');
  }

  const rawContacts = Array.isArray(d.marketingContacts) ? d.marketingContacts : [];
  if (rawContacts.length > MAX_MARKETING_CONTACTS) {
    throw new ValidationError(`Maksimal ${MAX_MARKETING_CONTACTS} kontak marketing.`);
  }
  const normalizedContacts: MarketingContact[] = rawContacts.map((entry, idx) => {
    const c = (entry ?? {}) as Record<string, unknown>;
    const name = typeof c.name === 'string' ? c.name.trim() : '';
    if (name.length < 2) {
      throw new ValidationError(`Nama marketing #${idx + 1} minimal 2 karakter.`);
    }
    const wa = normalizeWhatsAppNumber(typeof c.whatsappNumber === 'string' ? c.whatsappNumber : '');
    if (!/^[0-9]{8,20}$/.test(wa)) {
      throw new ValidationError(`Nomor WhatsApp untuk "${name}" tidak valid.`);
    }
    const rawPhotoUrl = typeof c.photoUrl === 'string' ? c.photoUrl.trim() : '';
    if (rawPhotoUrl) {
      if (rawPhotoUrl.length > MAX_IMAGE_STRING_LENGTH) {
        throw new ValidationError(
          `Ukuran foto profil untuk "${name}" melebihi batas maksimal.`,
        );
      }
      if (!isSafeImageSrc(rawPhotoUrl)) {
        throw new ValidationError(
          `Format URL foto untuk "${name}" tidak valid. Gunakan tautan https://, jalur lokal, atau unggahan gambar JPG/PNG/WebP.`,
        );
      }
    }
    const id =
      typeof c.id === 'string' && c.id.trim()
        ? c.id.trim().slice(0, 80)
        : `mkt-${Date.now()}-${idx}`;
    return {
      id,
      name: name.slice(0, 100),
      whatsappNumber: wa,
      ...(rawPhotoUrl ? { photoUrl: rawPhotoUrl } : {}),
    };
  });

  const normalizedKpr = normalizeKprSettings(
    d.kprSettings as Partial<KprSettings> | null | undefined,
  );

  return {
    developerName,
    logoUrl: typeof d.logoUrl === 'string' && d.logoUrl.trim() ? d.logoUrl.trim() : null,
    tagline: String(d.tagline ?? DEFAULT_SITE_SETTINGS.tagline).trim().slice(0, 200),
    heroHeadline: String(d.heroHeadline ?? DEFAULT_SITE_SETTINGS.heroHeadline).trim().slice(0, 300),
    heroSubheadline: String(d.heroSubheadline ?? DEFAULT_SITE_SETTINGS.heroSubheadline)
      .trim()
      .slice(0, 600),
    officeAddress: String(d.officeAddress ?? DEFAULT_SITE_SETTINGS.officeAddress)
      .trim()
      .slice(0, 300),
    whatsappNumber: normalizedPrimaryWa,
    marketingContacts: normalizedContacts as unknown as object,
    kprSettings: normalizedKpr as unknown as object,
    contactEmail,
    operatingHours: String(d.operatingHours ?? DEFAULT_SITE_SETTINGS.operatingHours)
      .trim()
      .slice(0, 160),
    mapsExternalUrl: String(d.mapsExternalUrl ?? DEFAULT_SITE_SETTINGS.mapsExternalUrl)
      .trim()
      .slice(0, 500),
    unitsDeliveredLabel: String(d.unitsDeliveredLabel ?? DEFAULT_SITE_SETTINGS.unitsDeliveredLabel)
      .trim()
      .slice(0, 120),
    masterplanAreaLabel: String(d.masterplanAreaLabel ?? DEFAULT_SITE_SETTINGS.masterplanAreaLabel)
      .trim()
      .slice(0, 120),
    greenSpaceLabel: String(d.greenSpaceLabel ?? DEFAULT_SITE_SETTINGS.greenSpaceLabel)
      .trim()
      .slice(0, 120),
    showUnitAvailability:
      d.showUnitAvailability !== undefined ? Boolean(d.showUnitAvailability) : true,
    initialSeedDone: true,
  };
}

export async function seedDatabaseIfNeeded(forceCollections = false): Promise<number> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    const prisma = getPrismaClient();
    if (!prisma || !isDatabaseReady()) return 0;

    let seededCount = 0;

    try {
      const existingSettings = await prisma.siteSettings.findUnique({
        where: { id: 'siteConfig' },
      });

      let shouldSeedCollections = !existingSettings || forceCollections;

      if (existingSettings && !existingSettings.initialSeedDone && !forceCollections) {
        const totalExisting =
          (await prisma.unit.count()) +
          (await prisma.galleryItem.count()) +
          (await prisma.article.count()) +
          (await prisma.faqItem.count()) +
          (await prisma.mapPoint.count());
        if (totalExisting > 0) {
          await prisma.siteSettings.update({
            where: { id: 'siteConfig' },
            data: { initialSeedDone: true },
          });
          shouldSeedCollections = false;
        } else {
          shouldSeedCollections = true;
        }
      }

      if (shouldSeedCollections) {
        const unitCount = await prisma.unit.count();
        if (unitCount === 0) {
          const result = await prisma.unit.createMany({
            data: DEFAULT_UNITS.map((u) => ({
              id: u.id,
              name: u.name,
              cluster: u.cluster,
              typeLabel: u.typeLabel,
              priceIdr: u.priceIdr,
              landAreaSqm: u.landAreaSqm,
              buildingAreaSqm: u.buildingAreaSqm,
              bedrooms: u.bedrooms,
              bathrooms: u.bathrooms,
              carports: u.carports,
              status: u.status,
              heroImage: u.heroImage,
              galleryImages: u.galleryImages,
              description: (u.description || '').trim(),
              highlights: u.highlights,
              virtualTourRooms: u.virtualTourRooms as unknown as object,
              featured: u.featured,
            })),
            skipDuplicates: true,
          });
          seededCount += result.count;
        }

        const galleryCount = await prisma.galleryItem.count();
        if (galleryCount === 0) {
          const result = await prisma.galleryItem.createMany({
            data: DEFAULT_GALLERY_ITEMS.map((g) => ({
              id: g.id,
              title: g.title,
              category: g.category,
              imageUrl: g.imageUrl,
              caption: g.caption,
              unitRefId: g.unitRefId || null,
              order: g.order,
            })),
            skipDuplicates: true,
          });
          seededCount += result.count;
        }

        const articleCount = await prisma.article.count();
        if (articleCount === 0) {
          const result = await prisma.article.createMany({
            data: DEFAULT_ARTICLES.map((a) => ({
              id: a.id,
              title: a.title,
              category: a.category,
              excerpt: a.excerpt,
              content: a.content,
              coverImage: a.coverImage,
              authorName: a.authorName,
              readTimeMinutes: a.readTimeMinutes,
              published: a.published,
            })),
            skipDuplicates: true,
          });
          seededCount += result.count;
        }

        const faqCount = await prisma.faqItem.count();
        if (faqCount === 0) {
          const result = await prisma.faqItem.createMany({
            data: DEFAULT_FAQS.map((f) => ({
              id: f.id,
              question: f.question,
              answer: f.answer,
              category: f.category,
              ctaType: f.ctaType,
              ctaLabel: f.ctaLabel || null,
              order: f.order,
              published: f.published,
            })),
            skipDuplicates: true,
          });
          seededCount += result.count;
        }

        const mapPointCount = await prisma.mapPoint.count();
        if (mapPointCount === 0) {
          const result = await prisma.mapPoint.createMany({
            data: DEFAULT_MAP_POINTS.map((m) => ({
              id: m.id,
              name: m.name,
              category: m.category,
              mapLayer: m.mapLayer,
              xPercent: m.xPercent,
              yPercent: m.yPercent,
              distanceLabel: m.distanceLabel,
              travelMinutes: m.travelMinutes,
              description: m.description,
            })),
            skipDuplicates: true,
          });
          seededCount += result.count;
        }
      }

      if (!existingSettings) {
        const settingsData = {
          id: 'siteConfig',
          developerName: DEFAULT_SITE_SETTINGS.developerName,
          logoUrl: DEFAULT_SITE_SETTINGS.logoUrl || null,
          tagline: DEFAULT_SITE_SETTINGS.tagline,
          heroHeadline: DEFAULT_SITE_SETTINGS.heroHeadline,
          heroSubheadline: DEFAULT_SITE_SETTINGS.heroSubheadline,
          officeAddress: DEFAULT_SITE_SETTINGS.officeAddress,
          whatsappNumber: DEFAULT_SITE_SETTINGS.whatsappNumber,
          marketingContacts: (DEFAULT_SITE_SETTINGS.marketingContacts ?? []) as unknown as object,
          kprSettings: normalizeKprSettings(DEFAULT_SITE_SETTINGS.kprSettings) as unknown as object,
          showUnitAvailability: DEFAULT_SITE_SETTINGS.showUnitAvailability !== false,
          contactEmail: DEFAULT_SITE_SETTINGS.contactEmail,
          operatingHours: DEFAULT_SITE_SETTINGS.operatingHours,
          mapsExternalUrl: DEFAULT_SITE_SETTINGS.mapsExternalUrl,
          unitsDeliveredLabel: DEFAULT_SITE_SETTINGS.unitsDeliveredLabel,
          masterplanAreaLabel: DEFAULT_SITE_SETTINGS.masterplanAreaLabel,
          greenSpaceLabel: DEFAULT_SITE_SETTINGS.greenSpaceLabel,
          initialSeedDone: true,
        };
        await prisma.siteSettings.upsert({
          where: { id: 'siteConfig' },
          update: {},
          create: settingsData,
        });
        seededCount++;
      } else if (!existingSettings.initialSeedDone && shouldSeedCollections) {
        await prisma.siteSettings.update({
          where: { id: 'siteConfig' },
          data: { initialSeedDone: true },
        });
      }

      const initialAdminPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim();
      if (initialAdminPassword) {
        const adminEmail = 'admin-mkn@gmail.com';
        const existingAdmin = await prisma.user.findUnique({
          where: { email: adminEmail },
        });
        if (!existingAdmin) {
          const passwordHash = await bcrypt.hash(initialAdminPassword, 10);
          await prisma.user.create({
            data: {
              email: adminEmail,
              passwordHash,
              displayName: 'Admin Utama Kemala Nawasena',
              role: 'admin',
              status: 'aktif',
              department: 'Manajemen Utama',
            },
          });
          seededCount++;
          console.log('[Database] Seeded primary admin user from ADMIN_INITIAL_PASSWORD.');
        }
      }

      if (seededCount > 0) {
        console.log(`[Database] Seeded ${seededCount} initial records.`);
      }
      return seededCount;
    } catch (err) {
      const classified = classifyPrismaError(err);
      if (classified.errorCode === 'DB_SCHEMA_MISMATCH') {
        console.warn(
          '[Database] Schema mismatch detected during seedDatabaseIfNeeded. Attempting automatic schema repair...',
        );
        try {
          resetSchemaVerification();
          await ensurePostgresSchemaTables(prisma, true);
          const recoveredSettings = await prisma.siteSettings.findUnique({
            where: { id: 'siteConfig' },
          });
          if (!recoveredSettings) {
            await prisma.siteSettings.upsert({
              where: { id: 'siteConfig' },
              update: {},
              create: {
                id: 'siteConfig',
                developerName: DEFAULT_SITE_SETTINGS.developerName,
                logoUrl: DEFAULT_SITE_SETTINGS.logoUrl || null,
                tagline: DEFAULT_SITE_SETTINGS.tagline,
                heroHeadline: DEFAULT_SITE_SETTINGS.heroHeadline,
                heroSubheadline: DEFAULT_SITE_SETTINGS.heroSubheadline,
                officeAddress: DEFAULT_SITE_SETTINGS.officeAddress,
                whatsappNumber: DEFAULT_SITE_SETTINGS.whatsappNumber,
                marketingContacts: (DEFAULT_SITE_SETTINGS.marketingContacts ?? []) as unknown as object,
                kprSettings: normalizeKprSettings(DEFAULT_SITE_SETTINGS.kprSettings) as unknown as object,
                showUnitAvailability: DEFAULT_SITE_SETTINGS.showUnitAvailability !== false,
                contactEmail: DEFAULT_SITE_SETTINGS.contactEmail,
                operatingHours: DEFAULT_SITE_SETTINGS.operatingHours,
                mapsExternalUrl: DEFAULT_SITE_SETTINGS.mapsExternalUrl,
                unitsDeliveredLabel: DEFAULT_SITE_SETTINGS.unitsDeliveredLabel,
                masterplanAreaLabel: DEFAULT_SITE_SETTINGS.masterplanAreaLabel,
                greenSpaceLabel: DEFAULT_SITE_SETTINGS.greenSpaceLabel,
                initialSeedDone: true,
              },
            });
            console.log('[Database] Seeded default SiteSettings after schema recovery.');
            return 1;
          }
          console.log('[Database] Schema successfully repaired and verified.');
          return 0;
        } catch (repairErr) {
          console.error('[Database] Automatic schema repair failed:', repairErr);
        }
      }
      handleDbError('seedDatabaseIfNeeded', err);
      return 0;
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}

export async function ensureDatabaseInitialized(forceRetry = false): Promise<boolean> {
  if (isDatabaseReady() && !forceRetry) {
    return true;
  }

  if (dbInitPromise) {
    return dbInitPromise;
  }

  const now = Date.now();
  if (!forceRetry && lastDbInitAttemptAt > 0 && now - lastDbInitAttemptAt < DB_INIT_RETRY_COOLDOWN_MS) {
    return isDatabaseReady();
  }

  lastDbInitAttemptAt = now;
  dbInitPromise = (async () => {
    try {
      const connected = await connectDatabase(forceRetry);
      if (connected) {
        await seedDatabaseIfNeeded();
      }
      return connected;
    } finally {
      dbInitPromise = null;
    }
  })();

  return dbInitPromise;
}

function handleMutationError(res: Response, context: string, err: unknown, fallbackMsg: string) {
  if (err instanceof ValidationError) {
    return res.status(400).json({ error: err.message, errorCode: 'VALIDATION_ERROR' });
  }
  if (isPrismaNotFoundError(err)) {
    return res.status(404).json({
      error: 'Data tidak ditemukan di database (mungkin sudah dihapus).',
      errorCode: 'NOT_FOUND',
    });
  }
  if (err instanceof DatabaseUnavailableError) {
    return res.status(503).json({
      error: err.message,
      errorCode: err.errorCode,
      retryable: true,
    });
  }
  if (isPrismaConnectionOrSchemaError(err)) {
    const classified = classifyPrismaError(err);
    markDatabaseUnavailable(classified.sanitizedReason, classified.errorCode);
    return res.status(503).json({
      error: `${classified.sanitizedReason} Perubahan gagal disimpan.`,
      errorCode: classified.errorCode,
      retryable: true,
    });
  }
  console.error(`[API] ${context} error:`, err);
  return res.status(500).json({ error: fallbackMsg, errorCode: 'INTERNAL_ERROR' });
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    try {
      await ensureDatabaseInitialized();
      next();
    } catch (err) {
      next(err);
    }
  });

  // Health & Database Status (supports ?retry=1 to bypass cooldown)
  app.get('/api/health', async (req: Request, res: Response) => {
    const forceRetry = req.query.retry === '1' || req.query.retry === 'true';
    if (forceRetry || !isDatabaseReady()) {
      await ensureDatabaseInitialized(forceRetry);
    }
    const ready = isDatabaseReady();
    const errorCode = ready ? 'OK' : getDatabaseErrorCode();
    res.status(ready ? 200 : 503).json({
      ok: ready,
      dbReady: ready,
      status: ready ? 'connected' : 'error',
      errorCode,
      reason: ready ? undefined : getDatabaseStatusReason(),
    });
  });

  // --- Auth Endpoints ---
  app.get('/api/auth/status', async (_req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (prisma && isDatabaseReady()) {
        const adminCount = await prisma.user.count({ where: { role: 'admin' } });
        return res.json({
          dbReady: true,
          needsInitialSetup: adminCount === 0,
        });
      }
      return res.json({
        dbReady: false,
        needsInitialSetup: fallbackAdmin === null && !process.env.ADMIN_INITIAL_PASSWORD?.trim(),
        reason: getDatabaseStatusReason(),
      });
    } catch (err) {
      handleDbError('auth/status', err);
      return res.json({
        dbReady: false,
        needsInitialSetup: fallbackAdmin === null && !process.env.ADMIN_INITIAL_PASSWORD?.trim(),
        reason: getDatabaseStatusReason(),
      });
    }
  });

  app.post('/api/auth/setup', async (req: Request, res: Response) => {
    try {
      const { email, password, displayName } = req.body ?? {};
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
      const cleanPassword = typeof password === 'string' ? password : '';

      if (!normalizedEmail.includes('@') || cleanName.length < 2 || cleanPassword.length < 8) {
        return res.status(400).json({
          error: 'Masukkan email valid, nama minimal 2 karakter, dan kata sandi minimal 8 karakter.',
        });
      }

      const passwordHash = await bcrypt.hash(cleanPassword, 10);
      const prisma = getPrismaClient();

      if (prisma && isDatabaseReady()) {
        const existingAdmins = await prisma.user.count({ where: { role: 'admin' } });
        if (existingAdmins > 0) {
          return res.status(409).json({
            error: 'Akun administrator sudah dikonfigurasi. Silakan masuk dengan akun terdaftar.',
          });
        }

        const created = await prisma.user.create({
          data: {
            email: normalizedEmail,
            passwordHash,
            displayName: cleanName,
            role: 'admin',
            status: 'aktif',
            department: 'Manajemen Utama',
          },
        });

        const profile = {
          uid: created.uid,
          email: created.email,
          displayName: created.displayName,
          role: 'admin' as const,
          status: 'aktif' as const,
          department: created.department ?? 'Manajemen Utama',
        };
        const token = signAuthToken(profile);
        setSessionCookie(req, res, token);
        return res.json({ user: profile, token });
      }

      if (fallbackAdmin || process.env.ADMIN_INITIAL_PASSWORD?.trim()) {
        return res.status(409).json({
          error: 'Akun administrator sudah dikonfigurasi.',
        });
      }

      fallbackAdmin = {
        uid: `admin-${Date.now()}`,
        email: normalizedEmail,
        passwordHash,
        displayName: cleanName,
        role: 'admin',
        status: 'aktif',
        department: 'Manajemen Utama',
        createdAt: new Date().toISOString(),
      };

      const profile = {
        uid: fallbackAdmin.uid,
        email: fallbackAdmin.email,
        displayName: fallbackAdmin.displayName,
        role: fallbackAdmin.role,
        status: fallbackAdmin.status,
        department: fallbackAdmin.department,
      };
      const token = signAuthToken(profile);
      setSessionCookie(req, res, token);
      return res.json({ user: profile, token });
    } catch (err) {
      return handleMutationError(
        res,
        'POST /api/auth/setup',
        err,
        'Gagal menyiapkan akun administrator awal.',
      );
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body ?? {};
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      if (!normalizedEmail || !rawPassword) {
        return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      }

      const prisma = getPrismaClient();
      if (prisma && isDatabaseReady()) {
        const user = await prisma.user.findUnique({
          where: { email: normalizedEmail },
        });
        if (!user || !user.passwordHash) {
          return res.status(401).json({ error: 'Email atau kata sandi tidak valid.' });
        }
        const match = await bcrypt.compare(rawPassword, user.passwordHash);
        if (!match) {
          return res.status(401).json({ error: 'Email atau kata sandi tidak valid.' });
        }
        if (user.status !== 'aktif') {
          return res.status(403).json({ error: 'Akun Anda berstatus nonaktif.' });
        }
        const profile = {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          role: user.role as 'admin' | 'staf' | 'pengguna',
          status: user.status as 'aktif' | 'nonaktif',
          department: user.department ?? undefined,
        };
        const token = signAuthToken(profile);
        setSessionCookie(req, res, token);
        return res.json({ user: profile, token });
      }

      const envAdminPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
      if (envAdminPass && normalizedEmail === 'admin-mkn@gmail.com' && rawPassword === envAdminPass) {
        const profile = {
          uid: 'env-admin',
          email: 'admin-mkn@gmail.com',
          displayName: 'Admin Utama Kemala Nawasena',
          role: 'admin' as const,
          status: 'aktif' as const,
          department: 'Manajemen Utama',
        };
        const token = signAuthToken(profile);
        setSessionCookie(req, res, token);
        return res.json({ user: profile, token });
      }

      if (fallbackAdmin && fallbackAdmin.email === normalizedEmail) {
        const match = await bcrypt.compare(rawPassword, fallbackAdmin.passwordHash);
        if (match) {
          const profile = {
            uid: fallbackAdmin.uid,
            email: fallbackAdmin.email,
            displayName: fallbackAdmin.displayName,
            role: fallbackAdmin.role,
            status: fallbackAdmin.status,
            department: fallbackAdmin.department,
          };
          const token = signAuthToken(profile);
          setSessionCookie(req, res, token);
          return res.json({ user: profile, token });
        }
      }

      return res.status(401).json({ error: 'Email atau kata sandi tidak valid.' });
    } catch (err) {
      return handleMutationError(res, 'POST /api/auth/login', err, 'Terjadi kesalahan saat masuk.');
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    return res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuth(), async (req: AuthRequest, res: Response) => {
    const authUser = req.authUser!;
    if (authUser.uid !== 'env-admin') {
      try {
        const user = await withAutoReconnect('GET /api/auth/me', (prisma) =>
          prisma.user.findUnique({ where: { uid: authUser.uid } }),
        );
        if (!user || user.status !== 'aktif') {
          clearSessionCookie(req, res);
          return res.status(401).json({
            error: 'Akun tidak ditemukan atau nonaktif.',
            errorCode: 'SESSION_EXPIRED',
          });
        }
        return res.json({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          role: user.role,
          status: user.status,
          department: user.department,
        });
      } catch (err) {
        handleDbError('GET /api/auth/me', err);
      }
    }
    return res.json({
      uid: authUser.uid,
      email: authUser.email,
      displayName: authUser.displayName,
      role: authUser.role,
      status: 'aktif',
    });
  });

  app.post('/api/auth/register', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({
          error: 'Database NeonDB belum terhubung. Konfigurasikan DATABASE_URL terlebih dahulu.',
        });
      }
      const { email, password, displayName, role, department, status } = req.body ?? {};
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
      const rawPassword = typeof password === 'string' ? password : '';
      if (!normalizedEmail.includes('@') || cleanName.length < 2 || rawPassword.length < 6) {
        return res.status(400).json({ error: 'Data pendaftaran pengguna tidak lengkap.' });
      }
      const existing = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });
      if (existing) {
        return res.status(409).json({ error: 'Email sudah terdaftar.' });
      }
      const passwordHash = await bcrypt.hash(rawPassword, 10);
      const newUser = await prisma.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          displayName: cleanName,
          role: role === 'admin' || role === 'staf' || role === 'pengguna' ? role : 'pengguna',
          status: status === 'nonaktif' ? 'nonaktif' : 'aktif',
          department:
            typeof department === 'string' && department.trim() ? department.trim() : 'Umum',
        },
      });
      return res.json({
        uid: newUser.uid,
        email: newUser.email,
        displayName: newUser.displayName,
        role: newUser.role,
        status: newUser.status,
        department: newUser.department,
        createdAt: newUser.createdAt,
      });
    } catch (err) {
      return handleMutationError(
        res,
        'POST /api/auth/register',
        err,
        'Gagal mendaftarkan pengguna.',
      );
    }
  });

  // --- Units API ---
  app.get('/api/units', async (_req: Request, res: Response) => {
    try {
      const units = await withAutoReconnect('GET /api/units', (prisma) =>
        prisma.unit.findMany({
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
      );
      sendDatabaseHeaders(res);
      return res.json(units);
    } catch (err) {
      handleDbError('GET /api/units', err);
      sendFallbackHeaders(res);
      return res.json(DEFAULT_UNITS);
    }
  });

  app.post('/api/units', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeUnitPayload(req.body);
      const unit = await prisma.unit.upsert({
        where: { id },
        update: data,
        create: { id, ...data },
      });
      return res.json(unit);
    } catch (err) {
      return handleMutationError(res, 'POST /api/units', err, 'Gagal menyimpan unit.');
    }
  });

  app.put('/api/units/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeUnitPayload(req.body, req.params.id);
      const unit = await prisma.unit.update({
        where: { id },
        data,
      });
      return res.json(unit);
    } catch (err) {
      return handleMutationError(res, 'PUT /api/units/:id', err, 'Gagal memperbarui unit.');
    }
  });

  app.delete('/api/units/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.unit.delete({ where: { id: sanitizeId(req.params.id, 'ID Unit') } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/units/:id', err, 'Gagal menghapus unit.');
    }
  });

  // --- Gallery API ---
  app.get('/api/gallery', async (_req: Request, res: Response) => {
    try {
      const items = await withAutoReconnect('GET /api/gallery', (prisma) =>
        prisma.galleryItem.findMany({
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        }),
      );
      sendDatabaseHeaders(res);
      return res.json(items);
    } catch (err) {
      handleDbError('GET /api/gallery', err);
      sendFallbackHeaders(res);
      return res.json(DEFAULT_GALLERY_ITEMS);
    }
  });

  app.post('/api/gallery', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeGalleryPayload(req.body);
      const item = await prisma.galleryItem.upsert({
        where: { id },
        update: data,
        create: { id, ...data },
      });
      return res.json(item);
    } catch (err) {
      return handleMutationError(res, 'POST /api/gallery', err, 'Gagal menyimpan item galeri.');
    }
  });

  app.put('/api/gallery/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeGalleryPayload(req.body, req.params.id);
      const item = await prisma.galleryItem.update({
        where: { id },
        data,
      });
      return res.json(item);
    } catch (err) {
      return handleMutationError(res, 'PUT /api/gallery/:id', err, 'Gagal memperbarui item galeri.');
    }
  });

  app.delete('/api/gallery/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.galleryItem.delete({ where: { id: sanitizeId(req.params.id, 'ID Galeri') } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/gallery/:id', err, 'Gagal menghapus item galeri.');
    }
  });

  // --- Articles API ---
  app.get('/api/articles', async (req: Request, res: Response) => {
    const includeDrafts = await canIncludeDrafts(req);
    try {
      const articles = await withAutoReconnect('GET /api/articles', (prisma) =>
        prisma.article.findMany({
          where: includeDrafts ? undefined : { published: true },
          orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
        }),
      );
      sendDatabaseHeaders(res);
      return res.json(articles);
    } catch (err) {
      handleDbError('GET /api/articles', err);
      sendFallbackHeaders(res);
      return res.json(includeDrafts ? DEFAULT_ARTICLES : DEFAULT_ARTICLES.filter((a) => a.published));
    }
  });

  app.post('/api/articles', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeArticlePayload(req.body);
      const article = await prisma.article.upsert({
        where: { id },
        update: data,
        create: { id, ...data },
      });
      return res.json(article);
    } catch (err) {
      return handleMutationError(res, 'POST /api/articles', err, 'Gagal menyimpan artikel.');
    }
  });

  app.put('/api/articles/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeArticlePayload(req.body, req.params.id);
      const article = await prisma.article.update({
        where: { id },
        data,
      });
      return res.json(article);
    } catch (err) {
      return handleMutationError(res, 'PUT /api/articles/:id', err, 'Gagal memperbarui artikel.');
    }
  });

  app.delete('/api/articles/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.article.delete({ where: { id: sanitizeId(req.params.id, 'ID Artikel') } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/articles/:id', err, 'Gagal menghapus artikel.');
    }
  });

  // --- FAQs API ---
  app.get('/api/faqs', async (req: Request, res: Response) => {
    const includeDrafts = await canIncludeDrafts(req);
    try {
      const faqs = await withAutoReconnect('GET /api/faqs', (prisma) =>
        prisma.faqItem.findMany({
          where: includeDrafts ? undefined : { published: true },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        }),
      );
      sendDatabaseHeaders(res);
      return res.json(faqs);
    } catch (err) {
      handleDbError('GET /api/faqs', err);
      sendFallbackHeaders(res);
      return res.json(includeDrafts ? DEFAULT_FAQS : DEFAULT_FAQS.filter((f) => f.published));
    }
  });

  app.post('/api/faqs', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeFaqPayload(req.body);
      const faq = await prisma.faqItem.upsert({
        where: { id },
        update: data,
        create: { id, ...data },
      });
      return res.json(faq);
    } catch (err) {
      return handleMutationError(res, 'POST /api/faqs', err, 'Gagal menyimpan FAQ.');
    }
  });

  app.put('/api/faqs/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeFaqPayload(req.body, req.params.id);
      const faq = await prisma.faqItem.update({
        where: { id },
        data,
      });
      return res.json(faq);
    } catch (err) {
      return handleMutationError(res, 'PUT /api/faqs/:id', err, 'Gagal memperbarui FAQ.');
    }
  });

  app.delete('/api/faqs/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.faqItem.delete({ where: { id: sanitizeId(req.params.id, 'ID FAQ') } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/faqs/:id', err, 'Gagal menghapus FAQ.');
    }
  });

  // --- MapPoints API ---
  app.get('/api/mapPoints', async (_req: Request, res: Response) => {
    try {
      const points = await withAutoReconnect('GET /api/mapPoints', (prisma) =>
        prisma.mapPoint.findMany({
          orderBy: [{ mapLayer: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        }),
      );
      sendDatabaseHeaders(res);
      return res.json(points);
    } catch (err) {
      handleDbError('GET /api/mapPoints', err);
      sendFallbackHeaders(res);
      return res.json(DEFAULT_MAP_POINTS);
    }
  });

  app.post('/api/mapPoints', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeMapPointPayload(req.body);
      const point = await prisma.mapPoint.upsert({
        where: { id },
        update: data,
        create: { id, ...data },
      });
      return res.json(point);
    } catch (err) {
      return handleMutationError(res, 'POST /api/mapPoints', err, 'Gagal menyimpan titik peta.');
    }
  });

  app.put('/api/mapPoints/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { id, data } = validateAndNormalizeMapPointPayload(req.body, req.params.id);
      const point = await prisma.mapPoint.update({
        where: { id },
        data,
      });
      return res.json(point);
    } catch (err) {
      return handleMutationError(res, 'PUT /api/mapPoints/:id', err, 'Gagal memperbarui titik peta.');
    }
  });

  app.delete('/api/mapPoints/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.mapPoint.delete({ where: { id: sanitizeId(req.params.id, 'ID Titik Peta') } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/mapPoints/:id', err, 'Gagal menghapus titik peta.');
    }
  });

  // --- Settings API ---
  app.get('/api/settings', async (_req: Request, res: Response) => {
    try {
      const settings = await withAutoReconnect('GET /api/settings', (prisma) =>
        prisma.siteSettings.findUnique({ where: { id: 'siteConfig' } }),
      );
      if (settings) {
        sendDatabaseHeaders(res);
        return res.json({
          ...settings,
          kprSettings: normalizeKprSettings(
            settings.kprSettings as Partial<KprSettings> | null | undefined,
          ),
        });
      }
    } catch (err) {
      handleDbError('GET /api/settings', err);
    }
    sendFallbackHeaders(res);
    return res.json({
      ...DEFAULT_SITE_SETTINGS,
      kprSettings: normalizeKprSettings(DEFAULT_SITE_SETTINGS.kprSettings),
    });
  });

  const handleUpsertSettings = async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const payload = validateAndNormalizeSettingsPayload(req.body);
      const settings = await prisma.siteSettings.upsert({
        where: { id: 'siteConfig' },
        update: payload,
        create: { id: 'siteConfig', ...payload },
      });
      return res.json({
        ...settings,
        kprSettings: normalizeKprSettings(
          settings.kprSettings as Partial<KprSettings> | null | undefined,
        ),
      });
    } catch (err) {
      return handleMutationError(res, 'SETTINGS_SAVE', err, 'Gagal menyimpan pengaturan.');
    }
  };

  app.post('/api/settings', requireAuth(['admin']), handleUpsertSettings);
  app.put('/api/settings', requireAuth(['admin']), handleUpsertSettings);

  // --- Inquiries API ---
  app.get('/api/inquiries', requireAuth(['admin']), async (_req: Request, res: Response) => {
    try {
      const inquiries = await withAutoReconnect('GET /api/inquiries', (prisma) =>
        prisma.inquiry.findMany({ orderBy: { createdAt: 'desc' } }),
      );
      sendDatabaseHeaders(res);
      return res.json(inquiries);
    } catch (err) {
      handleDbError('GET /api/inquiries', err);
      const errorCode =
        err instanceof DatabaseUnavailableError ? err.errorCode : getDatabaseErrorCode();
      const message =
        err instanceof DatabaseUnavailableError
          ? err.message
          : 'Gagal memuat daftar prospek dari NeonDB PostgreSQL.';
      return res.status(503).json({
        error: message,
        errorCode,
        scope: 'admin',
        retryable: true,
      });
    }
  });

  app.post('/api/inquiries', async (req: Request, res: Response) => {
    try {
      const d = req.body ?? {};
      const fullName = typeof d.fullName === 'string' ? d.fullName.trim() : '';
      const phone = typeof d.phone === 'string' ? d.phone.trim() : '';
      const email = typeof d.email === 'string' ? d.email.trim() : '';
      const interestedUnit = typeof d.interestedUnit === 'string' ? d.interestedUnit.trim() : '';
      const message = typeof d.message === 'string' ? d.message.trim() : '';

      if (fullName.length < 2 || phone.length < 8 || !email.includes('@') || message.length < 3) {
        return res.status(400).json({ error: 'Data formulir kunjungan tidak valid.' });
      }

      const id = `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const inquiry = await withAutoReconnect('POST /api/inquiries', (prisma) =>
        prisma.inquiry.create({
          data: {
            id,
            fullName,
            phone,
            email,
            interestedUnit: interestedUnit || 'Konsultasi Umum Kawasan',
            preferredDate:
              typeof d.preferredDate === 'string' && d.preferredDate ? d.preferredDate : null,
            message,
            status: 'Baru',
          },
        }),
      );
      return res.json(inquiry);
    } catch (err) {
      return handleMutationError(
        res,
        'POST /api/inquiries',
        err,
        'Gagal menyimpan permintaan kunjungan.',
      );
    }
  });

  app.put('/api/inquiries/:id', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const nextStatus = req.body?.status;
      if (!VALID_INQUIRY_STATUSES.includes(nextStatus)) {
        return res.status(400).json({ error: 'Status prospek tidak valid.' });
      }
      const inquiry = await prisma.inquiry.update({
        where: { id: sanitizeId(req.params.id, 'ID Prospek') },
        data: { status: nextStatus },
      });
      return res.json(inquiry);
    } catch (err) {
      return handleMutationError(
        res,
        'PUT /api/inquiries/:id',
        err,
        'Gagal memperbarui status prospek.',
      );
    }
  });

  app.delete('/api/inquiries/:id', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.inquiry.delete({ where: { id: sanitizeId(req.params.id, 'ID Prospek') } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/inquiries/:id', err, 'Gagal menghapus prospek.');
    }
  });

  // --- Users API ---
  app.get('/api/users', requireAuth(['admin']), async (_req: Request, res: Response) => {
    try {
      const users = await withAutoReconnect('GET /api/users', (prisma) =>
        prisma.user.findMany({
          select: {
            uid: true,
            email: true,
            displayName: true,
            role: true,
            status: true,
            department: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
      );
      sendDatabaseHeaders(res);
      return res.json(users);
    } catch (err) {
      handleDbError('GET /api/users', err);
      const errorCode =
        err instanceof DatabaseUnavailableError ? err.errorCode : getDatabaseErrorCode();
      const message =
        err instanceof DatabaseUnavailableError
          ? err.message
          : 'Gagal memuat daftar pengguna dari NeonDB PostgreSQL.';
      return res.status(503).json({
        error: message,
        errorCode,
        scope: 'admin',
        retryable: true,
      });
    }
  });

  app.put('/api/users/:uid', requireAuth(['admin']), async (req: AuthRequest, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const targetUid = sanitizeId(req.params.uid, 'UID Pengguna');
      const existing = await prisma.user.findUnique({ where: { uid: targetUid } });
      if (!existing) {
        return res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      }

      const { displayName, role, status, department } = req.body ?? {};
      const cleanName = requireNonEmptyText(displayName, 'Nama Tampilan', 2, 120);
      const nextRole =
        role === 'admin' || role === 'staf' || role === 'pengguna' ? role : 'pengguna';
      const nextStatus = status === 'nonaktif' ? 'nonaktif' : 'aktif';
      const cleanDept =
        typeof department === 'string' && department.trim() ? department.trim().slice(0, 80) : 'Umum';

      if (isBootstrapAdminEmail(existing.email)) {
        if (nextRole !== 'admin') {
          return res.status(403).json({ error: 'Peran Administrator utama tidak dapat diturunkan.' });
        }
        if (nextStatus !== 'aktif') {
          return res.status(403).json({ error: 'Akun Administrator utama harus tetap aktif.' });
        }
      }

      if (req.authUser?.uid === targetUid && (nextRole !== 'admin' || nextStatus !== 'aktif')) {
        return res.status(403).json({
          error: 'Anda tidak dapat menurunkan peran atau menonaktifkan akun yang sedang digunakan.',
        });
      }

      const updated = await prisma.user.update({
        where: { uid: targetUid },
        data: {
          displayName: cleanName,
          role: nextRole,
          status: nextStatus,
          department: cleanDept,
        },
      });
      return res.json({
        uid: updated.uid,
        email: updated.email,
        displayName: updated.displayName,
        role: updated.role,
        status: updated.status,
        department: updated.department,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      });
    } catch (err) {
      return handleMutationError(res, 'PUT /api/users/:uid', err, 'Gagal memperbarui pengguna.');
    }
  });

  app.delete('/api/users/:uid', requireAuth(['admin']), async (req: AuthRequest, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const targetUid = sanitizeId(req.params.uid, 'UID Pengguna');
      if (req.authUser?.uid === targetUid) {
        return res.status(403).json({ error: 'Anda tidak dapat menghapus akun Anda sendiri.' });
      }
      const existing = await prisma.user.findUnique({ where: { uid: targetUid } });
      if (!existing) {
        return res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
      }
      if (isBootstrapAdminEmail(existing.email)) {
        return res.status(403).json({ error: 'Akun Administrator utama tidak dapat dihapus.' });
      }

      await prisma.user.delete({ where: { uid: targetUid } });
      return res.json({ success: true });
    } catch (err) {
      return handleMutationError(res, 'DELETE /api/users/:uid', err, 'Gagal menghapus pengguna.');
    }
  });

  // --- On-Demand Seed & Brand Sync Endpoints ---
  app.post('/api/seed', requireAuth(['admin']), async (_req: Request, res: Response) => {
    const connected = await ensureDatabaseInitialized(true);
    if (!connected) {
      return res.status(503).json({
        error: 'Database NeonDB belum terhubung. Periksa DATABASE_URL.',
      });
    }
    const seededCount = await seedDatabaseIfNeeded(true);
    return res.json({ seededCount });
  });

  app.post('/api/brand-sync', requireAuth(['admin']), async (_req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      let updatedCount = 0;
      const normalizedKpr = normalizeKprSettings(DEFAULT_SITE_SETTINGS.kprSettings);
      const settingsPayload = {
        developerName: DEFAULT_SITE_SETTINGS.developerName,
        logoUrl: DEFAULT_SITE_SETTINGS.logoUrl || null,
        tagline: DEFAULT_SITE_SETTINGS.tagline,
        heroHeadline: DEFAULT_SITE_SETTINGS.heroHeadline,
        heroSubheadline: DEFAULT_SITE_SETTINGS.heroSubheadline,
        officeAddress: DEFAULT_SITE_SETTINGS.officeAddress,
        whatsappNumber: DEFAULT_SITE_SETTINGS.whatsappNumber,
        marketingContacts: (DEFAULT_SITE_SETTINGS.marketingContacts ?? []) as unknown as object,
        kprSettings: normalizedKpr as unknown as object,
        contactEmail: DEFAULT_SITE_SETTINGS.contactEmail,
        operatingHours: DEFAULT_SITE_SETTINGS.operatingHours,
        mapsExternalUrl: DEFAULT_SITE_SETTINGS.mapsExternalUrl,
        unitsDeliveredLabel: DEFAULT_SITE_SETTINGS.unitsDeliveredLabel,
        masterplanAreaLabel: DEFAULT_SITE_SETTINGS.masterplanAreaLabel,
        greenSpaceLabel: DEFAULT_SITE_SETTINGS.greenSpaceLabel,
        initialSeedDone: true,
      };
      const settings = await prisma.siteSettings.upsert({
        where: { id: 'siteConfig' },
        update: settingsPayload,
        create: { id: 'siteConfig', ...settingsPayload },
      });
      updatedCount++;

      for (const m of DEFAULT_MAP_POINTS) {
        await prisma.mapPoint.upsert({
          where: { id: m.id },
          update: {
            name: m.name,
            category: m.category,
            mapLayer: m.mapLayer,
            xPercent: m.xPercent,
            yPercent: m.yPercent,
            distanceLabel: m.distanceLabel,
            travelMinutes: m.travelMinutes,
            description: m.description,
          },
          create: {
            id: m.id,
            name: m.name,
            category: m.category,
            mapLayer: m.mapLayer,
            xPercent: m.xPercent,
            yPercent: m.yPercent,
            distanceLabel: m.distanceLabel,
            travelMinutes: m.travelMinutes,
            description: m.description,
          },
        });
        updatedCount++;
      }

      return res.json({
        updatedCount,
        settings: {
          ...settings,
          kprSettings: normalizeKprSettings(
            settings.kprSettings as Partial<KprSettings> | null | undefined,
          ),
        },
      });
    } catch (err) {
      return handleMutationError(
        res,
        'POST /api/brand-sync',
        err,
        'Gagal menyinkronkan data default Salatiga.',
      );
    }
  });

  // Explicit JSON 404 & Error Guards for /api/*
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('Unhandled API error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan internal server.' });
    }
    return next(err);
  });

  return app;
}
