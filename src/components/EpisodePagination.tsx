import React from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_TAP } from './MotionPrimitives';

interface EpisodePaginationProps {
  currentPage: number;
  totalPages: number;
  isXButton?: boolean;
  onPageChange: (page: number) => void;
}

export const EpisodePagination: React.FC<EpisodePaginationProps> = React.memo(({
  currentPage,
  totalPages,
  isXButton = false,
  onPageChange,
}) => {
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-1.5 pt-4 select-none">
      <motion.button
        type="button"
        whileTap={{ scale: 0.94 }}
        transition={SPRING_TAP}
        onClick={() => {
          triggerHaptic(6);
          onPageChange(currentPage - 1);
        }}
        disabled={currentPage === 1}
        aria-label="Previous page"
        className="w-9 h-9 rounded-xl bg-[#141416] border border-[#242426] text-zinc-300 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/10 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4" />
      </motion.button>

      <div className="flex items-center gap-1 text-xs font-semibold tabular-nums">
        {Array.from({ length: Math.min(totalPages, 7) }, (_, idx) => {
          let pageNum = idx + 1;
          if (totalPages > 7 && currentPage > 4) {
            pageNum = currentPage - 4 + idx;
            if (pageNum > totalPages) pageNum = totalPages - (6 - idx);
          }
          const isActive = currentPage === pageNum;
          return (
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={SPRING_TAP}
              key={pageNum}
              onClick={() => {
                triggerHaptic(6);
                onPageChange(pageNum);
              }}
              aria-label={`Page ${pageNum}`}
              aria-current={isActive ? 'page' : undefined}
              className={`w-9 h-9 rounded-xl transition-colors cursor-pointer flex items-center justify-center border ${
                isActive
                  ? isXButton
                    ? 'bg-[#EC4899] text-white border-[#EC4899] font-bold'
                    : 'bg-[#FACC15] text-black border-[#FACC15] font-bold'
                  : 'bg-[#141416] text-zinc-400 hover:text-white hover:bg-white/10 border-[#242426]'
              }`}
            >
              {pageNum}
            </motion.button>
          );
        })}
      </div>

      <motion.button
        type="button"
        whileTap={{ scale: 0.94 }}
        transition={SPRING_TAP}
        onClick={() => {
          triggerHaptic(6);
          onPageChange(currentPage + 1);
        }}
        disabled={currentPage === totalPages}
        aria-label="Next page"
        className="w-9 h-9 rounded-xl bg-[#141416] border border-[#242426] text-zinc-300 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-white/10 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
      >
        <ChevronRight className="w-4 h-4" />
      </motion.button>
    </div>
  );
});
