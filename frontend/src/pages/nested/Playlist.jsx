import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Play, Pause, Shuffle, Heart, MoreHorizontal, Share2, Check, Plus, Clock, Pin, PinOff } from "lucide-react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import TrackRow from "@/components/TrackRow";
import SmartImage from "@/components/SmartImage";
import Tooltip from "@/components/Tooltip";
import StudioLoader from "@/components/StudioLoader";
import DetailBackdrop from "@/components/DetailBackdrop";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useActivity } from "@/context/ActivityContext";
import { usePlaylist } from "@/hooks/service";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import { getArtistList, getImageUrl, getSongId } from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";
import { endSpodcastDrag, startSpodcastDrag } from "@/utils/dnd";

export default function Playlist() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: details, isLoading, error } = usePlaylist(id);
  const { saveToRecent } = useRecent();
  const { togglePlaylist, isPlaylistSaved, isLiked, toggleLike } = useLibrary();
  const { recordQuickPick, togglePinQuickPick, isPinned } = useQuickPicks();
  const { recordActivity } = useActivity();
  const {
    playSong,
    currentSong,
    isPlaying,
    togglePlayPause,
    setPlaylistSongs,
    setActiveCollectionKey,
    addToQueue,
  } = useAudio();

  const [theme, setTheme] = useState(DEFAULT_THEME);
  const songs = details?.songs || [];
  const imageUrl = getImageUrl(details?.image, 2);

  useEffect(() => {
    if (!details) return;
    recordActivity({
      id: details.id,
      type: "playlist",
      title: details.name,
      image: imageUrl,
    });
    let active = true;
    extractDominantColor(imageUrl).then((res) => {
      if (active) setTheme(res);
    });
    return () => {
      active = false;
    };
  }, [details?.id, imageUrl]);

  if (isLoading) return <StudioLoader label="Loading playlist" />;

  if (error || !details) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-xl font-bold text-white">Playlist unavailable</h2>
        <p className="text-sm text-zinc-400 mt-1 mb-5">
          {error?.message || "We couldn't load this playlist."}
        </p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="px-5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold text-white cursor-pointer"
        >
          Go back
        </button>
      </div>
    );
  }

  const saved = isPlaylistSaved(details.id);
  const pinned = isPinned("playlist", details.id);
  const isCurrentInList = songs.some((s) => getSongId(s) === getSongId(currentSong));
  const isListPlaying = isCurrentInList && isPlaying;

  const rememberPlaylist = () => {
    const payload = {
      id: details.id,
      type: "playlist",
      name: details.name,
      image: imageUrl,
      artists: getArtistList(details),
    };
    saveToRecent(payload);
    recordQuickPick(payload);
  };

  const handlePlayAll = () => {
    if (songs.length === 0) return;
    rememberPlaylist();
    setPlaylistSongs(songs);
    setActiveCollectionKey(`playlist:${details.id}`);
    if (isCurrentInList) {
      togglePlayPause();
    } else {
      playSong(getSongId(songs[0]), songs, true);
    }
  };

  const handleShufflePlay = () => {
    if (songs.length === 0) return;
    rememberPlaylist();
    const shuffled = [...songs].sort(() => Math.random() - 0.5);
    setPlaylistSongs(shuffled);
    playSong(getSongId(shuffled[0]), shuffled, true);
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) notify.success("Playlist link copied", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  return (
    <DetailBackdrop theme={theme}>
      {/* Hero */}
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-left gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 2xl:px-10 pt-6 sm:pt-8 md:pt-10 pb-6">
        <div
          draggable
          onDragStart={(e) => startSpodcastDrag(e, details, "playlist")}
          onDragEnd={endSpodcastDrag}
          title="Drag to Your Library"
          className="cursor-grab active:cursor-grabbing shrink-0 rounded-2xl transition-transform duration-200 hover:scale-[1.02]"
        >
          <SmartImage
            src={imageUrl}
            alt={details.name}
            eager
            className="w-40 h-40 sm:w-44 sm:h-44 md:w-52 md:h-52 xl:w-60 xl:h-60 2xl:w-64 2xl:h-64 rounded-2xl object-cover shadow-[0_18px_50px_rgba(0,0,0,0.65)] border border-white/10 shrink-0 pointer-events-none"
          />
        </div>

        <div className="min-w-0 space-y-2">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-zinc-200/80">
            Playlist
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl xl:text-6xl 2xl:text-7xl font-black tracking-tight text-white line-clamp-2 leading-tight">
            {details.name}
          </h1>
          {details.description && (
            <p className="text-sm text-zinc-300/85 line-clamp-2 max-w-2xl">
              {details.description}
            </p>
          )}
          <p className="text-xs font-semibold text-zinc-300 pt-1 tabular-nums">
            {details.songCount || songs.length}{" "}
            {(details.songCount || songs.length) === 1 ? "song" : "songs"}
          </p>
        </div>
      </div>

      {/* Spotify-style tinted wash behind Action Bar & Top Tracks */}
      <div
        className="relative"
        style={{ background: theme.contentScrim }}
      >
        {/* Action Bar */}
        <div className="flex items-center gap-3 px-4 sm:px-6 md:px-8 2xl:px-10 pt-5 pb-5">
        <button
          type="button"
          onClick={handlePlayAll}
          aria-label={isListPlaying ? "Pause playlist" : "Play playlist"}
          className="w-13 h-13 rounded-full studio-gradient-btn text-white flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          {isListPlaying ? (
            <Pause size={22} fill="currentColor" />
          ) : (
            <Play size={22} fill="currentColor" className="translate-x-[1px]" />
          )}
        </button>

        <Tooltip content="Shuffle play">
          <button
            type="button"
            onClick={handleShufflePlay}
            aria-label="Shuffle play"
            className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer"
          >
            <Shuffle size={18} />
          </button>
        </Tooltip>

        <Tooltip content={saved ? "Remove from Library" : "Save to Library"}>
          <button
            type="button"
            onClick={() => togglePlaylist(details)}
            aria-label={saved ? "Remove playlist" : "Save playlist"}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer active:scale-95 border ${
              saved
                ? "bg-violet-500/20 border-violet-500/40 text-violet-300"
                : "bg-white/[0.06] border-white/[0.08] text-zinc-200 hover:bg-white/[0.12]"
            }`}
          >
            {saved ? <Heart size={18} fill="currentColor" /> : <Plus size={18} />}
          </button>
        </Tooltip>

        <Menu as="div" className="relative">
          <MenuButton
            aria-label="More options"
            className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center transition cursor-pointer"
          >
            <MoreHorizontal size={20} />
          </MenuButton>
          <MenuItems
            anchor="bottom start"
            className="z-50 mt-1.5 w-48 rounded-xl border border-white/10 bg-[#16161f] p-1 text-xs font-medium text-zinc-200 shadow-2xl focus:outline-none"
          >
            <MenuItem>
              <button
                type="button"
                onClick={() => togglePlaylist(details)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg data-[focus]:bg-white/10 cursor-pointer"
              >
                {saved ? <Check size={14} /> : <Plus size={14} />}
                {saved ? "Remove from Library" : "Save to Library"}
              </button>
            </MenuItem>
            <MenuItem>
              <button
                type="button"
                onClick={() =>
                  togglePinQuickPick({
                    id: details.id,
                    type: "playlist",
                    name: details.name,
                    image: imageUrl,
                    artists: getArtistList(details),
                  })
                }
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg data-[focus]:bg-white/10 cursor-pointer"
              >
                {pinned ? <PinOff size={14} /> : <Pin size={14} />}
                {pinned ? "Unpin from Quick Picks" : "Pin to Quick Picks"}
              </button>
            </MenuItem>
            <MenuItem>
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg data-[focus]:bg-white/10 cursor-pointer"
              >
                <Share2 size={14} />
                Copy Link
              </button>
            </MenuItem>
          </MenuItems>
        </Menu>
      </div>

      {/* Track List */}
      <div className="px-2 sm:px-4 md:px-6 2xl:px-8 space-y-1">
        <div className="flex items-center gap-2.5 sm:gap-3.5 px-2 sm:px-3 py-2 mb-1 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3]">
          <span className="w-6 text-center">#</span>
          <span className="flex-1">Title</span>
          <span className="hidden lg:block w-44 xl:w-56 2xl:w-64">Album</span>
          <span className="hidden sm:flex w-10 justify-end">
            <Clock size={14} />
          </span>
        </div>
        {songs.map((song, idx) => {
          const sid = getSongId(song);
          const isCurrent = getSongId(currentSong) === sid;
          return (
            <TrackRow
              key={sid}
              song={song}
              index={idx}
              showAlbum
              isCurrent={isCurrent}
              isPlaying={isPlaying}
              isLiked={isLiked(sid)}
              onPlay={() => {
                rememberPlaylist();
                setPlaylistSongs(songs);
                setActiveCollectionKey(`playlist:${details.id}`);
                if (isCurrent) togglePlayPause();
                else playSong(sid, songs, true);
              }}
              onToggleLike={toggleLike}
              onAddToQueue={(s) => {
                const added = addToQueue(s);
                if (added) notify.success("Added to queue", { id: "queue" });
                else notify.info("Already in queue", { id: "queue" });
              }}
            />
          );
        })}
      </div>
      </div>
    </DetailBackdrop>
  );
}
