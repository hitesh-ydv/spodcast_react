import { AnimatePresence, motion } from "framer-motion";
import { useRoom } from "@/context/RoomContext";

export default function RoomReactionsOverlay() {
  const { reactions } = useRoom();

  if (!reactions?.length) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed bottom-24 right-4 sm:right-8 z-[130] pointer-events-none flex flex-col items-end gap-2"
    >
      <AnimatePresence>
        {reactions.map((r) => (
          <motion.div
            key={r.id}
            initial={{ opacity: 0, y: 24, x: r.xOffset * 0.4, scale: 0.65 }}
            animate={{ opacity: 1, y: -32, x: r.xOffset * 0.2, scale: 1 }}
            exit={{ opacity: 0, y: -110, scale: 1.25 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center gap-2 bg-[#161622]/90 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 shadow-2xl"
          >
            <span className="text-xl leading-none">{r.emoji}</span>
            <span className="text-[11px] font-semibold text-zinc-200 max-w-[120px] truncate">
              {r.sender}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
