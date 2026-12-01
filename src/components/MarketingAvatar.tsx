import { useState } from 'react';
import { isSafeImageSrc } from '../lib/imageUpload';

export type MarketingAvatarSize = 'sm' | 'md' | 'lg' | 'xl';

interface MarketingAvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: MarketingAvatarSize;
  shape?: 'circle' | 'rounded';
  className?: string;
}

const SIZE_CLASSES: Record<MarketingAvatarSize, string> = {
  sm: 'w-8 h-8 text-[11px]',
  md: 'w-11 h-11 text-xs',
  lg: 'w-12 h-12 text-sm',
  xl: 'w-24 h-24 text-2xl',
};

export function getMarketingInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function MarketingAvatar({
  name,
  photoUrl,
  size = 'md',
  shape = 'circle',
  className = '',
}: MarketingAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmedUrl = typeof photoUrl === 'string' ? photoUrl.trim() : '';
  const canRenderImage =
    Boolean(trimmedUrl) && isSafeImageSrc(trimmedUrl) && failedUrl !== trimmedUrl;
  const sizeClass = SIZE_CLASSES[size];
  const radiusClass = shape === 'rounded' ? 'rounded-2xl' : 'rounded-full';

  if (canRenderImage) {
    return (
      <img
        src={trimmedUrl}
        alt={name?.trim() ? `Foto ${name.trim()}` : 'Foto staf marketing'}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(trimmedUrl)}
        className={`${sizeClass} ${radiusClass} object-cover object-top border border-[#E3DDD3] bg-[#EAE4D8] shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${radiusClass} bg-[#EAE4D8] text-[#7D5530] border border-[#E3DDD3] font-semibold tracking-tight inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getMarketingInitials(name)}
    </span>
  );
}
