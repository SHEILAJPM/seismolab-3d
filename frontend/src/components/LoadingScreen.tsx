import { motion } from 'framer-motion';
import { LogoMark } from './Logo';

export function LoadingScreen({ message }: { message: string }) {
  return (
    <motion.div
      key="loading"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } }}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-bg"
      role="status"
      aria-live="polite"
    >
      <div className="relative">
        <motion.span
          className="absolute inset-0 rounded-[22px] bg-brand/25"
          animate={{ scale: [1, 1.6], opacity: [0.5, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
        />
        <motion.div animate={{ scale: [1, 1.05, 1] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}>
          <LogoMark size={72} className="relative rounded-[22px] shadow-[0_24px_50px_-16px_rgba(13,148,136,.55)]" />
        </motion.div>
      </div>
      <p className="mt-6 text-lg font-semibold tracking-tight">
        SEISMOLAB <span className="text-brand">3D</span>
      </p>
      <p className="mt-1 text-sm text-muted">{message}</p>
    </motion.div>
  );
}
