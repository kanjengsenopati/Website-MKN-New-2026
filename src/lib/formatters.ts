import type { KprSettings } from '../types';

const INDONESIAN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function formatThousandDots(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString();
  return `${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

export function parseNominalDigits(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isSafeInteger(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export function formatNominalInput(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return formatThousandDots(amount);
}

export function formatIdr(amount: number): string {
  return `Rp ${formatThousandDots(amount)}`;
}

export function formatIdrFull(amount: number): string {
  return `Rp ${formatThousandDots(amount)}`;
}

function parseDateValue(value: unknown): Date | null {
  if (!value) return null;
  try {
    if (typeof value === 'object' && value !== null && 'toDate' in value) {
      const date = (value as { toDate: () => Date }).toDate();
      return Number.isNaN(date.getTime()) ? null : date;
    }
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === 'number') {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (ymdMatch) {
        const [, yearStr, monthStr, dayStr] = ymdMatch;
        const localDate = new Date(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
        return Number.isNaN(localDate.getTime()) ? null : localDate;
      }
      const parsed = new Date(trimmed);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function formatDateDdMmmYyyy(value: unknown, fallback = 'Baru saja'): string {
  const date = parseDateValue(value);
  if (!date) return fallback;
  const day = String(date.getDate()).padStart(2, '0');
  const month = INDONESIAN_MONTHS_SHORT[date.getMonth()] ?? 'Jan';
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

export function formatFirestoreDate(value: unknown): string {
  return formatDateDdMmmYyyy(value, 'Baru saja');
}

export function slugifyId(prefix: string, raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${clean || 'item'}-${suffix}`;
}

export const DEFAULT_KPR_SETTINGS: KprSettings = {
  annualInterestRatePercent: 6.5,
  minDpPercent: 10,
  defaultDpPercent: 20,
  maxDpPercent: 40,
  tenorOptionsYears: [10, 15, 20],
  defaultTenorYears: 15,
  rateNote: 'Suku bunga acuan KPR bank rekanan',
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function normalizeKprSettings(raw?: Partial<KprSettings> | null): KprSettings {
  const rateRaw = clampNumber(
    raw?.annualInterestRatePercent,
    0.5,
    25,
    DEFAULT_KPR_SETTINGS.annualInterestRatePercent,
  );
  const annualInterestRatePercent = Math.round(rateRaw * 100) / 100;

  const minDpPercent = Math.round(
    clampNumber(raw?.minDpPercent, 5, 60, DEFAULT_KPR_SETTINGS.minDpPercent),
  );
  const maxDpPercent = Math.round(
    clampNumber(
      raw?.maxDpPercent,
      minDpPercent,
      80,
      Math.max(minDpPercent, DEFAULT_KPR_SETTINGS.maxDpPercent),
    ),
  );
  const defaultDpPercent = Math.round(
    clampNumber(
      raw?.defaultDpPercent,
      minDpPercent,
      maxDpPercent,
      Math.min(maxDpPercent, Math.max(minDpPercent, DEFAULT_KPR_SETTINGS.defaultDpPercent)),
    ),
  );

  const rawTenors = Array.isArray(raw?.tenorOptionsYears)
    ? raw.tenorOptionsYears
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 35)
    : [];
  const tenorOptionsYears =
    rawTenors.length > 0
      ? Array.from(new Set(rawTenors)).sort((a, b) => a - b)
      : [...DEFAULT_KPR_SETTINGS.tenorOptionsYears];

  const candidateDefaultTenor = Math.round(
    Number(raw?.defaultTenorYears ?? DEFAULT_KPR_SETTINGS.defaultTenorYears),
  );
  let defaultTenorYears = tenorOptionsYears.includes(candidateDefaultTenor)
    ? candidateDefaultTenor
    : tenorOptionsYears[Math.floor(tenorOptionsYears.length / 2)] ?? tenorOptionsYears[0];

  if (!tenorOptionsYears.includes(defaultTenorYears)) {
    defaultTenorYears = tenorOptionsYears[0];
  }

  const rateNote =
    raw && 'rateNote' in raw
      ? String(raw.rateNote ?? '').trim().slice(0, 120)
      : (DEFAULT_KPR_SETTINGS.rateNote ?? '');

  return {
    annualInterestRatePercent,
    minDpPercent,
    defaultDpPercent,
    maxDpPercent,
    tenorOptionsYears,
    defaultTenorYears,
    rateNote,
  };
}

export function calculateLoanPrincipal(priceIdr: number, dpPercent: number): number {
  if (!Number.isFinite(priceIdr) || priceIdr <= 0) return 0;
  const safeDp = clampNumber(dpPercent, 0, 99, 0);
  return Math.round(priceIdr * (1 - safeDp / 100));
}

export function calculateMonthlyKpr(
  priceIdr: number,
  dpPercent: number,
  annualRatePercent: number,
  tenorYears: number,
): number {
  const principal = calculateLoanPrincipal(priceIdr, dpPercent);
  if (principal <= 0) return 0;
  const safeTenor = Math.max(1, Math.round(Number.isFinite(tenorYears) ? tenorYears : 15));
  const safeRate = Math.max(0, Number.isFinite(annualRatePercent) ? annualRatePercent : 0);
  const monthlyRate = safeRate / 100 / 12;
  const totalMonths = safeTenor * 12;
  if (monthlyRate <= 0) return Math.round(principal / totalMonths);
  const factor = Math.pow(1 + monthlyRate, totalMonths);
  return Math.round((principal * monthlyRate * factor) / (factor - 1));
}

export function normalizeWhatsAppNumber(raw: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`.slice(0, 20);
  }
  return digits.slice(0, 20);
}

export function formatWhatsAppDisplay(raw: string): string {
  const digits = normalizeWhatsAppNumber(raw);
  if (!digits) return '-';
  if (digits.startsWith('62') && digits.length >= 10) {
    const rest = digits.slice(2);
    const groups = rest.match(/.{1,4}/g) || [rest];
    return `+62 ${groups.join('-')}`;
  }
  return `+${digits}`;
}

export function buildUnitWhatsAppUrl(
  whatsappNumber: string,
  marketingName: string,
  unit: { name: string; typeLabel: string },
  developerName = 'Kemala Nawasena Residence',
): string {
  const normalized = normalizeWhatsAppNumber(whatsappNumber);
  const text = encodeURIComponent(
    `Halo ${marketingName}, saya tertarik berkonsultasi mengenai unit ${unit.name} (${unit.typeLabel}) di ${developerName}.`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}
