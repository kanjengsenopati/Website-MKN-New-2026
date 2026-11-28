import { Image as ImageIcon, Link2, Loader2, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import {
  estimateDataUrlBytes,
  formatBytesLabel,
  isDataImageUrl,
  processImageFile,
  type ImageUploadProfile,
} from '../lib/imageUpload';
import { ASSET_IMAGE_LIBRARY } from '../types';
import { ResilientImage } from './ResilientImage';

interface AdminImageFieldProps {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  profile?: ImageUploadProfile;
  compact?: boolean;
  allowClear?: boolean;
  helperText?: string;
  fallbackUrl?: string;
  onProcessingChange?: (busy: boolean) => void;
  onFeedback?: (type: 'ok' | 'err', text: string) => void;
}

export function AdminImageField({
  label,
  value,
  onChange,
  profile = 'standard',
  compact = false,
  allowClear = false,
  helperText,
  fallbackUrl,
  onProcessingChange,
  onFeedback,
}: AdminImageFieldProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [uploadMeta, setUploadMeta] = useState<{
    width: number;
    height: number;
    originalBytes: number;
    compressedBytes: number;
    format: 'webp' | 'jpeg';
  } | null>(null);

  const isPresetAsset = ASSET_IMAGE_LIBRARY.some((asset) => asset.url === value);
  const isUploadedDataUrl = isDataImageUrl(value);
  const currentDataBytes = isUploadedDataUrl ? estimateDataUrlBytes(value) : 0;

  const sortedAssets =
    profile === 'panorama'
      ? [
          ...ASSET_IMAGE_LIBRARY.filter((a) => a.type === 'panorama'),
          ...ASSET_IMAGE_LIBRARY.filter((a) => a.type !== 'panorama'),
        ]
      : ASSET_IMAGE_LIBRARY;

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setLocalError(null);
    setIsProcessing(true);
    onProcessingChange?.(true);

    try {
      const processed = await processImageFile(file, profile);
      setUploadMeta({
        width: processed.width,
        height: processed.height,
        originalBytes: processed.originalBytes,
        compressedBytes: processed.compressedBytes,
        format: processed.format,
      });
      onChange(processed.dataUrl);
      onFeedback?.(
        'ok',
        `Gambar dioptimalkan (${processed.width}×${processed.height} px · ${formatBytesLabel(processed.compressedBytes)}).`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal memproses gambar dari perangkat.';
      setLocalError(message);
      onFeedback?.('err', message);
    } finally {
      setIsProcessing(false);
      onProcessingChange?.(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className={
            compact
              ? 'block text-[11px] font-medium text-[#666159]'
              : 'block text-xs font-medium text-[#1C1B18]'
          }
        >
          {label}
        </label>
        {isUploadedDataUrl && (
          <span className="text-[11px] font-mono tabular-nums text-[#2E6F40]">
            {uploadMeta
              ? `${uploadMeta.width}×${uploadMeta.height} · ${formatBytesLabel(uploadMeta.compressedBytes)} (${uploadMeta.format.toUpperCase()})`
              : `Terkompresi · ${formatBytesLabel(currentDataBytes)}`}
          </span>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isProcessing) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (isProcessing) return;
          const droppedFile = e.dataTransfer.files?.[0];
          void handleFile(droppedFile);
        }}
        className={`rounded-xl border transition-colors ${
          isDragging
            ? 'border-[#9A6B3F] bg-[#9A6B3F]/5'
            : 'border-[#E3DDD3] bg-[#FAF8F4]'
        } ${compact ? 'p-2.5' : 'p-3.5'}`}
      >
        <div
          className={`flex flex-col ${
            compact ? 'sm:flex-row sm:items-start gap-3' : 'md:flex-row md:items-start gap-4'
          }`}
        >
          {/* Live Thumbnail Preview + Drop Target */}
          <div
            className={`relative overflow-hidden rounded-lg border border-[#E3DDD3] shrink-0 ${
              profile === 'logo' ? 'bg-white' : 'bg-[#EFECE6]'
            } ${
              compact ? 'w-full sm:w-28 aspect-[16/10]' : 'w-full md:w-44 aspect-[16/10]'
            }`}
          >
            {profile === 'logo' && !value ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center text-[11px] text-[#666159]">
                <ImageIcon className="w-5 h-5 text-[#9A6B3F] mb-1 stroke-[1.5]" />
                <span>Belum ada logo</span>
              </div>
            ) : (
              <ResilientImage
                key={value || 'empty'}
                src={value}
                alt={label}
                className={
                  profile === 'logo'
                    ? 'w-full h-full object-contain p-2'
                    : 'w-full h-full object-cover'
                }
                fallbackTitle="Pratinjau Gambar"
              />
            )}
            {isProcessing && (
              <div className="absolute inset-0 bg-[#1C1B18]/65 text-white flex flex-col items-center justify-center gap-1.5 p-2 text-center">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-[11px] font-medium">Mengompresi...</span>
              </div>
            )}
          </div>

          {/* 3-Source Media Controls: Device Upload + Asset Preset + Custom URL */}
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                id={inputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={isProcessing}
                onChange={(e) => void handleFile(e.target.files?.[0])}
                className="sr-only"
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  compact
                    ? 'px-2.5 py-1.5 text-[11px] bg-[#9A6B3F] text-white hover:bg-[#7D5530]'
                    : 'px-3 py-1.5 text-xs bg-[#9A6B3F] text-white hover:bg-[#7D5530]'
                }`}
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isUploadedDataUrl ? 'Ganti Gambar' : 'Unggah dari Perangkat'}</span>
              </button>

              <span className="text-[11px] text-[#666159]">
                atau seret foto JPG/PNG/WebP ke kotak ini
              </span>

              {allowClear && value && (
                <button
                  type="button"
                  onClick={() => {
                    setUploadMeta(null);
                    setLocalError(null);
                    onChange('');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#B42318] hover:bg-[#FCECEB] bg-white border border-[#E3DDD3] rounded-lg whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hapus Logo</span>
                </button>
              )}

              {isUploadedDataUrl && fallbackUrl && !allowClear && (
                <button
                  type="button"
                  onClick={() => {
                    setUploadMeta(null);
                    setLocalError(null);
                    onChange(fallbackUrl);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#666159] hover:text-[#1C1B18] bg-white border border-[#E3DDD3] rounded-lg whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <ImageIcon className="w-3.5 h-3.5 text-[#666159] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label={`Pilih aset bawaan untuk ${label}`}
                  value={value}
                  onChange={(e) => {
                    setUploadMeta(null);
                    setLocalError(null);
                    onChange(e.target.value);
                  }}
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18]"
                >
                  {!value && <option value="">Tanpa gambar (teks saja)</option>}
                  {value && !isPresetAsset && (
                    <option value={value}>
                      {isUploadedDataUrl
                        ? 'Gambar Diunggah (Terkompresi)'
                        : 'URL Gambar Kustom'}
                    </option>
                  )}
                  {sortedAssets.map((asset) => (
                    <option key={asset.url} value={asset.url}>
                      {asset.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <Link2 className="w-3.5 h-3.5 text-[#666159] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label={`URL gambar untuk ${label}`}
                  value={isUploadedDataUrl ? '' : value}
                  onChange={(e) => {
                    setUploadMeta(null);
                    setLocalError(null);
                    onChange(e.target.value);
                  }}
                  placeholder={
                    isUploadedDataUrl
                      ? 'Terunggah terkompresi — tempel URL baru untuk ganti'
                      : 'Atau tempel URL gambar kustom...'
                  }
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18]"
                />
              </div>
            </div>

            {helperText && !localError && (
              <p className="text-[11px] text-[#666159]">{helperText}</p>
            )}
            {localError && <p className="text-[11px] font-medium text-[#B42318]">{localError}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
