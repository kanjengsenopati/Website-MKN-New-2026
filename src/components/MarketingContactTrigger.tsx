import { ArrowUpRight, MessageCircle, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { formatWhatsAppDisplay } from '../lib/formatters';
import type { MarketingContact } from '../types';
import { MarketingAvatar } from './MarketingAvatar';

const POPOVER_OPEN_EVENT = 'kn-marketing-popover-open';
const POPOVER_WIDTH = 312;
const ESTIMATED_POPOVER_HEIGHT = 212;
const VIEWPORT_PADDING = 12;
const HOVER_CLOSE_DELAY_MS = 130;
const EXIT_ANIMATION_MS = 180;

export type MarketingContactTriggerVariant = 'compact' | 'modal' | 'list';

interface MarketingContactTriggerProps {
  contact: MarketingContact;
  waHref: string;
  variant: MarketingContactTriggerVariant;
  subtitle?: string;
}

interface PopoverCoords {
  left: number;
  top: number;
  placement: 'top' | 'bottom';
  caretLeft: number;
}

export function MarketingContactTrigger({
  contact,
  waHref,
  variant,
  subtitle,
}: MarketingContactTriggerProps) {
  const instanceId = useId();
  const popoverId = `${instanceId}-popover`;
  const triggerRef = useRef<HTMLAnchorElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const unmountTimerRef = useRef<number | null>(null);
  const lastPointerTypeRef = useRef<string>('mouse');

  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [openedByTouch, setOpenedByTouch] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords>({
    left: VIEWPORT_PADDING,
    top: VIEWPORT_PADDING,
    placement: 'top',
    caretLeft: POPOVER_WIDTH / 2,
  });

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearUnmountTimer = useCallback(() => {
    if (unmountTimerRef.current !== null) {
      window.clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
  }, []);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popoverWidth = Math.min(POPOVER_WIDTH, vw - VIEWPORT_PADDING * 2);
    const popoverHeight = popoverRef.current?.offsetHeight || ESTIMATED_POPOVER_HEIGHT;

    const spaceAbove = rect.top - VIEWPORT_PADDING;
    const spaceBelow = vh - rect.bottom - VIEWPORT_PADDING;
    const placement: 'top' | 'bottom' =
      spaceAbove >= popoverHeight + 10 || spaceAbove >= spaceBelow ? 'top' : 'bottom';

    const rawTop =
      placement === 'top' ? rect.top - popoverHeight - 10 : rect.bottom + 10;
    const clampedTop = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawTop, vh - popoverHeight - VIEWPORT_PADDING),
    );

    const triggerCenterX = rect.left + rect.width / 2;
    const rawLeft = triggerCenterX - popoverWidth / 2;
    const clampedLeft = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawLeft, vw - popoverWidth - VIEWPORT_PADDING),
    );

    const caretLeft = Math.max(
      20,
      Math.min(triggerCenterX - clampedLeft, popoverWidth - 20),
    );

    setCoords({
      left: clampedLeft,
      top: clampedTop,
      placement,
      caretLeft,
    });
  }, []);

  const openPopover = useCallback(
    (viaTouch = false) => {
      clearCloseTimer();
      clearUnmountTimer();
      window.dispatchEvent(new CustomEvent(POPOVER_OPEN_EVENT, { detail: instanceId }));
      setOpenedByTouch(viaTouch);
      setIsOpen(true);
      setIsMounted(true);
    },
    [clearCloseTimer, clearUnmountTimer, instanceId],
  );

  const closePopoverImmediate = useCallback(() => {
    clearCloseTimer();
    setIsOpen(false);
    setIsVisible(false);
    setOpenedByTouch(false);
    clearUnmountTimer();
    unmountTimerRef.current = window.setTimeout(() => {
      setIsMounted(false);
    }, EXIT_ANIMATION_MS);
  }, [clearCloseTimer, clearUnmountTimer]);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closePopoverImmediate();
    }, HOVER_CLOSE_DELAY_MS);
  }, [clearCloseTimer, closePopoverImmediate]);

  useLayoutEffect(() => {
    if (!isMounted) return;
    updatePosition();
    if (isOpen) {
      const rafId = window.requestAnimationFrame(() => {
        updatePosition();
        setIsVisible(true);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [isMounted, isOpen, updatePosition]);

  // Coordinate single active popover across all triggers
  useEffect(() => {
    const handleOtherOpen = (event: Event) => {
      const customEvent = event as CustomEvent<string>;
      if (customEvent.detail !== instanceId && (isOpen || isMounted)) {
        closePopoverImmediate();
      }
    };
    window.addEventListener(POPOVER_OPEN_EVENT, handleOtherOpen);
    return () => window.removeEventListener(POPOVER_OPEN_EVENT, handleOtherOpen);
  }, [instanceId, isOpen, isMounted, closePopoverImmediate]);

  // Reposition on scroll/resize and close on Escape or outside tap
  useEffect(() => {
    if (!isOpen) return;

    const handleReposition = () => {
      const triggerEl = triggerRef.current;
      if (!triggerEl) return;
      const rect = triggerEl.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        closePopoverImmediate();
        return;
      }
      updatePosition();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closePopoverImmediate();
        triggerRef.current?.focus();
      }
    };

    const handlePointerDownOutside = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      closePopoverImmediate();
    };

    window.addEventListener('scroll', handleReposition, { passive: true, capture: true });
    window.addEventListener('resize', handleReposition, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDownOutside);

    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isOpen, updatePosition, closePopoverImmediate]);

  useEffect(() => {
    return () => {
      clearCloseTimer();
      clearUnmountTimer();
    };
  }, [clearCloseTimer, clearUnmountTimer]);

  const handlePointerDown = (event: PointerEvent<HTMLAnchorElement>) => {
    lastPointerTypeRef.current = event.pointerType || 'mouse';
  };

  const handleMouseEnter = () => {
    if (lastPointerTypeRef.current === 'touch') return;
    openPopover(false);
  };

  const handleMouseLeave = () => {
    if (openedByTouch || lastPointerTypeRef.current === 'touch') return;
    scheduleClose();
  };

  const handleFocus = () => {
    if (lastPointerTypeRef.current === 'touch') return;
    openPopover(false);
  };

  const handleBlur = (event: FocusEvent<HTMLAnchorElement>) => {
    const nextFocused = event.relatedTarget as Node | null;
    if (nextFocused && popoverRef.current?.contains(nextFocused)) {
      return;
    }
    scheduleClose();
  };

  const handleTriggerClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const isTouchLike =
      lastPointerTypeRef.current === 'touch' ||
      lastPointerTypeRef.current === 'pen' ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(hover: none) and (pointer: coarse)').matches);

    if (isTouchLike) {
      event.preventDefault();
      if (isOpen) {
        closePopoverImmediate();
      } else {
        openPopover(true);
      }
    }
  };

  const formattedWa = formatWhatsAppDisplay(contact.whatsappNumber);

  const renderTriggerContent = () => {
    if (variant === 'compact') {
      return (
        <>
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <MarketingAvatar
              name={contact.name}
              photoUrl={contact.photoUrl}
              size="sm"
              className="transition-transform duration-150 group-hover:scale-105"
            />
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-[#1C1B18] leading-snug">
                {contact.name}
              </span>
              <span className="block text-[11px] font-mono tabular-nums text-[#666159] whitespace-nowrap mt-0.5">
                {formattedWa}
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1C1B18] text-[#FAF8F4] text-[11px] font-semibold rounded-lg group-hover:bg-[#9A6B3F] transition-colors whitespace-nowrap shrink-0">
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Chat WA</span>
          </span>
        </>
      );
    }

    if (variant === 'modal') {
      return (
        <>
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <MarketingAvatar
              name={contact.name}
              photoUrl={contact.photoUrl}
              size="md"
              className="transition-transform duration-150 group-hover:scale-105"
            />
            <div className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-[#1C1B18] leading-snug">
                {contact.name}
              </span>
              <span className="block text-xs font-mono tabular-nums text-[#666159] whitespace-nowrap mt-0.5">
                {formattedWa}
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1C1B18] text-[#FAF8F4] text-xs font-semibold rounded-lg group-hover:bg-[#9A6B3F] transition-colors whitespace-nowrap shrink-0">
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </span>
        </>
      );
    }

    // variant === 'list' (QuickContactSection)
    return (
      <>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <MarketingAvatar
            name={contact.name}
            photoUrl={contact.photoUrl}
            size="md"
            className="transition-transform duration-150 group-hover:scale-105"
          />
          <div className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[#1C1B18] leading-snug">
              {contact.name}
            </span>
            <span className="block text-xs font-mono tabular-nums text-[#666159] whitespace-nowrap mt-0.5">
              {formattedWa}
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C1B18] text-[#FAF8F4] text-[11px] font-semibold rounded-lg group-hover:bg-[#9A6B3F] transition-colors whitespace-nowrap shrink-0">
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Chat WA</span>
        </span>
      </>
    );
  };

  const triggerClassName =
    variant === 'compact'
      ? 'flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#F2EFE9]/75 border border-[#E3DDD3] rounded-xl hover:border-[#9A6B3F] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A6B3F] transition-colors group cursor-pointer'
      : variant === 'modal'
        ? 'flex items-center justify-between gap-3 p-3.5 bg-[#F2EFE9]/75 border border-[#E3DDD3] rounded-xl hover:border-[#9A6B3F] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A6B3F] transition-colors group cursor-pointer'
        : 'flex items-center justify-between gap-3 p-3 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl hover:border-[#9A6B3F] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A6B3F] transition-colors group cursor-pointer';

  const popoverWidthStyle =
    typeof window !== 'undefined'
      ? Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_PADDING * 2)
      : POPOVER_WIDTH;

  const popoverPortal =
    isMounted && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={`Profil kontak marketing ${contact.name}`}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={() => {
              if (!openedByTouch) scheduleClose();
            }}
            onBlur={(event) => {
              const nextFocused = event.relatedTarget as Node | null;
              if (
                nextFocused &&
                (popoverRef.current?.contains(nextFocused) ||
                  triggerRef.current?.contains(nextFocused))
              ) {
                return;
              }
              scheduleClose();
            }}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `${popoverWidthStyle}px`,
              zIndex: 80,
              transformOrigin: `${coords.caretLeft}px ${coords.placement === 'top' ? 'bottom' : 'top'}`,
              transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className={`transition-[opacity,transform] duration-[180ms] will-change-transform ${
              isVisible
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : coords.placement === 'top'
                  ? 'opacity-0 translate-y-1.5 scale-[0.97] pointer-events-none'
                  : 'opacity-0 -translate-y-1.5 scale-[0.97] pointer-events-none'
            }`}
          >
            {/* Hover bridge keeps pointer active between trigger and popover */}
            <div
              aria-hidden="true"
              className={`absolute left-0 right-0 h-3 ${
                coords.placement === 'top' ? '-bottom-3' : '-top-3'
              }`}
            />

            <div className="relative bg-white border border-[#E3DDD3] rounded-2xl shadow-[0_18px_40px_-14px_rgba(28,27,24,0.22)] p-4">
              {/* Directional Caret */}
              <span
                aria-hidden="true"
                style={{ left: `${coords.caretLeft - 6}px` }}
                className={`absolute w-3 h-3 bg-white border-[#E3DDD3] rotate-45 ${
                  coords.placement === 'top'
                    ? '-bottom-[7px] border-r border-b'
                    : '-top-[7px] border-l border-t'
                }`}
              />

              {/* Close button for touch/mobile accessibility */}
              <button
                type="button"
                aria-label={`Tutup pratinjau ${contact.name}`}
                onClick={closePopoverImmediate}
                className="sm:hidden absolute top-2.5 right-2.5 w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#666159] hover:text-[#1C1B18] hover:bg-[#F2EFE9] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-4">
                <MarketingAvatar
                  name={contact.name}
                  photoUrl={contact.photoUrl}
                  size="xl"
                  shape="rounded"
                  className="shadow-sm"
                />
                <div className="min-w-0 flex-1 pr-4 sm:pr-0">
                  <p className="text-[11px] font-mono text-[#9A6B3F] mb-0.5">
                    {subtitle || 'Marketing Resmi'}
                  </p>
                  <p className="text-base font-semibold text-[#1C1B18] leading-snug line-clamp-2">
                    {contact.name}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#666159] mt-1">
                    {formattedWa}
                  </p>
                </div>
              </div>

              <div className="mt-3.5 pt-3 border-t border-[#E3DDD3]">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => closePopoverImmediate()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1C1B18] hover:bg-[#9A6B3F] text-[#FAF8F4] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9A6B3F] focus-visible:ring-offset-2"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Chat WhatsApp</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-80" />
                </a>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <a
        ref={triggerRef}
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-expanded={isOpen}
        aria-controls={isMounted ? popoverId : undefined}
        onPointerDown={handlePointerDown}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleTriggerClick}
        className={triggerClassName}
      >
        {renderTriggerContent()}
      </a>
      {popoverPortal}
    </>
  );
}
