import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, X } from "lucide-react";
import { getArtistNames, getImageUrl } from "@/utils/media";
import { useSettings } from "@/context/SettingsContext";

const QUALITIES = [
  { label: "48 kbps", desc: "Data saver", index: 1 },
  { label: "96 kbps", desc: "Standard", index: 2 },
  { label: "160 kbps", desc: "High", index: 3 },
  { label: "320 kbps", desc: "Best", index: 4 },
];

export default function DownloadModal({ open, onClose, song, onDownload }) {
  const { settings, updateSetting } = useSettings();
  const [fileName, setFileName] = useState("");
  const [quality, setQuality] = useState(settings.downloadQuality || 4);
  const [remember, setRemember] = useState(true);

  useEffect(() => {
    if (!song) return;
    setFileName(song.name || "");
    setQuality(Number(settings.downloadQuality) || 4);
  }, [song, settings.downloadQuality]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const handleDownload = () => {
    if (remember) updateSetting("downloadQuality", quality);
    onDownload({ fileName: fileName.trim(), quality });
  };

  return (
    <AnimatePresence>
      {open && song && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto studio-scroll rounded-xl border border-white/10 bg-[#181818] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 sm:px-6 py-4">
              <h2 className="text-base font-bold text-white">Download Track</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-3.5 sm:gap-4 px-4 sm:px-6 py-4 sm:py-5">
              <img
                src={getImageUrl(song.image, 2)}
                alt={song.name}
                className="h-16 w-16 rounded-xl object-cover shadow-lg shrink-0"
              />
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-white">
                  {song.name}
                </h3>
                <p className="mt-0.5 truncate text-xs text-zinc-400">
                  {getArtistNames(song)}
                </p>
              </div>
            </div>

            <div className="px-4 sm:px-6 space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                  File Name
                </label>
                <input
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="Enter file name"
                  className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white outline-none focus:border-violet-500 transition"
                />
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-zinc-300">
                  Audio Quality
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {QUALITIES.map((q) => {
                    const active = quality === q.index;
                    return (
                      <button
                        key={q.index}
                        type="button"
                        onClick={() => setQuality(q.index)}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                          active
                            ? "border-violet-500 bg-violet-500/15 text-white"
                            : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-white"
                        }`}
                      >
                        <p className="text-sm font-semibold">{q.label}</p>
                        <p className="text-[11px] opacity-75">{q.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 accent-violet-500 rounded"
                />
                Remember my quality preference
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-2.5 border-t border-white/[0.08] px-4 sm:px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-white/[0.06] px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/[0.12] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-1.5 rounded-xl studio-gradient-btn px-5 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                <Download size={15} />
                Download
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
