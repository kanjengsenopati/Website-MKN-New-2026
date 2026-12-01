import { AlertCircle, CheckCircle2, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface AdminNoticeItem {
  id: number;
  type: 'ok' | 'err';
  title?: string;
  text: string;
}

export interface PendingDeleteAction {
  title: string;
  itemName: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void>;
}

interface AdminNoticeModalProps {
  notice: AdminNoticeItem | null;
  onDismissNotice: () => void;
  pendingDelete: PendingDeleteAction | null;
  isDeleting: boolean;
  onConfirmDelete: () => Promise<void>;
  onCancelDelete: () => void;
}

const AUTO_DISMISS_MS = 4200;

function inferNoticeTitle(notice: AdminNoticeItem): string {
  if (notice.title) return notice.title;
  if (notice.type === 'err') return 'Perhatian';
  const lower = notice.text.toLowerCase();
  if (lower.includes('dihapus')) return 'Data Berhasil Dihapus';
  if (lower.includes('diperbarui')) return 'Perubahan Diperbarui';
  if (lower.includes('ditambahkan') || lower.includes('diterbitkan')) {
    return 'Data Berhasil Ditambahkan';
  }
  return 'Perubahan Berhasil Disimpan';
}

export function AdminNoticeModal({
  notice,
  onDismissNotice,
  pendingDelete,
  isDeleting,
  onConfirmDelete,
  onCancelDelete,
}: AdminNoticeModalProps) {
  const activeMode = pendingDelete ? 'delete' : notice ? 'notice' : null;
  const [isVisible, setIsVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [remainingMs, setRemainingMs] = useState(AUTO_DISMISS_MS);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  // Trigger smooth entrance and focus when modal opens or changes item
  useEffect(() => {
    if (!activeMode) {
      setIsVisible(false);
      return;
    }
    setIsVisible(false);
    const raf = window.requestAnimationFrame(() => {
      setIsVisible(true);
      if (activeMode === 'delete') {
        cancelBtnRef.current?.focus();
      } else {
        primaryBtnRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeMode, notice?.id, pendingDelete?.itemName]);

  // Reset countdown when a new success notice arrives
  useEffect(() => {
    if (notice && notice.type === 'ok' && !pendingDelete) {
      setRemainingMs(AUTO_DISMISS_MS);
      setIsPaused(false);
    }
  }, [notice?.id, notice?.type, pendingDelete]);

  // Auto-dismiss timer for success notices (pauses on hover)
  useEffect(() => {
    if (!notice || notice.type !== 'ok' || pendingDelete || isPaused) return;

    const startedAt = Date.now();
    const timer = window.setTimeout(() => {
      onDismissNotice();
    }, remainingMs);

    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAt;
      setRemainingMs((prev) => Math.max(0, prev - elapsed));
    };
  }, [notice, pendingDelete, isPaused, remainingMs, onDismissNotice]);

  // Escape key dismissal
  useEffect(() => {
    if (!activeMode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (pendingDelete) {
        if (!isDeleting) onCancelDelete();
      } else if (notice) {
        onDismissNotice();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeMode, pendingDelete, isDeleting, notice, onCancelDelete, onDismissNotice]);

  if (!activeMode || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-notice-modal-title"
      className={`fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-[#1C1B18]/45 backdrop-blur-[2px] transition-opacity duration-[180ms] ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
      onClick={() => {
        if (pendingDelete) {
          if (!isDeleting) onCancelDelete();
        } else {
          onDismissNotice();
        }
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        style={{ transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)' }}
        className={`relative w-full max-w-md bg-white border border-[#E3DDD3] rounded-2xl shadow-[0_24px_60px_-16px_rgba(28,27,24,0.28)] overflow-hidden transition-[opacity,transform] duration-[180ms] ${
          isVisible ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-[0.96] translate-y-2'
        }`}
      >
        {pendingDelete ? (
          <div className="p-6 sm:p-7 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#FCECEB] border border-[#F2C6C2] text-[#B42318] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <button
                type="button"
                disabled={isDeleting}
                aria-label="Tutup dialog konfirmasi"
                onClick={onCancelDelete}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <h2
                id="admin-notice-modal-title"
                className="font-display text-2xl font-semibold text-[#1C1B18] leading-tight text-balance"
              >
                {pendingDelete.title}
              </h2>
              <div className="px-3.5 py-2.5 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl text-sm font-semibold text-[#1C1B18]">
                {pendingDelete.itemName}
              </div>
              <p className="text-sm text-[#666159] leading-relaxed">
                {pendingDelete.description}
              </p>
            </div>

            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={isDeleting}
                onClick={onCancelDelete}
                className="min-h-[44px] px-5 py-2.5 text-xs font-semibold bg-[#F2EFE9] text-[#1C1B18] border border-[#E3DDD3] rounded-xl hover:bg-[#EAE4D8] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={onConfirmDelete}
                className="min-h-[44px] px-5 py-2.5 text-xs font-semibold bg-[#B42318] text-white rounded-xl hover:bg-[#911B11] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isDeleting ? 'Menghapus...' : pendingDelete.confirmLabel || 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        ) : notice ? (
          <div className="p-6 sm:p-7 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                  notice.type === 'ok'
                    ? 'bg-[#E9F3EC] border-[#B9D8C2] text-[#1E4F2C]'
                    : 'bg-[#FCECEB] border-[#F2C6C2] text-[#B42318]'
                }`}
              >
                {notice.type === 'ok' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <AlertCircle className="w-6 h-6" />
                )}
              </div>
              <button
                type="button"
                aria-label="Tutup pemberitahuan"
                onClick={onDismissNotice}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <h2
                id="admin-notice-modal-title"
                className="font-display text-2xl sm:text-[26px] font-semibold text-[#1C1B18] leading-tight text-balance"
              >
                {inferNoticeTitle(notice)}
              </h2>
              <p className="text-sm text-[#666159] leading-relaxed">{notice.text}</p>
            </div>

            <div className="pt-1 flex items-center justify-between gap-4">
              <span className="text-[11px] text-[#666159]">
                {notice.type === 'ok'
                  ? isPaused
                    ? 'Penutupan otomatis dijeda'
                    : 'Menutup otomatis dalam beberapa detik'
                  : 'Tutup untuk melanjutkan'}
              </span>
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={onDismissNotice}
                className={`min-h-[44px] px-6 py-2.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  notice.type === 'ok'
                    ? 'bg-[#1C1B18] text-[#FAF8F4] hover:bg-[#9A6B3F]'
                    : 'bg-[#B42318] text-white hover:bg-[#911B11]'
                }`}
              >
                {notice.type === 'ok' ? 'Oke' : 'Mengerti'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
