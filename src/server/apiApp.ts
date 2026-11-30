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
import { normalizeKprSettings } from '../lib/formatters.ts';
import {
  connectDatabase,
  getDatabaseStatusReason,
  getPrismaClient,
  isDatabaseReady,
  markDatabaseUnavailable,
} from '../lib/prisma.ts';
import type { KprSettings } from '../types.ts';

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
const DB_INIT_RETRY_COOLDOWN_MS = 15_000;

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

// In-memory fallback admin claim & inquiry buffer when NeonDB is not yet connected
let fallbackAdmin: FallbackAdminRecord | null = null;
const fallbackInquiries: Array<Record<string, unknown>> = [];

let dbInitPromise: Promise<boolean> | null = null;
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
  return Boolean(req.secure || proto.split(',')[0]?.trim() === 'https');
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
  const prisma = getPrismaClient();
  if (prisma && isDatabaseReady() && authUser.uid !== 'env-admin') {
    const dbUser = await prisma.user.findUnique({ where: { uid: authUser.uid } });
    if (!dbUser || dbUser.status !== 'aktif') return false;
    return dbUser.role === 'admin' || dbUser.role === 'staf';
  }
  return authUser.role === 'admin' || authUser.role === 'staf';
}

function requireAuth(allowedRoles?: Array<'admin' | 'staf'>) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const ctx = extractAuthContext(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Sesi autentikasi tidak valid atau telah berakhir.' });
      }
      if (
        ctx.viaCookie &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
        !verifyCookieCsrf(req)
      ) {
        return res.status(403).json({ error: 'Verifikasi permintaan mutasi ditolak.' });
      }

      let resolvedUser = ctx.user;
      const prisma = getPrismaClient();
      if (prisma && isDatabaseReady() && resolvedUser.uid !== 'env-admin') {
        const dbUser = await prisma.user.findUnique({ where: { uid: resolvedUser.uid } });
        if (!dbUser || dbUser.status !== 'aktif') {
          clearSessionCookie(req, res);
          return res.status(401).json({ error: 'Akun tidak ditemukan atau nonaktif.' });
        }
        resolvedUser = {
          ...resolvedUser,
          email: dbUser.email,
          displayName: dbUser.displayName,
          role: dbUser.role as 'admin' | 'staf' | 'pengguna',
        };
      }

      if (allowedRoles && !allowedRoles.includes(resolvedUser.role as 'admin' | 'staf')) {
        return res.status(403).json({ error: 'Anda tidak memiliki izin untuk tindakan ini.' });
      }
      req.authUser = resolvedUser;
      next();
    } catch (err) {
      next(err);
    }
  };
}

function isMissingTableError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2021',
  );
}

function handleDbReadError(context: string, err: unknown): void {
  if (isMissingTableError(err)) {
    markDatabaseUnavailable('Prisma schema tables are not pushed yet. Run "npm run db:push".');
    console.warn(`[Database] ${context}: tables not found yet; serving fallback data.`);
    return;
  }
  console.error(`[Database] ${context} error:`, err instanceof Error ? err.message : err);
}

export async function seedDatabaseIfNeeded(forceCollections = false): Promise<number> {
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
      // 1. Seed Units
      const unitCount = await prisma.unit.count();
      if (unitCount === 0) {
        for (const u of DEFAULT_UNITS) {
          await prisma.unit.create({
            data: {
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
            },
          });
          seededCount++;
        }
      }

      // 2. Seed Gallery
      const galleryCount = await prisma.galleryItem.count();
      if (galleryCount === 0) {
        for (const g of DEFAULT_GALLERY_ITEMS) {
          await prisma.galleryItem.create({
            data: {
              id: g.id,
              title: g.title,
              category: g.category,
              imageUrl: g.imageUrl,
              caption: g.caption,
              unitRefId: g.unitRefId || null,
              order: g.order,
            },
          });
          seededCount++;
        }
      }

      // 3. Seed Articles
      const articleCount = await prisma.article.count();
      if (articleCount === 0) {
        for (const a of DEFAULT_ARTICLES) {
          await prisma.article.create({
            data: {
              id: a.id,
              title: a.title,
              category: a.category,
              excerpt: a.excerpt,
              content: a.content,
              coverImage: a.coverImage,
              authorName: a.authorName,
              readTimeMinutes: a.readTimeMinutes,
              published: a.published,
            },
          });
          seededCount++;
        }
      }

      // 4. Seed FAQs
      const faqCount = await prisma.faqItem.count();
      if (faqCount === 0) {
        for (const f of DEFAULT_FAQS) {
          await prisma.faqItem.create({
            data: {
              id: f.id,
              question: f.question,
              answer: f.answer,
              category: f.category,
              ctaType: f.ctaType,
              ctaLabel: f.ctaLabel || null,
              order: f.order,
              published: f.published,
            },
          });
          seededCount++;
        }
      }

      // 5. Seed Map Points
      const mapPointCount = await prisma.mapPoint.count();
      if (mapPointCount === 0) {
        for (const m of DEFAULT_MAP_POINTS) {
          await prisma.mapPoint.create({
            data: {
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
          seededCount++;
        }
      }
    }

    // 6. Seed or Mark Site Settings
    if (!existingSettings) {
      await prisma.siteSettings.create({
        data: {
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
          contactEmail: DEFAULT_SITE_SETTINGS.contactEmail,
          operatingHours: DEFAULT_SITE_SETTINGS.operatingHours,
          mapsExternalUrl: DEFAULT_SITE_SETTINGS.mapsExternalUrl,
          unitsDeliveredLabel: DEFAULT_SITE_SETTINGS.unitsDeliveredLabel,
          masterplanAreaLabel: DEFAULT_SITE_SETTINGS.masterplanAreaLabel,
          greenSpaceLabel: DEFAULT_SITE_SETTINGS.greenSpaceLabel,
          initialSeedDone: true,
        },
      });
      seededCount++;
    } else if (!existingSettings.initialSeedDone && shouldSeedCollections) {
      await prisma.siteSettings.update({
        where: { id: 'siteConfig' },
        data: { initialSeedDone: true },
      });
    }

    // 7. Seed Primary Admin User ONLY when ADMIN_INITIAL_PASSWORD is provided in env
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
    handleDbReadError('seedDatabaseIfNeeded', err);
    return 0;
  }
}

export async function ensureDatabaseInitialized(): Promise<boolean> {
  if (isDatabaseReady()) {
    return true;
  }

  if (dbInitPromise) {
    return dbInitPromise;
  }

  const now = Date.now();
  if (lastDbInitAttemptAt > 0 && now - lastDbInitAttemptAt < DB_INIT_RETRY_COOLDOWN_MS) {
    return false;
  }

  lastDbInitAttemptAt = now;
  dbInitPromise = (async () => {
    try {
      const connected = await connectDatabase();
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

export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Prevent browser/CDN caching and ensure NeonDB is initialized before API handlers run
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

  // Health & Database Status
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      dbReady: isDatabaseReady(),
      status: isDatabaseReady() ? 'connected' : 'fallback',
      reason: isDatabaseReady() ? undefined : getDatabaseStatusReason(),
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
      });
    } catch (err) {
      handleDbReadError('auth/status', err);
      return res.json({
        dbReady: false,
        needsInitialSetup: fallbackAdmin === null && !process.env.ADMIN_INITIAL_PASSWORD?.trim(),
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

      // Fallback mode in-memory initial admin setup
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
      console.error('Setup error:', err);
      return res.status(500).json({ error: 'Gagal menyiapkan akun administrator awal.' });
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

      // Fallback mode login check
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
      console.error('Login error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat masuk.' });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    return res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuth(), async (req: AuthRequest, res: Response) => {
    const authUser = req.authUser!;
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady() && authUser.uid !== 'env-admin') {
      try {
        const user = await prisma.user.findUnique({ where: { uid: authUser.uid } });
        if (!user || user.status !== 'aktif') {
          clearSessionCookie(req, res);
          return res.status(401).json({ error: 'Akun tidak ditemukan atau nonaktif.' });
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
        handleDbReadError('auth/me', err);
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
        return res.status(400).json({ error: 'Email sudah terdaftar.' });
      }
      const passwordHash = await bcrypt.hash(rawPassword, 10);
      const newUser = await prisma.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          displayName: cleanName,
          role: role === 'admin' || role === 'staf' || role === 'pengguna' ? role : 'pengguna',
          status: status === 'nonaktif' ? 'nonaktif' : 'aktif',
          department: typeof department === 'string' && department.trim() ? department.trim() : 'Umum',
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
      console.error('Register error:', err);
      return res.status(500).json({ error: 'Gagal mendaftarkan pengguna.' });
    }
  });

  // --- Units API ---
  app.get('/api/units', async (_req: Request, res: Response) => {
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const units = await prisma.unit.findMany({
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        return res.json(units);
      } catch (err) {
        handleDbReadError('GET /api/units', err);
      }
    }
    return res.json(DEFAULT_UNITS);
  });

  app.post('/api/units', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const d = req.body ?? {};
      const payload = {
        name: String(d.name || ''),
        cluster: String(d.cluster || ''),
        typeLabel: String(d.typeLabel || ''),
        priceIdr: Number(d.priceIdr || 0),
        landAreaSqm: Number(d.landAreaSqm || 0),
        buildingAreaSqm: Number(d.buildingAreaSqm || 0),
        bedrooms: Number(d.bedrooms || 0),
        bathrooms: Number(d.bathrooms || 0),
        carports: Number(d.carports || 0),
        status: String(d.status || 'Tersedia'),
        heroImage: String(d.heroImage || ''),
        galleryImages: Array.isArray(d.galleryImages) ? d.galleryImages.map(String) : [],
        description: String(d.description || '').trim(),
        highlights: Array.isArray(d.highlights) ? d.highlights.map(String) : [],
        virtualTourRooms: (d.virtualTourRooms ?? []) as unknown as object,
        featured: Boolean(d.featured),
      };
      const unit = await prisma.unit.upsert({
        where: { id: String(d.id) },
        update: payload,
        create: { id: String(d.id), ...payload },
      });
      return res.json(unit);
    } catch (err) {
      console.error('Error saving unit:', err);
      return res.status(500).json({ error: 'Gagal menyimpan unit.' });
    }
  });

  app.delete('/api/units/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.unit.delete({ where: { id: req.params.id } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting unit:', err);
      return res.status(500).json({ error: 'Gagal menghapus unit.' });
    }
  });

  // --- Gallery API ---
  app.get('/api/gallery', async (_req: Request, res: Response) => {
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const items = await prisma.galleryItem.findMany({
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        });
        return res.json(items);
      } catch (err) {
        handleDbReadError('GET /api/gallery', err);
      }
    }
    return res.json(DEFAULT_GALLERY_ITEMS);
  });

  app.post('/api/gallery', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const d = req.body ?? {};
      const payload = {
        title: String(d.title || ''),
        category: String(d.category || 'Eksterior'),
        imageUrl: String(d.imageUrl || ''),
        caption: String(d.caption || ''),
        unitRefId: d.unitRefId ? String(d.unitRefId) : null,
        order: Number(d.order || 0),
      };
      const item = await prisma.galleryItem.upsert({
        where: { id: String(d.id) },
        update: payload,
        create: { id: String(d.id), ...payload },
      });
      return res.json(item);
    } catch (err) {
      console.error('Error saving gallery item:', err);
      return res.status(500).json({ error: 'Gagal menyimpan item galeri.' });
    }
  });

  app.delete('/api/gallery/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.galleryItem.delete({ where: { id: req.params.id } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting gallery item:', err);
      return res.status(500).json({ error: 'Gagal menghapus item galeri.' });
    }
  });

  // --- Articles API ---
  app.get('/api/articles', async (req: Request, res: Response) => {
    const includeDrafts = await canIncludeDrafts(req);
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const articles = await prisma.article.findMany({
          where: includeDrafts ? undefined : { published: true },
          orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
        });
        return res.json(articles);
      } catch (err) {
        handleDbReadError('GET /api/articles', err);
      }
    }
    return res.json(includeDrafts ? DEFAULT_ARTICLES : DEFAULT_ARTICLES.filter((a) => a.published));
  });

  app.post('/api/articles', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const d = req.body ?? {};
      const payload = {
        title: String(d.title || ''),
        category: String(d.category || 'Pembaruan Proyek'),
        excerpt: String(d.excerpt || ''),
        content: String(d.content || ''),
        coverImage: String(d.coverImage || ''),
        authorName: String(d.authorName || 'Tim Editorial'),
        readTimeMinutes: Number(d.readTimeMinutes || 3),
        published: Boolean(d.published),
      };
      const article = await prisma.article.upsert({
        where: { id: String(d.id) },
        update: payload,
        create: { id: String(d.id), ...payload },
      });
      return res.json(article);
    } catch (err) {
      console.error('Error saving article:', err);
      return res.status(500).json({ error: 'Gagal menyimpan artikel.' });
    }
  });

  app.delete('/api/articles/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.article.delete({ where: { id: req.params.id } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting article:', err);
      return res.status(500).json({ error: 'Gagal menghapus artikel.' });
    }
  });

  // --- FAQs API ---
  app.get('/api/faqs', async (req: Request, res: Response) => {
    const includeDrafts = await canIncludeDrafts(req);
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const faqs = await prisma.faqItem.findMany({
          where: includeDrafts ? undefined : { published: true },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        });
        return res.json(faqs);
      } catch (err) {
        handleDbReadError('GET /api/faqs', err);
      }
    }
    return res.json(includeDrafts ? DEFAULT_FAQS : DEFAULT_FAQS.filter((f) => f.published));
  });

  app.post('/api/faqs', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const d = req.body ?? {};
      const payload = {
        question: String(d.question || ''),
        answer: String(d.answer || ''),
        category: String(d.category || 'Simulasi KPR'),
        ctaType: String(d.ctaType || 'none'),
        ctaLabel: d.ctaLabel ? String(d.ctaLabel) : null,
        order: Number(d.order || 1),
        published: Boolean(d.published),
      };
      const faq = await prisma.faqItem.upsert({
        where: { id: String(d.id) },
        update: payload,
        create: { id: String(d.id), ...payload },
      });
      return res.json(faq);
    } catch (err) {
      console.error('Error saving FAQ:', err);
      return res.status(500).json({ error: 'Gagal menyimpan FAQ.' });
    }
  });

  app.delete('/api/faqs/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.faqItem.delete({ where: { id: req.params.id } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting FAQ:', err);
      return res.status(500).json({ error: 'Gagal menghapus FAQ.' });
    }
  });

  // --- MapPoints API ---
  app.get('/api/mapPoints', async (_req: Request, res: Response) => {
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const points = await prisma.mapPoint.findMany({
          orderBy: [{ mapLayer: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        });
        return res.json(points);
      } catch (err) {
        handleDbReadError('GET /api/mapPoints', err);
      }
    }
    return res.json(DEFAULT_MAP_POINTS);
  });

  app.post('/api/mapPoints', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const d = req.body ?? {};
      const payload = {
        name: String(d.name || ''),
        category: String(d.category || 'Klaster'),
        mapLayer: String(d.mapLayer || 'regional'),
        xPercent: Number(d.xPercent || 50),
        yPercent: Number(d.yPercent || 50),
        distanceLabel: String(d.distanceLabel || ''),
        travelMinutes: Number(d.travelMinutes || 5),
        description: String(d.description || ''),
      };
      const point = await prisma.mapPoint.upsert({
        where: { id: String(d.id) },
        update: payload,
        create: { id: String(d.id), ...payload },
      });
      return res.json(point);
    } catch (err) {
      console.error('Error saving map point:', err);
      return res.status(500).json({ error: 'Gagal menyimpan titik peta.' });
    }
  });

  app.delete('/api/mapPoints/:id', requireAuth(['admin', 'staf']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.mapPoint.delete({ where: { id: req.params.id } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting map point:', err);
      return res.status(500).json({ error: 'Gagal menghapus titik peta.' });
    }
  });

  // --- Settings API ---
  app.get('/api/settings', async (_req: Request, res: Response) => {
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const settings = await prisma.siteSettings.findUnique({ where: { id: 'siteConfig' } });
        if (settings) {
          return res.json({
            ...settings,
            kprSettings: normalizeKprSettings(
              settings.kprSettings as Partial<KprSettings> | null | undefined,
            ),
          });
        }
      } catch (err) {
        handleDbReadError('GET /api/settings', err);
      }
    }
    return res.json({
      ...DEFAULT_SITE_SETTINGS,
      kprSettings: normalizeKprSettings(DEFAULT_SITE_SETTINGS.kprSettings),
    });
  });

  app.post('/api/settings', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const d = req.body ?? {};
      const normalizedKpr = normalizeKprSettings(
        d.kprSettings as Partial<KprSettings> | null | undefined,
      );
      const payload = {
        developerName: String(d.developerName || DEFAULT_SITE_SETTINGS.developerName),
        logoUrl: d.logoUrl ? String(d.logoUrl) : null,
        tagline: String(d.tagline || DEFAULT_SITE_SETTINGS.tagline),
        heroHeadline: String(d.heroHeadline || DEFAULT_SITE_SETTINGS.heroHeadline),
        heroSubheadline: String(d.heroSubheadline || DEFAULT_SITE_SETTINGS.heroSubheadline),
        officeAddress: String(d.officeAddress || DEFAULT_SITE_SETTINGS.officeAddress),
        whatsappNumber: String(d.whatsappNumber || DEFAULT_SITE_SETTINGS.whatsappNumber),
        marketingContacts: (d.marketingContacts ?? []) as unknown as object,
        kprSettings: normalizedKpr as unknown as object,
        contactEmail: String(d.contactEmail || DEFAULT_SITE_SETTINGS.contactEmail),
        operatingHours: String(d.operatingHours || DEFAULT_SITE_SETTINGS.operatingHours),
        mapsExternalUrl: String(d.mapsExternalUrl || DEFAULT_SITE_SETTINGS.mapsExternalUrl),
        unitsDeliveredLabel: String(d.unitsDeliveredLabel || DEFAULT_SITE_SETTINGS.unitsDeliveredLabel),
        masterplanAreaLabel: String(d.masterplanAreaLabel || DEFAULT_SITE_SETTINGS.masterplanAreaLabel),
        greenSpaceLabel: String(d.greenSpaceLabel || DEFAULT_SITE_SETTINGS.greenSpaceLabel),
        initialSeedDone: true,
      };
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
      console.error('Error saving settings:', err);
      return res.status(500).json({ error: 'Gagal menyimpan pengaturan.' });
    }
  });

  // --- Inquiries API ---
  app.get('/api/inquiries', requireAuth(['admin']), async (_req: Request, res: Response) => {
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const inquiries = await prisma.inquiry.findMany({ orderBy: { createdAt: 'desc' } });
        return res.json(inquiries);
      } catch (err) {
        handleDbReadError('GET /api/inquiries', err);
      }
    }
    return res.json(fallbackInquiries);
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
      const prisma = getPrismaClient();
      if (prisma && isDatabaseReady()) {
        const inquiry = await prisma.inquiry.create({
          data: {
            id,
            fullName,
            phone,
            email,
            interestedUnit: interestedUnit || 'Konsultasi Umum Kawasan',
            preferredDate: typeof d.preferredDate === 'string' && d.preferredDate ? d.preferredDate : null,
            message,
            status: 'Baru',
          },
        });
        return res.json(inquiry);
      }

      const fallbackRecord = {
        id,
        fullName,
        phone,
        email,
        interestedUnit: interestedUnit || 'Konsultasi Umum Kawasan',
        preferredDate: typeof d.preferredDate === 'string' && d.preferredDate ? d.preferredDate : null,
        message,
        status: 'Baru',
        createdAt: new Date().toISOString(),
      };
      fallbackInquiries.unshift(fallbackRecord);
      return res.json(fallbackRecord);
    } catch (err) {
      console.error('Error submitting inquiry:', err);
      return res.status(500).json({ error: 'Gagal menyimpan permintaan kunjungan.' });
    }
  });

  app.put('/api/inquiries/:id', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const inquiry = await prisma.inquiry.update({
        where: { id: req.params.id },
        data: { status: String(req.body?.status || 'Baru') },
      });
      return res.json(inquiry);
    } catch (err) {
      console.error('Error updating inquiry:', err);
      return res.status(500).json({ error: 'Gagal memperbarui status prospek.' });
    }
  });

  app.delete('/api/inquiries/:id', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.inquiry.delete({ where: { id: req.params.id } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting inquiry:', err);
      return res.status(500).json({ error: 'Gagal menghapus prospek.' });
    }
  });

  // --- Users API ---
  app.get('/api/users', requireAuth(['admin']), async (_req: Request, res: Response) => {
    const prisma = getPrismaClient();
    if (prisma && isDatabaseReady()) {
      try {
        const users = await prisma.user.findMany({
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
        });
        return res.json(users);
      } catch (err) {
        handleDbReadError('GET /api/users', err);
      }
    }
    return res.json(fallbackAdmin ? [fallbackAdmin] : []);
  });

  app.put('/api/users/:uid', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      const { displayName, role, status, department } = req.body ?? {};
      const updated = await prisma.user.update({
        where: { uid: req.params.uid },
        data: {
          displayName: String(displayName || ''),
          role: role === 'admin' || role === 'staf' || role === 'pengguna' ? role : 'pengguna',
          status: status === 'nonaktif' ? 'nonaktif' : 'aktif',
          department: department ? String(department) : 'Umum',
        },
      });
      return res.json({
        uid: updated.uid,
        email: updated.email,
        displayName: updated.displayName,
        role: updated.role,
        status: updated.status,
        department: updated.department,
      });
    } catch (err) {
      console.error('Error updating user:', err);
      return res.status(500).json({ error: 'Gagal memperbarui pengguna.' });
    }
  });

  app.delete('/api/users/:uid', requireAuth(['admin']), async (req: Request, res: Response) => {
    try {
      const prisma = getPrismaClient();
      if (!prisma || !isDatabaseReady()) {
        return res.status(503).json({ error: 'Database NeonDB belum terhubung.' });
      }
      await prisma.user.delete({ where: { uid: req.params.uid } });
      return res.json({ success: true });
    } catch (err) {
      console.error('Error deleting user:', err);
      return res.status(500).json({ error: 'Gagal menghapus pengguna.' });
    }
  });

  // --- On-Demand Seed & Brand Sync Endpoints ---
  app.post('/api/seed', requireAuth(['admin']), async (_req: Request, res: Response) => {
    const connected = isDatabaseReady() || (await connectDatabase());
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
      console.error('Error syncing Salatiga brand defaults:', err);
      return res.status(500).json({ error: 'Gagal menyinkronkan data default Salatiga.' });
    }
  });

  // Explicit JSON 404 & Error Guards for /api/* so API paths never fall through to SPA HTML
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
