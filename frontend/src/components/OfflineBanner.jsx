import { WifiOff } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export default function OfflineBanner({ isOffline, isSlow = false }) {
  return (
    <AnimatePresence>
      {isOffline && (
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-2 px-4 py-2 rounded-full studio-gradient-btn text-white text-xs font-semibold shadow-2xl border border-white/15"
        >
          <WifiOff size={14} />
          <span>{isSlow ? "Slow network connection" : "You are offline"}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
