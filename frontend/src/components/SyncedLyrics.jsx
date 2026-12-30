import { useEffect, useMemo, useState } from "react";
import { AlignLeft, Copy, Radio } from "lucide-react";
import SyncedLyricsModal from "@/components/SyncedLyricsModal";
import { parseLrc, splitPlainLyrics } from "@/utils/lyrics";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";

const PREVIEW_LINES = 4;

export default function SyncedLyrics({
  songId,
  song,
  lyricsData,
  dominantRgb,
  isLoading = false,
}) {
  const [showMore, setShowMore] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  const syncedLines = useMemo(
    () => parseLrc(lyricsData?.syncedLyrics),
    [lyricsData?.syncedLyrics]
  );
  const hasSynced = syncedLines.length > 0;

  const lines = useMemo(() => {
    const plain = splitPlainLyrics(lyricsData?.lyrics);
    if (plain.length > 0) return plain;
    return syncedLines.map((l) => l.text);
  }, [lyricsData?.lyrics, syncedLines]);

  useEffect(() => {
    setShowMore(false);
    setSyncModalOpen(false);
  }, [songId]);

  const handleCopy = async () => {
    if (!lines.length) return;
    const ok = await copyToClipboard(lines.join("\n"));
    if (ok) notify.success("Lyrics copied", { id: "lyrics" });
    else notify.error("Couldn't copy lyrics", { id: "lyrics" });
  };

  if (isLoading) return null;

  if (lyricsData?.instrumental && lines.length === 0) {
    return (
      <section className="px-4 sm:px-6 md:px-8 2xl:px-10 mt-2 max-w-3xl 2xl:max-w-4xl">
        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] px-5 py-4 text-sm text-zinc-300">
          Instrumental track — no lyrics.
        </div>
      </section>
    );
  }

  if (lines.length === 0) return null;

  const displayedLines = showMore ? lines : lines.slice(0, PREVIEW_LINES);

  return (
    <section className="px-4 sm:px-6 md:px-8 2xl:px-10 mt-2 max-w-3xl 2xl:max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
          <AlignLeft size={18} className="text-violet-400" />
          Lyrics
        </h2>

        <div className="flex items-center gap-2">
          {hasSynced && (
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-xs font-semibold text-emerald-200 transition cursor-pointer btn-press"
            >
              <Radio size={12} />
              Sync
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition cursor-pointer btn-press"
          >
            <Copy size={12} />
            Copy
          </button>
        </div>
      </div>

      <div
        data-selectable="true"
        className="space-y-1.5 text-base md:text-lg font-medium text-zinc-200/90 leading-relaxed"
      >
        {displayedLines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>

      {lines.length > PREVIEW_LINES && (
        <button
          type="button"
          onClick={() => setShowMore((s) => !s)}
          className="mt-4 text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer"
        >
          {showMore ? "Show less" : `Show more (${lines.length} lines)`}
        </button>
      )}

      <SyncedLyricsModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        song={song}
        songId={songId}
        lyricsData={lyricsData}
        dominantRgb={dominantRgb}
      />
    </section>
  );
}
