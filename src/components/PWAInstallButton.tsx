import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallModal } from './PWAInstallModal';
import { triggerHaptic } from '../utils/haptics';
import { SPRING_TAP } from './MotionPrimitives';

interface PWAInstallButtonProps {
  className?: string;
  accentColor?: 'yellow' | 'pink';
  variant?: 'navbar' | 'pill' | 'banner';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  accentColor = 'yellow',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  // Only render when the user has not installed the PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    triggerHaptic(8);
    if (isInstallable) {
      const outcome = await install();
      if (!outcome) {
        setShowModal(true);
      }
    } else {
      setShowModal(true);
    }
  };

  return (
    <>
      <motion.button
        type="button"
        whileTap={{ scale: 0.94 }}
        transition={SPRING_TAP}
        onClick={handleClick}
        className={`h-9 px-3 rounded-full bg-black hover:bg-[#0A0A0A] border border-[#1F1F22] text-neutral-200 hover:text-white inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap will-change-transform ${className}`}
        title="Install App"
        aria-label="Install App"
      >
        <Download
          className={`w-3.5 h-3.5 shrink-0 ${
            accentColor === 'pink' ? 'text-[#EC4899]' : 'text-[#FACC15]'
          }`}
        />
        <span>Install</span>
      </motion.button>

      <PWAInstallModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        isInstallable={isInstallable}
        isIOS={isIOS}
        onInstall={install}
      />
    </>
  );
};
