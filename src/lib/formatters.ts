export function formatIdr(amount: number): string {
  if (amount >= 1_000_000_000) {
    const bio = amount / 1_000_000_000;
    return `Rp ${bio.toLocaleString('id-ID', {
      minimumFractionDigits: bio % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })} M`;
  }
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function formatIdrFull(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatFirestoreDate(value: unknown): string {
  if (!value) return 'Baru saja';
  try {
    if (typeof value === 'object' && value !== null && 'toDate' in value) {
      const date = (value as { toDate: () => Date }).toDate();
      return date.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
    if (value instanceof Date) {
      return value.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
    if (typeof value === 'string') {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
      }
    }
  } catch {
    return 'Baru saja';
  }
  return 'Baru saja';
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

export function calculateMonthlyKpr(
  priceIdr: number,
  dpPercent: number,
  annualRatePercent: number,
  tenorYears: number,
): number {
  const principal = priceIdr * (1 - dpPercent / 100);
  const monthlyRate = annualRatePercent / 100 / 12;
  const totalMonths = tenorYears * 12;
  if (monthlyRate <= 0 || totalMonths <= 0) return principal / Math.max(1, totalMonths);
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

