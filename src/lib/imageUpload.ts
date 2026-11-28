import type { Unit } from '../types';

export const MAX_IMAGE_STRING_LENGTH = 350_000;
export const MAX_FIRESTORE_DOC_BYTES = 880_000;

export type ImageUploadProfile = 'standard' | 'panorama' | 'logo';

export interface UploadedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  format: 'webp' | 'jpeg';
}

const ACCEPTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const ACCEPTED_EXTENSION_RE = /\.(jpe?g|png|webp|avif)$/i;

const PROFILE_CONFIG: Record<
  ImageUploadProfile,
  {
    maxWidth: number;
    maxHeight: number;
    targetMaxBytes: number;
    hardMaxChars: number;
  }
> = {
  standard: {
    maxWidth: 1280,
    maxHeight: 960,
    targetMaxBytes: 105 * 1024,
    hardMaxChars: 245_000,
  },
  panorama: {
    maxWidth: 1600,
    maxHeight: 900,
    targetMaxBytes: 185 * 1024,
    hardMaxChars: 340_000,
  },
  logo: {
    maxWidth: 400,
    maxHeight: 160,
    targetMaxBytes: 45 * 1024,
    hardMaxChars: 120_000,
  },
};

export function isDataImageUrl(url: string): boolean {
  return typeof url === 'string' && url.startsWith('data:image/');
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return new TextEncoder().encode(dataUrl).length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 100) return `${kb.toFixed(1).replace(/\.0$/, '')} KB`;
  return `${Math.round(kb)} KB`;
}

export function estimatePayloadBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
}

export function estimateUnitPayloadBytes(unit: Unit): number {
  return estimatePayloadBytes(unit);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Berkas gambar rusak atau tidak dapat dibaca oleh browser.'));
    };
    img.src = objectUrl;
  });
}

function renderScaledCandidate(
  img: HTMLImageElement,
  width: number,
  height: number,
  targetMaxBytes: number,
  hardMaxChars: number,
): { dataUrl: string; format: 'webp' | 'jpeg'; bytes: number } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan kanvas gambar.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // Check whether browser natively supports WebP encoding
  const webpProbe = canvas.toDataURL('image/webp', 0.8);
  const supportsWebp = webpProbe.startsWith('data:image/webp');
  const format: 'webp' | 'jpeg' = supportsWebp ? 'webp' : 'jpeg';
  const mime = supportsWebp ? 'image/webp' : 'image/jpeg';

  if (!supportsWebp) {
    // Fill light architectural backdrop before JPEG encoding for transparent PNG/WebP sources
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#FAF8F4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }

  const qualities = [0.82, 0.72, 0.62, 0.52, 0.42];
  let bestUrl = '';
  let bestBytes = Infinity;

  for (const q of qualities) {
    const candidate = canvas.toDataURL(mime, q);
    const bytes = estimateDataUrlBytes(candidate);
    bestUrl = candidate;
    bestBytes = bytes;
    if (bytes <= targetMaxBytes && candidate.length <= hardMaxChars) {
      break;
    }
  }

  return { dataUrl: bestUrl, format, bytes: bestBytes };
}

export async function processImageFile(
  file: File,
  profile: ImageUploadProfile = 'standard',
): Promise<UploadedImageResult> {
  const mime = (file.type || '').toLowerCase();
  const isValidType =
    ACCEPTED_MIME_TYPES.has(mime) || (!mime && ACCEPTED_EXTENSION_RE.test(file.name));

  if (!isValidType) {
    throw new Error('Format gambar harus JPG, PNG, WebP, atau AVIF.');
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Ukuran file sumber melebihi batas 15 MB. Pilih file yang lebih kecil.');
  }

  const img = await loadImageFromFile(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  if (!naturalW || !naturalH) {
    throw new Error('Dimensi gambar tidak valid.');
  }

  const cfg = PROFILE_CONFIG[profile];
  const scale = Math.min(1, cfg.maxWidth / naturalW, cfg.maxHeight / naturalH);
  let targetW = Math.max(1, Math.round(naturalW * scale));
  let targetH = Math.max(1, Math.round(naturalH * scale));

  let result = renderScaledCandidate(
    img,
    targetW,
    targetH,
    cfg.targetMaxBytes,
    cfg.hardMaxChars,
  );

  // Second pass downscale if still heavier than desired target
  if (result.bytes > cfg.targetMaxBytes || result.dataUrl.length > cfg.hardMaxChars) {
    targetW = Math.max(320, Math.round(targetW * 0.78));
    targetH = Math.max(200, Math.round(targetH * 0.78));
    result = renderScaledCandidate(
      img,
      targetW,
      targetH,
      cfg.targetMaxBytes,
      cfg.hardMaxChars,
    );
  }

  if (result.dataUrl.length > MAX_IMAGE_STRING_LENGTH) {
    throw new Error(
      `Hasil kompresi (${formatBytesLabel(result.bytes)}) masih melebihi batas penyimpanan aman per gambar. Gunakan foto beresolusi lebih sederhana.`,
    );
  }

  return {
    dataUrl: result.dataUrl,
    width: targetW,
    height: targetH,
    originalBytes: file.size,
    compressedBytes: result.bytes,
    format: result.format,
  };
}
