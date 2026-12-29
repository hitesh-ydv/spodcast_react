import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X, Plus, Check, Search, ListMusic } from "lucide-react";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import PlaylistMosaicCover from "./PlaylistMosaicCover";
import SmartImage from "./SmartImage";
import { getArtistNames, getImageUrl, getSongTitle } from "@/utils/media";

export default function PlaylistModal() {
  const navigate = useNavigate();
  const {
    playlists,
    modalState,
    closePlaylistModal,
    createPlaylist,
    updatePlaylist,
    addSongToPlaylist,
  } = useUserPlaylists();

  const { open, mode, song, playlist } = modalState;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [search, setSearch] = useState("");
  const [showInlineCreate, setShowInlineCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [addedIds, setAddedIds] = useState(() => new Set());

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && playlist) {
      setName(playlist.name || "");
      setDescription(playlist.description || "");
    } else {
      setName("");
      setDescription("");
    }
    setSearch("");
    setShowInlineCreate(false);
    setSubmitting(false);
    setAddedIds(new Set());
  }, [open, mode, playlist]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") closePlaylistModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closePlaylistModal]);

  const filteredPlaylists = useMemo(() => {
    if (!search.trim()) return playlists;
    const q = search.trim().toLowerCase();
    return playlists.filter((p) => (p.name || "").toLowerCase().includes(q));
  }, [playlists, search]);

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);

    if (mode === "edit" && playlist) {
      const updated = await updatePlaylist(playlist.id, { name, description });
      setSubmitting(false);
      if (updated) closePlaylistModal();
      return;
    }

    const created = await createPlaylist({
      name,
      description,
      initialSong: song || null,
    });
    setSubmitting(false);
    if (created) {
      closePlaylistModal();
      if (!song) {
        navigate(`/my-playlist/${created.id}`);
      }
    }
  };

  const handleAddToExisting = async (pl) => {
    if (!song || addedIds.has(pl.id)) return;
    const res = await addSongToPlaylist(pl.id, song);
    if (res?.ok) {
      setAddedIds((prev) => new Set(prev).add(pl.id));
    }
  };

  const heading =
    mode === "edit"
      ? "Edit Playlist"
      : mode === "add"
      ? "Add to Playlist"
      : "Create Playlist";

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closePlaylistModal}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="relative w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#181818] text-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/25 flex items-center justify-center text-violet-300 shrink-0">
                  <ListMusic size={16} />
                </span>
                <h2 className="text-base font-bold tracking-tight truncate">
                  {heading}
                </h2>
              </div>
              <button
                type="button"
                onClick={closePlaylistModal}
                aria-label="Close"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Song preview when creating with / adding a song */}
            {song && (
              <div className="flex items-center gap-3 px-4 sm:px-6 py-3 bg-white/[0.03] border-b border-white/[0.06] shrink-0">
                <SmartImage
                  src={getImageUrl(song.image, 1)}
                  alt={getSongTitle(song)}
                  className="w-10 h-10 rounded-md object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {getSongTitle(song)}
                  </p>
                  <p className="text-[11px] text-[#b3b3b3] truncate">
                    {getArtistNames(song)}
                  </p>
                </div>
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-6">
              {mode === "add" && !showInlineCreate ? (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowInlineCreate(true)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/30 text-left transition cursor-pointer btn-press"
                  >
                    <span className="w-11 h-11 rounded-md studio-gradient-btn flex items-center justify-center shrink-0">
                      <Plus size={20} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white">
                        New playlist
                      </p>
                      <p className="text-[11px] text-violet-200/80">
                        Create & add this song instantly
                      </p>
                    </div>
                  </button>

                  {playlists.length > 3 && (
                    <div className="flex items-center gap-2 h-9 px-3 rounded-lg bg-[#242424] focus-within:ring-1 focus-within:ring-violet-500/60">
                      <Search size={14} className="text-[#b3b3b3] shrink-0" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Find a playlist"
                        className="w-full bg-transparent text-xs text-white placeholder:text-[#9a9a9a] outline-none"
                      />
                    </div>
                  )}

                  {filteredPlaylists.length > 0 ? (
                    <div className="space-y-1 max-h-64 overflow-y-auto studio-scroll pr-0.5">
                      {filteredPlaylists.map((pl) => {
                        const isAdded = addedIds.has(pl.id);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => handleAddToExisting(pl)}
                            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.08] transition cursor-pointer text-left"
                          >
                            <PlaylistMosaicCover
                              images={pl.coverImages}
                              title={pl.name}
                              className="w-11 h-11 rounded-md"
                              iconSize={18}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-white truncate">
                                {pl.name}
                              </p>
                              <p className="text-[11px] text-[#b3b3b3] tabular-nums">
                                {pl.songCount || 0}{" "}
                                {(pl.songCount || 0) === 1 ? "song" : "songs"}
                              </p>
                            </div>
                            <span
                              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${
                                isAdded
                                  ? "bg-violet-500 text-white"
                                  : "bg-white/[0.08] text-[#b3b3b3]"
                              }`}
                            >
                              {isAdded ? <Check size={14} /> : <Plus size={14} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-center py-6 text-xs text-[#b3b3b3]">
                      {playlists.length === 0
                        ? "You haven't created any playlists yet."
                        : "No matching playlists."}
                    </p>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmitForm} className="space-y-4">
                  <div>
                    <label
                      htmlFor="playlist-name-input"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Name
                    </label>
                    <input
                      id="playlist-name-input"
                      type="text"
                      autoFocus
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="My Late Night Mix"
                      required
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#242424] border border-white/10 focus:border-violet-500 text-sm text-white placeholder:text-zinc-500 outline-none transition"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="playlist-desc-input"
                      className="block text-xs font-semibold text-zinc-300 mb-1.5"
                    >
                      Description <span className="text-zinc-500 font-normal">(optional)</span>
                    </label>
                    <textarea
                      id="playlist-desc-input"
                      rows={3}
                      maxLength={300}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Add an optional description..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#242424] border border-white/10 focus:border-violet-500 text-sm text-white placeholder:text-zinc-500 outline-none transition resize-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (mode === "add" && showInlineCreate) {
                          setShowInlineCreate(false);
                        } else {
                          closePlaylistModal();
                        }
                      }}
                      className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition cursor-pointer"
                    >
                      {mode === "add" && showInlineCreate ? "Back" : "Cancel"}
                    </button>
                    <button
                      type="submit"
                      disabled={!name.trim() || submitting}
                      className="px-5 py-2 rounded-full studio-gradient-btn text-xs font-semibold text-white disabled:opacity-50 transition cursor-pointer"
                    >
                      {submitting
                        ? "Saving..."
                        : mode === "edit"
                        ? "Save"
                        : song
                        ? "Create & Add"
                        : "Create"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
