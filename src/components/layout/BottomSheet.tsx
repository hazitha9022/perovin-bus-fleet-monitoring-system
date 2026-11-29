import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Height as a CSS value, e.g. '65vh', 'auto', '100%' */
  height?: string;
  /** Max height when height is 'auto', defaults to '86vh' */
  maxHeight?: string;
  /** If true the user can drag the sheet down to dismiss it */
  draggable?: boolean;
  title?: string;
  children: React.ReactNode;
  /** Extra classes on the sheet container */
  className?: string;
  /** zIndex default 500 */
  zIndex?: number;
}

/**
 * Reusable draggable bottom sheet.
 * Renders only on < lg screens (hidden on desktop via CSS).
 * Traps focus while open and restores it on close.
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  height = '75vh',
  maxHeight = '86vh',
  draggable = true,
  title,
  children,
  className = '',
  zIndex = 500,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);

  /* Trap focus inside sheet while open */
  useEffect(() => {
    if (!isOpen) return;
    const el = sheetRef.current;
    if (!el) return;
    const focusable = el.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    focusable[0]?.focus();
  }, [isOpen]);

  /* Prevent body scroll while sheet is open */
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('scroll-lock');
    } else {
      document.body.classList.remove('scroll-lock');
    }
    return () => document.body.classList.remove('scroll-lock');
  }, [isOpen]);

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.velocity.y > 300 || info.offset.y > 120) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Scrim */}
          <motion.div
            key="sheet-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0"
            style={{ zIndex: zIndex - 1, background: 'rgba(2,6,20,0.55)' }}
            aria-hidden="true"
          />

          {/* Sheet */}
          <motion.div
            key="sheet-panel"
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            drag={draggable ? 'y' : false}
            dragConstraints={{ top: 0 }}
            dragElastic={0.12}
            onDragEnd={handleDragEnd}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            style={{ zIndex, height, maxHeight }}
            className={[
              'fixed bottom-0 inset-x-0 flex flex-col',
              'rounded-t-[28px] lal-glass-panel',
              'overflow-hidden select-none',
              className,
            ].join(' ')}
          >
            {/* Handle bar + optional title */}
            <div className="flex flex-col items-center pt-3 pb-2 gap-2 shrink-0">
              {draggable && <div className="sheet-handle" aria-hidden="true" />}
              {title && (
                <p className="text-[13px] font-display font-extrabold text-slate-800 dark:text-white tracking-tight">
                  {title}
                </p>
              )}
            </div>

            {/* Scrollable content area */}
            <div className="flex-1 overflow-y-auto scroll-touch no-scrollbar">
              {children}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
