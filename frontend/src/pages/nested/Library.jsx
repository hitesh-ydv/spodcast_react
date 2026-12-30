import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Library,
  Search,
  Play,
  Pause,
  Loader2,
  X,
  ArrowUpDown,
  LayoutGrid,
  List,
  Trash2,
  Plus,
  Pencil,
  Users,
} from "lucide-react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useAudio } from "@/context/AudioContext";
import { useCollectionPlayer } from "@/hooks/useCollectionPlayer";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import SmartImage from "@/components/SmartImage";
import LikedCover from "@/components/LikedCover";
import PlaylistMosaicCover from "@/components/PlaylistMosaicCover";
import Equalizer from "@/components/Equalizer";
import StudioLoader from "@/components/StudioLoader";
import ConfirmModal from "@/components/ConfirmModal";
import { getImageUrl, getSongId } from "@/utils/media";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "artist", label: "Artists" },
  { key: "album", label: "Albums" },
  { key: "playlist", label: "Playlists" },
];

export default function LibraryPage() {
  const { library, likedSongs, loadingLibrary, removeFromLibrary } = useLibrary();
  const {
    playlists: customPlaylists,
    fetchPlaylistDetail,
    openCreatePlaylistModal,
    openEditPlaylistModal,
    deletePlaylist,
  } = useUserPlaylists();
  const {
    isPlaying,
    playSong,
    currentSong,
    setPlaylistSongs,
    togglePlayPause,
    activeCollectionKey,
    setActiveCollectionKey,
  } = useAudio();
  const { playCollection, isCollectionCurrent, isCollectionLoading } =
    useCollectionPlayer();
  const navigate = useNavigate();

  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent"); // "recent" | "az"
  const [view, setView] = useState("grid"); // "grid" | "list"
  const [loadingCustomId, setLoadingCustomId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const visibleCustomPlaylists = useMemo(() => {
    if (filter !== "all" && filter !== "playlist") return [];
    let list = [...customPlaylists];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((p) => (p.name || "").toLowerCase().includes(q));
    }
    if (sort === "az") {
      list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }
    return list;
  }, [customPlaylists, filter, search, sort]);

  const handlePlayCustomPlaylist = async (e, pl) => {
    e.stopPropagation();
    const key = `my-playlist:${pl.id}`;
    if (activeCollectionKey === key) {
      togglePlayPause();
      return;
    }
    setLoadingCustomId(pl.id);
    try {
      const detail = await fetchPlaylistDetail(pl.id);
      if (detail?.songs?.length) {
        setPlaylistSongs(detail.songs);
        setActiveCollectionKey(key);
        playSong(getSongId(detail.songs[0]), detail.songs, true);
      } else {
        navigate(`/my-playlist/${pl.id}`);
      }
    } catch {
      navigate(`/my-playlist/${pl.id}`);
    } finally {
      setLoadingCustomId((curr) => (curr === pl.id ? null : curr));
    }
  };

  const items = useMemo(() => {
    let list = [...library];
    if (filter !== "all") {
      list = list.filter((i) => (i.itemType || i.item_type) === filter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((i) => (i.title || "").toLowerCase().includes(q));
    }
    if (sort === "az") {
      list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    }
    return list;
  }, [library, filter, search, sort]);

  const isCurrentInLiked = likedSongs.some(
    (s) => getSongId(s) === getSongId(currentSong)
  );
  const isLikedPlaying = isCurrentInLiked && isPlaying;

  const handlePlayLiked = (e) => {
    e.stopPropagation();
    if (likedSongs.length === 0) return;
    setPlaylistSongs(likedSongs);
    if (isCurrentInLiked) togglePlayPause();
    else playSong(getSongId(likedSongs[0]), likedSongs, true);
  };

  return (
    <div className="min-h-full bg-[#121212] px-3.5 sm:px-5 md:px-6 2xl:px-8 pt-4 sm:pt-5 pb-12 space-y-5 fade-up-soft">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <Library size={22} className="text-white shrink-0" />
          <h1 className="text-2xl font-bold tracking-tight text-white truncate">
            Your Library
          </h1>
          <span className="text-xs font-semibold text-[#b3b3b3] bg-white/[0.08] px-2 py-0.5 rounded-full tabular-nums shrink-0">
            {library.length + customPlaylists.length + (likedSongs.length > 0 ? 1 : 0)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate("/blend")}
            className="h-8 px-2.5 sm:px-3 rounded-full bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/30 text-xs font-semibold text-fuchsia-200 flex items-center gap-1.5 transition cursor-pointer btn-press"
          >
            <Users size={13} />
            <span>Blend</span>
          </button>

          <button
            type="button"
            onClick={() => openCreatePlaylistModal()}
            className="h-8 px-2.5 sm:px-3 rounded-full studio-gradient-btn text-xs font-semibold text-white flex items-center gap-1.5 transition cursor-pointer btn-press"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">New playlist</span>
          </button>

          <Menu as="div" className="relative">
            <MenuButton className="h-8 px-3 rounded-full bg-[#232323] hover:bg-[#2f2f2f] text-xs font-semibold text-white flex items-center gap-1.5 transition cursor-pointer btn-press">
              <span>{sort === "recent" ? "Recents" : "A–Z"}</span>
              <ArrowUpDown size={13} className="text-[#b3b3b3]" />
            </MenuButton>
            <MenuItems
              anchor="bottom end"
              className="z-50 mt-1.5 w-40 rounded-md border border-white/10 bg-[#282828] p-1 text-xs font-medium text-zinc-100 shadow-2xl focus:outline-none"
            >
              <MenuItem>
                <button
                  type="button"
                  onClick={() => setSort("recent")}
                  className={`w-full text-left px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer ${
                    sort === "recent" ? "text-violet-300 font-semibold" : ""
                  }`}
                >
                  Recently Added
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={() => setSort("az")}
                  className={`w-full text-left px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer ${
                    sort === "az" ? "text-violet-300 font-semibold" : ""
                  }`}
                >
                  Alphabetical
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>

          <button
            type="button"
            onClick={() => setView((v) => (v === "grid" ? "list" : "grid"))}
            aria-label={view === "grid" ? "Switch to list view" : "Switch to grid view"}
            className="w-8 h-8 rounded-full bg-[#232323] hover:bg-[#2f2f2f] text-[#b3b3b3] hover:text-white flex items-center justify-center transition cursor-pointer btn-press"
          >
            {view === "grid" ? <List size={15} /> : <LayoutGrid size={15} />}
          </button>
        </div>
      </div>

      {/* Filters + Search Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex gap-2 overflow-x-auto scrollbar-hide">
          {FILTERS.map(({ key, label }) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold transition cursor-pointer btn-press shrink-0 ${
                  active
                    ? "bg-white text-black"
                    : "bg-[#232323] text-white hover:bg-[#2f2f2f]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 h-8 px-3 rounded-md bg-[#232323] focus-within:bg-[#2a2a2a] transition sm:w-56">
          <Search size={14} className="text-[#b3b3b3] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search in Your Library"
            className="w-full bg-transparent text-xs font-medium text-white placeholder:text-[#9a9a9a] outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear filter"
              className="text-[#b3b3b3] hover:text-white cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {loadingLibrary ? (
        <StudioLoader variant="inline" label="Loading your library…" />
      ) : view === "list" ? (
        <div className="space-y-1">
          {filter === "all" && !search.trim() && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => navigate("/liked")}
              onKeyDown={(e) => e.key === "Enter" && navigate("/liked")}
              className="group flex items-center gap-3.5 p-2.5 rounded-md hover:bg-white/[0.08] transition cursor-pointer"
            >
              <LikedCover className="w-12 h-12 rounded-md" iconSize={20} />
              <div className="flex-1 min-w-0">
                <p
                  className={`text-[15px] font-medium leading-[1.25] truncate ${
                    isCurrentInLiked ? "text-violet-300" : "text-white"
                  }`}
                >
                  Liked Songs
                </p>
                <p className="text-[13px] text-[#b3b3b3] leading-[1.25] mt-0.5 tabular-nums">
                  Playlist • {likedSongs.length}{" "}
                  {likedSongs.length === 1 ? "song" : "songs"}
                </p>
              </div>
              {likedSongs.length > 0 && (
                <button
                  type="button"
                  onClick={handlePlayLiked}
                  aria-label={isLikedPlaying ? "Pause Liked Songs" : "Play Liked Songs"}
                  className={`w-9 h-9 rounded-full studio-gradient-btn btn-press flex items-center justify-center transition cursor-pointer ${
                    isLikedPlaying
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {isLikedPlaying ? (
                    <Pause size={15} fill="currentColor" />
                  ) : (
                    <Play size={15} fill="currentColor" className="translate-x-[1px]" />
                  )}
                </button>
              )}
            </div>
          )}

          {visibleCustomPlaylists.map((pl) => {
            const isCurrent = activeCollectionKey === `my-playlist:${pl.id}`;
            const isLoadingItem = loadingCustomId === pl.id;
            const isActivePlaying = isCurrent && isPlaying;

            return (
              <ContextMenu key={`custom-${pl.id}`}>
                <ContextMenuTrigger asChild>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/my-playlist/${pl.id}`)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && navigate(`/my-playlist/${pl.id}`)
                    }
                    className={`group flex items-center gap-3.5 p-2.5 rounded-md transition cursor-pointer ${
                      isCurrent ? "bg-white/[0.1]" : "hover:bg-white/[0.08]"
                    }`}
                  >
                    <PlaylistMosaicCover
                      images={pl.coverImages}
                      title={pl.name}
                      className="w-12 h-12 rounded-md"
                      iconSize={18}
                    />
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[15px] font-medium leading-[1.25] truncate ${
                          isCurrent ? "text-violet-300" : "text-white"
                        }`}
                      >
                        {pl.name}
                      </p>
                      <p className="text-[13px] text-[#b3b3b3] leading-[1.25] mt-0.5 tabular-nums">
                        Custom Playlist • {pl.songCount || 0}{" "}
                        {(pl.songCount || 0) === 1 ? "song" : "songs"}
                      </p>
                    </div>
                    {isCurrent && (
                      <Equalizer playing={isPlaying} className="mr-1 group-hover:hidden" />
                    )}
                    {pl.songCount > 0 && (
                      <button
                        type="button"
                        disabled={isLoadingItem}
                        aria-label={isActivePlaying ? `Pause ${pl.name}` : `Play ${pl.name}`}
                        onClick={(e) => handlePlayCustomPlaylist(e, pl)}
                        className={`w-9 h-9 rounded-full studio-gradient-btn btn-press flex items-center justify-center transition cursor-pointer disabled:cursor-wait ${
                          isActivePlaying || isLoadingItem
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        {isLoadingItem ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : isActivePlaying ? (
                          <Pause size={15} fill="currentColor" />
                        ) : (
                          <Play size={15} fill="currentColor" className="translate-x-[1px]" />
                        )}
                      </button>
                    )}
                  </div>
                </ContextMenuTrigger>

                <ContextMenuContent className="w-48 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                  <ContextMenuItem
                    onClick={() => openEditPlaylistModal(pl)}
                    className="flex items-center gap-2 focus:bg-white/10 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Pencil size={14} />
                    Edit details
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => setDeleteTarget(pl)}
                    className="flex items-center gap-2 text-red-400 focus:bg-red-500/15 focus:text-red-300 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Delete playlist
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            );
          })}

          {items.map((item) => {
            const itemId = item.itemId || item.item_id || item.id;
            const itemType = item.itemType || item.item_type || item.type;
            const isPlayable =
              itemType === "album" ||
              itemType === "playlist" ||
              itemType === "artist";
            const isCurrent = isPlayable && isCollectionCurrent(itemType, itemId);
            const isLoadingItem = isPlayable && isCollectionLoading(itemType, itemId);
            const isActivePlaying = isCurrent && isPlaying;

            return (
              <ContextMenu key={`${itemType}-${itemId}`}>
                <ContextMenuTrigger asChild>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/${itemType}/${itemId}`)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && navigate(`/${itemType}/${itemId}`)
                    }
                    className={`group flex items-center gap-3.5 p-2.5 rounded-md transition cursor-pointer ${
                      isCurrent ? "bg-white/[0.1]" : "hover:bg-white/[0.08]"
                    }`}
                  >
                    <SmartImage
                      src={getImageUrl(item.image, 1)}
                      alt={item.title}
                      className={`w-12 h-12 object-cover shrink-0 ${
                        itemType === "artist" ? "rounded-full" : "rounded-md"
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-[15px] font-medium leading-[1.25] truncate ${
                          isCurrent ? "text-violet-300" : "text-white"
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-[13px] text-[#b3b3b3] leading-[1.25] capitalize mt-0.5">
                        {itemType}
                      </p>
                    </div>
                    {isCurrent && (
                      <Equalizer playing={isPlaying} className="mr-1 group-hover:hidden" />
                    )}
                    {isPlayable && (
                      <button
                        type="button"
                        disabled={isLoadingItem}
                        aria-label={isActivePlaying ? `Pause ${item.title}` : `Play ${item.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          playCollection({
                            id: itemId,
                            type: itemType,
                            title: item.title,
                            image: item.image,
                          });
                        }}
                        className={`w-9 h-9 rounded-full studio-gradient-btn btn-press flex items-center justify-center transition cursor-pointer disabled:cursor-wait ${
                          isActivePlaying || isLoadingItem
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        {isLoadingItem ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : isActivePlaying ? (
                          <Pause size={15} fill="currentColor" />
                        ) : (
                          <Play size={15} fill="currentColor" className="translate-x-[1px]" />
                        )}
                      </button>
                    )}
                  </div>
                </ContextMenuTrigger>

                <ContextMenuContent className="w-48 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                  <ContextMenuItem
                    onClick={() => removeFromLibrary(item, itemType)}
                    className="flex items-center gap-2 text-red-400 focus:bg-red-500/15 focus:text-red-300 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Remove from Library
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            );
          })}

          {items.length === 0 && visibleCustomPlaylists.length === 0 && (filter !== "all" || search.trim()) && (
            <div className="py-16 text-center">
              <p className="text-base font-bold text-white">No matches found</p>
              <p className="text-xs text-[#b3b3b3] mt-1">
                Try clearing your search or choosing another filter.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1920px]:grid-cols-7 min-[2300px]:grid-cols-8 gap-2 sm:gap-2.5 lg:gap-3">
          {filter === "all" && !search.trim() && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => navigate("/liked")}
              onKeyDown={(e) => e.key === "Enter" && navigate("/liked")}
              className="media-card group relative col-span-2 rounded-lg p-5 bg-gradient-to-br from-violet-700 via-indigo-700 to-fuchsia-700 text-left flex flex-col justify-between min-h-[188px] cursor-pointer hover:brightness-105 transition shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            >
              <LikedCover className="w-11 h-11 rounded-md bg-white/15" iconSize={20} />
              <div className="pr-14">
                <h2 className="text-2xl font-extrabold tracking-tight text-white">
                  Liked Songs
                </h2>
                <p className="text-xs text-white/80 font-semibold mt-1 tabular-nums">
                  {likedSongs.length}{" "}
                  {likedSongs.length === 1 ? "liked song" : "liked songs"}
                </p>
              </div>
              {likedSongs.length > 0 && (
                <button
                  type="button"
                  onClick={handlePlayLiked}
                  aria-label={isLikedPlaying ? "Pause Liked Songs" : "Play Liked Songs"}
                  className={`card-play-btn btn-press ${
                    isLikedPlaying ? "active" : ""
                  } absolute bottom-4 right-4 w-12 h-12 rounded-full bg-white text-black shadow-xl flex items-center justify-center cursor-pointer`}
                >
                  {isLikedPlaying ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} fill="currentColor" className="translate-x-[1px]" />
                  )}
                </button>
              )}
            </div>
          )}

          {visibleCustomPlaylists.map((pl) => {
            const isCurrent = activeCollectionKey === `my-playlist:${pl.id}`;
            const isLoadingItem = loadingCustomId === pl.id;
            const isActivePlaying = isCurrent && isPlaying;

            return (
              <ContextMenu key={`custom-grid-${pl.id}`}>
                <ContextMenuTrigger asChild>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/my-playlist/${pl.id}`)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && navigate(`/my-playlist/${pl.id}`)
                    }
                    className="media-card card-lift p-2.5 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left cursor-pointer"
                  >
                    <div className="relative aspect-square w-full mb-2.5">
                      <PlaylistMosaicCover
                        images={pl.coverImages}
                        title={pl.name}
                        className="w-full h-full rounded-md shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                        iconSize={36}
                      />
                      {pl.songCount > 0 && (
                        <button
                          type="button"
                          disabled={isLoadingItem}
                          aria-label={isActivePlaying ? `Pause ${pl.name}` : `Play ${pl.name}`}
                          onClick={(e) => handlePlayCustomPlaylist(e, pl)}
                          className={`card-play-btn btn-press ${
                            isActivePlaying || isLoadingItem ? "active" : ""
                          } absolute bottom-2 right-2 w-11 h-11 rounded-full studio-gradient-btn flex items-center justify-center cursor-pointer disabled:cursor-wait`}
                        >
                          {isLoadingItem ? (
                            <Loader2 size={17} className="animate-spin" />
                          ) : isActivePlaying ? (
                            <Pause size={17} fill="currentColor" />
                          ) : (
                            <Play
                              size={17}
                              fill="currentColor"
                              className="translate-x-[1px]"
                            />
                          )}
                        </button>
                      )}
                    </div>
                    <p
                      className={`text-[15px] sm:text-[15.5px] font-semibold leading-[1.25] tracking-[-0.01em] truncate ${
                        isCurrent ? "text-violet-300" : "text-white"
                      }`}
                    >
                      {pl.name}
                    </p>
                    <p className="text-[13px] sm:text-[13.5px] text-[#b3b3b3] leading-[1.32] mt-0.5 tabular-nums">
                      Playlist • {pl.songCount || 0}{" "}
                      {(pl.songCount || 0) === 1 ? "song" : "songs"}
                    </p>
                  </div>
                </ContextMenuTrigger>

                <ContextMenuContent className="w-48 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                  <ContextMenuItem
                    onClick={() => openEditPlaylistModal(pl)}
                    className="flex items-center gap-2 focus:bg-white/10 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Pencil size={14} />
                    Edit details
                  </ContextMenuItem>
                  <ContextMenuItem
                    onClick={() => setDeleteTarget(pl)}
                    className="flex items-center gap-2 text-red-400 focus:bg-red-500/15 focus:text-red-300 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Delete playlist
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            );
          })}

          {items.map((item) => {
            const itemId = item.itemId || item.item_id || item.id;
            const itemType = item.itemType || item.item_type || item.type;
            const isPlayable =
              itemType === "album" ||
              itemType === "playlist" ||
              itemType === "artist";
            const isCurrent = isPlayable && isCollectionCurrent(itemType, itemId);
            const isLoadingItem = isPlayable && isCollectionLoading(itemType, itemId);
            const isActivePlaying = isCurrent && isPlaying;

            return (
              <ContextMenu key={`${itemType}-${itemId}`}>
                <ContextMenuTrigger asChild>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/${itemType}/${itemId}`)}
                    onKeyDown={(e) =>
                      e.key === "Enter" && navigate(`/${itemType}/${itemId}`)
                    }
                    className="media-card card-lift p-2.5 rounded-md bg-transparent hover:bg-[#1f1f1f] text-left cursor-pointer"
                  >
                    <div className="relative aspect-square w-full mb-2.5">
                      <SmartImage
                        src={getImageUrl(item.image, 2)}
                        alt={item.title}
                        className={`w-full h-full object-cover shadow-[0_8px_24px_rgba(0,0,0,0.45)] ${
                          itemType === "artist" ? "rounded-full" : "rounded-md"
                        }`}
                      />
                      {isPlayable && (
                        <button
                          type="button"
                          disabled={isLoadingItem}
                          aria-label={isActivePlaying ? `Pause ${item.title}` : `Play ${item.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            playCollection({
                              id: itemId,
                              type: itemType,
                              title: item.title,
                              image: item.image,
                            });
                          }}
                          className={`card-play-btn btn-press ${
                            isActivePlaying || isLoadingItem ? "active" : ""
                          } absolute bottom-2 right-2 w-11 h-11 rounded-full studio-gradient-btn flex items-center justify-center cursor-pointer disabled:cursor-wait`}
                        >
                          {isLoadingItem ? (
                            <Loader2 size={17} className="animate-spin" />
                          ) : isActivePlaying ? (
                            <Pause size={17} fill="currentColor" />
                          ) : (
                            <Play
                              size={17}
                              fill="currentColor"
                              className="translate-x-[1px]"
                            />
                          )}
                        </button>
                      )}
                    </div>
                    <p
                      className={`text-[15px] sm:text-[15.5px] font-semibold leading-[1.25] tracking-[-0.01em] truncate ${
                        isCurrent ? "text-violet-300" : "text-white"
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-[13px] sm:text-[13.5px] text-[#b3b3b3] leading-[1.32] capitalize mt-0.5">
                      {itemType}
                    </p>
                  </div>
                </ContextMenuTrigger>

                <ContextMenuContent className="w-48 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                  <ContextMenuItem
                    onClick={() => removeFromLibrary(item, itemType)}
                    className="flex items-center gap-2 text-red-400 focus:bg-red-500/15 focus:text-red-300 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Remove from Library
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            );
          })}

          {items.length === 0 && visibleCustomPlaylists.length === 0 && (filter !== "all" || search.trim()) && (
            <div className="col-span-full py-16 text-center">
              <p className="text-base font-bold text-white">No matches found</p>
              <p className="text-xs text-[#b3b3b3] mt-1">
                Try clearing your search or choosing another filter.
              </p>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name || "playlist"}"?`}
        description="This permanently removes this custom playlist and its saved order."
        confirmText="Delete playlist"
        cancelText="Cancel"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) await deletePlaylist(target.id);
        }}
      />
    </div>
  );
}
