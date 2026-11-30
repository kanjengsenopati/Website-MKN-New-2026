import { ArrowDown, ArrowUp, Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { formatWhatsAppDisplay, normalizeWhatsAppNumber } from '../lib/formatters';
import {
  estimateDataUrlBytes,
  formatBytesLabel,
  isDataImageUrl,
  isSafeImageSrc,
  processImageFile,
} from '../lib/imageUpload';
import type { MarketingContact } from '../types';
import { MarketingAvatar } from './MarketingAvatar';

interface AdminMarketingContactRowProps {
  contact: MarketingContact;
  index: number;
  total: number;
  onUpdate: (
    index: number,
    field: 'name' | 'whatsappNumber' | 'photoUrl',
    value: string,
  ) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
  onProcessingChange: (busy: boolean) => void;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function AdminMarketingContactRow({
  contact,
  index,
  total,
  onUpdate,
  onMove,
  onRemove,
  onProcessingChange,
  onFeedback,
}: AdminMarketingContactRowProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [localPhotoError, setLocalPhotoError] = useState<string | null>(null);
  const [uploadMeta, setUploadMeta] = useState<{
    width: number;
    height: number;
    compressedBytes: number;
  } | null>(null);

  const normalizedPreview = normalizeWhatsAppNumber(contact.whatsappNumber);
  const isWaValid = /^[0-9]{8,20}$/.test(normalizedPreview);

  const photoUrl = contact.photoUrl ?? '';
  const trimmedPhotoUrl = photoUrl.trim();
  const isUploadedDataUrl = isDataImageUrl(trimmedPhotoUrl);
  const isPhotoUrlInvalid = Boolean(trimmedPhotoUrl) && !isSafeImageSrc(trimmedPhotoUrl);
  const currentDataBytes = isUploadedDataUrl ? estimateDataUrlBytes(trimmedPhotoUrl) : 0;

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setLocalPhotoError(null);
    setIsProcessing(true);
    onProcessingChange(true);

    try {
      const processed = await processImageFile(file, 'avatar');
      setUploadMeta({
        width: processed.width,
        height: processed.height,
        compressedBytes: processed.compressedBytes,
      });
      onUpdate(index, 'photoUrl', processed.dataUrl);
      onFeedback(
        'ok',
        `Foto staf marketing dioptimalkan (${processed.width}×${processed.height} px · ${formatBytesLabel(processed.compressedBytes)}).`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal memproses foto dari perangkat.';
      setLocalPhotoError(message);
      onFeedback('err', message);
    } finally {
      setIsProcessing(false);
      onProcessingChange(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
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
        if (droppedFile) {
          void handleFile(droppedFile);
        }
      }}
      className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
        isDragging ? 'border-[#9A6B3F] bg-[#9A6B3F]/5' : 'bg-[#FAF8F4] border-[#E3DDD3]'
      }`}
    >
      {/* Top Row: Avatar Preview + Name + WhatsApp + Actions */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
        <div className="md:col-span-5 flex items-start gap-3">
          <div className="relative shrink-0 mt-4">
            <MarketingAvatar name={contact.name} photoUrl={trimmedPhotoUrl} size="lg" />
            {isProcessing && (
              <span className="absolute inset-0 rounded-full bg-[#1C1B18]/65 text-white flex items-center justify-center">
                <Loader2 className="w-4 h-4 animate-spin" />
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <label className="block text-[11px] font-medium text-[#666159] mb-1">
              <span className="font-mono text-[#9A6B3F] mr-1.5">
                {String(index + 1).padStart(2, '0')}.
              </span>
              Nama Marketing *
            </label>
            <input
              type="text"
              value={contact.name}
              onChange={(e) => onUpdate(index, 'name', e.target.value)}
              placeholder="Contoh: Raka Pratama"
              className="w-full px-3 py-2 text-sm bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
            />
          </div>
        </div>

        <div className="md:col-span-5">
          <label className="block text-[11px] font-medium text-[#666159] mb-1">
            Nomor WhatsApp (cth: 0812xxx atau 62812xxx) *
          </label>
          <input
            type="tel"
            value={contact.whatsappNumber}
            onChange={(e) => onUpdate(index, 'whatsappNumber', e.target.value)}
            placeholder="6281188990024"
            className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F]"
          />
          {contact.whatsappNumber.trim() !== '' && (
            <span
              className={`block text-[11px] font-mono mt-1 ${
                isWaValid ? 'text-[#2E6F40]' : 'text-[#B42318]'
              }`}
            >
              {isWaValid
                ? `Siap dipakai: ${formatWhatsAppDisplay(normalizedPreview)}`
                : 'Minimal 8 digit angka yang valid'}
            </span>
          )}
        </div>

        <div className="md:col-span-2 flex items-center justify-end gap-1.5 md:pt-5">
          <button
            type="button"
            aria-label="Geser ke atas"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            className="p-2 bg-white border border-[#E3DDD3] rounded-lg text-[#666159] hover:text-[#1C1B18] disabled:opacity-40 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Geser ke bawah"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            className="p-2 bg-white border border-[#E3DDD3] rounded-lg text-[#666159] hover:text-[#1C1B18] disabled:opacity-40 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={`Hapus ${contact.name || 'kontak'}`}
            onClick={() => onRemove(index)}
            className="p-2 bg-white border border-[#E3DDD3] rounded-lg text-[#B42318] hover:bg-[#FCECEB] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Photo Upload + Custom URL Controls */}
      <div className="pt-2.5 border-t border-[#E3DDD3]/80 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            id={fileInputId}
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E3DDD3] text-[#1C1B18] hover:border-[#9A6B3F] hover:text-[#9A6B3F] text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
          >
            {isProcessing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>{trimmedPhotoUrl ? 'Ganti Foto' : 'Unggah Foto'}</span>
          </button>

          {trimmedPhotoUrl && (
            <button
              type="button"
              onClick={() => {
                setUploadMeta(null);
                setLocalPhotoError(null);
                onUpdate(index, 'photoUrl', '');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#E3DDD3] text-[#B42318] hover:bg-[#FCECEB] text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus Foto</span>
            </button>
          )}
        </div>

        <div className="relative flex-1 min-w-0">
          <Link2 className="w-3.5 h-3.5 text-[#666159] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label={`URL foto staf ${contact.name || `#${index + 1}`}`}
            value={isUploadedDataUrl ? '' : photoUrl}
            onChange={(e) => {
              setUploadMeta(null);
              setLocalPhotoError(null);
              onUpdate(index, 'photoUrl', e.target.value);
            }}
            placeholder={
              isUploadedDataUrl
                ? 'Foto terunggah terkompresi — tempel URL baru untuk mengganti'
                : 'Atau tempel URL foto profil (https://...) — kosongkan untuk avatar inisial'
            }
            className="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
          />
        </div>

        {isUploadedDataUrl && (
          <span className="text-[11px] font-mono tabular-nums text-[#2E6F40] whitespace-nowrap shrink-0">
            {uploadMeta
              ? `${uploadMeta.width}×${uploadMeta.height} · ${formatBytesLabel(uploadMeta.compressedBytes)}`
              : `Terkompresi · ${formatBytesLabel(currentDataBytes)}`}
          </span>
        )}
      </div>

      {(localPhotoError || isPhotoUrlInvalid) && (
        <p className="text-[11px] font-medium text-[#B42318]">
          {localPhotoError ||
            'Format URL foto tidak valid. Gunakan tautan https://, jalur lokal (/...), atau unggah gambar JPG/PNG/WebP.'}
        </p>
      )}
    </div>
  );
}
