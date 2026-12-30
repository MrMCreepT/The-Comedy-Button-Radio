import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Share, PlusSquare, Download, Check } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { SPRING_SHEET, SPRING_TAP } from './MotionPrimitives';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isIOS: boolean;
  onInstall: () => Promise<boolean>;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  isOpen,
  onClose,
  isInstallable,
  isIOS,
  onInstall,
}) => {
  const modalRef = useModalA11y<HTMLDivElement>({ isOpen, onClose });

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          data-no-swipe="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-black border-t border-x border-[#1F1F22] rounded-t-2xl flex flex-col overflow-hidden text-white"
          >
            {/* Grab Handle */}
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-9 h-1 rounded-full bg-white/20" />
            </div>

            {/* Clean Header */}
            <div className="px-5 pt-2 pb-3.5 border-b border-[#1F1F22] flex items-center justify-between gap-3">
              <h3 id="pwa-install-title" className="text-base font-bold text-white tracking-tight">
                Install App
              </h3>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_TAP}
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-black border border-[#1F1F22] hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close install dialog"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Body */}
            <div className="px-5 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/pwa-192x192.png"
                  alt="The Comedy Button"
                  className="w-12 h-12 rounded-xl border border-[#1F1F22] object-cover shrink-0 bg-black"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">The Comedy Button</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    24/7 Live Radio · Offline Archive
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black border border-[#1F1F22] divide-y divide-[#1F1F22] text-xs text-zinc-300">
                <div className="px-3.5 py-2.5 flex items-center gap-2.5">
                  <Check className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                  <span>Full-screen app experience with lock-screen controls</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center gap-2.5">
                  <Check className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                  <span>Offline episode caching for flights and commutes</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center gap-2.5">
                  <Check className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                  <span>One-tap launch straight from your home screen</span>
                </div>
              </div>

              {isInstallable ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_TAP}
                  onClick={async () => {
                    const ok = await onInstall();
                    if (ok) onClose();
                  }}
                  className="w-full min-h-[46px] px-5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-black font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download & Install App</span>
                </motion.button>
              ) : isIOS ? (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-400 font-semibold">
                    Install on iPhone or iPad
                  </p>
                  <div className="rounded-xl bg-black border border-[#1F1F22] divide-y divide-[#1F1F22] text-xs text-zinc-300">
                    <div className="px-3.5 py-3 flex items-center gap-3">
                      <span className="w-5 h-5 rounded-full bg-[#FACC15] text-black font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                        1
                      </span>
                      <span className="flex items-center gap-1.5 flex-wrap">
                        Tap <Share className="w-3.5 h-3.5 text-[#FACC15] inline" /> <strong>Share</strong> in Safari
                      </span>
                    </div>
                    <div className="px-3.5 py-3 flex items-center gap-3">
                      <span className="w-5 h-5 rounded-full bg-[#FACC15] text-black font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                        2
                      </span>
                      <span className="flex items-center gap-1.5 flex-wrap">
                        Tap <PlusSquare className="w-3.5 h-3.5 text-white inline" /> <strong>Add to Home Screen</strong>
                      </span>
                    </div>
                    <div className="px-3.5 py-3 flex items-center gap-3">
                      <span className="w-5 h-5 rounded-full bg-[#FACC15] text-black font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                        3
                      </span>
                      <span>
                        Tap <strong>Add</strong> in the top right
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full min-h-[42px] rounded-xl bg-black border border-[#1F1F22] hover:bg-white/5 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Open your browser menu and choose <strong className="text-white">Install App</strong> or <strong className="text-white">Add to Home Screen</strong> to install this app on your device.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full min-h-[42px] rounded-xl bg-black border border-[#1F1F22] hover:bg-white/5 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
