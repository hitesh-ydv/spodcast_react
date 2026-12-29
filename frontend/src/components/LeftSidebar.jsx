import { useMemo, useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
  ArrowUpDown,
  Trash2,
  Play,
  Pause,
  Loader2,
  Plus,
  Pencil,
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
import SmartImage from "./SmartImage";
import LikedCover from "./LikedCover";
import PlaylistMosaicCover from "./PlaylistMosaicCover";
import Equalizer from "./Equalizer";
import Tooltip from "./Tooltip";
import StudioLoader from "./StudioLoader";
import ConfirmModal from "./ConfirmModal";
import { getImageUrl, getSongId } from "@/utils/media";

const FILTERS = [
  { key: "artists", label: "Artists", type: "artist" },
  { key: "albums", label: "Albums", type: "album" },
  { key: "playlists", label: "Playlists", type: "playlist" },
];

export default function LeftSidebar() {
  const {
    likedSongs,
    loadingLikes,
    library,
    loadingLibrary,
    removeFromLibrary,
  } = useLibrary();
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
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(
    typeof window !== "undefined" ? window.innerWidth < 1100 : false
  );
  const [filter, setFilter] = useState(null);
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [sort, setSort] = useState("recent");
  const [loadingCustomId, setLoadingCustomId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    const handleResize = () => setIsCompactViewport(window.innerWidth < 1100);
    window.addEventListener("resize", handleResize, { passive: true });
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const finalCollapsed = isCompactViewport || collapsed;

  const items = useMemo(() => {
    let list = [...library];

    if (filter) {
      const targetType = FILTERS.find((f) => f.key === filter)?.type;
      list = list.filter(
        (item) => (item.itemType || item.item_type) === targetType
      );
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((item) => (item.title || "").toLowerCase().includes(q));
    }

    if (sort === "az") {
      list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    }

    return list;
  }, [library, filter, search, sort]);

  const visibleCustomPlaylists = useMemo(() => {
    if (filter && filter !== "playlists") return [];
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

  const handlePlayCustomPlaylist = async (pl) => {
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

  const isCurrentInLiked = likedSongs.some(
    (s) => getSongId(s) === getSongId(currentSong)
  );
  const isLikedPlaying = isCurrentInLiked && isPlaying;

  return (
    <aside
      className={`studio-panel flex flex-col h-full shrink-0 transition-[width] duration-250 ease-out overflow-hidden ${
        finalCollapsed
          ? "w-[72px] lg:w-[74px]"
          : "w-[260px] lg:w-[272px] xl:w-[310px] 2xl:w-[348px] min-[1920px]:w-[384px]"
      }`}
    >
      {/* Clean Spotify Header */}
      <div
        className={`flex items-center px-3.5 pt-3.5 pb-2 shrink-0 ${
          finalCollapsed ? "justify-center" : "justify-between"
        }`}
      >
        {!finalCollapsed && (
          <button
            type="button"
            onClick={() => navigate("/library")}
            className="flex items-center gap-2.5 text-[#b3b3b3] hover:text-white transition cursor-pointer px-1"
          >
            <Library size={22} />
            <h2 className="text-[15px] font-bold tracking-tight">Your Library</h2>
          </button>
        )}

        <div className="flex items-center gap-0.5">
          {!finalCollapsed && (
            <Tooltip content="Create playlist" placement="bottom">
              <button
                type="button"
                onClick={() => openCreatePlaylistModal()}
                aria-label="Create playlist"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer btn-press"
              >
                <Plus size={19} />
              </button>
            </Tooltip>
          )}

          {!isCompactViewport && (
            <Tooltip
              content={collapsed ? "Expand Your Library" : "Collapse Your Library"}
              placement="bottom"
            >
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? "Expand library" : "Collapse library"}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer btn-press"
              >
                {finalCollapsed ? (
                  <PanelLeftOpen size={18} />
                ) : (
                  <PanelLeftClose size={18} />
                )}
              </button>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Filter Chips + Collapsible Search/Sort Row (exact Spotify Your Library) */}
      {!finalCollapsed && (
        <div className="px-3 pb-2 space-y-2 shrink-0">
          <div className="flex gap-1.5 flex-wrap items-center">
            {filter && (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => setFilter(null)}
                className="w-7 h-7 rounded-full bg-[#232323] hover:bg-[#2f2f2f] text-white flex items-center justify-center transition cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() =>
                    setFilter((prev) => (prev === f.key ? null : f.key))
                  }
                  className={`h-7 px-3 rounded-full text-xs font-medium transition cursor-pointer ${
                    active
                      ? "bg-white text-black font-semibold"
                      : "bg-[#232323] text-white hover:bg-[#2f2f2f]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 min-h-[30px]">
            {showSearch || search ? (
              <div className="flex-1 flex items-center gap-2 h-8 px-2.5 rounded-md bg-[#232323] focus-within:bg-[#2a2a2a] transition">
                <Search size={13} className="text-[#b3b3b3] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Search in Your Library"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onBlur={() => {
                    if (!search.trim()) setShowSearch(false);
                  }}
                  className="w-full bg-transparent text-xs text-white placeholder:text-[#9a9a9a] outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setShowSearch(false);
                    }}
                    aria-label="Clear search"
                    className="text-[#b3b3b3] hover:text-white cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowSearch(true)}
                aria-label="Search in Your Library"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#b3b3b3] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              >
                <Search size={15} />
              </button>
            )}

            <Menu as="div" className="relative shrink-0">
              <MenuButton className="flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium text-[#b3b3b3] hover:text-white transition cursor-pointer">
                <span>{sort === "recent" ? "Recents" : "A–Z"}</span>
                <ArrowUpDown size={13} />
              </MenuButton>

              <MenuItems
                anchor="bottom end"
                className="z-50 mt-1 w-36 rounded-md border border-white/10 bg-[#282828] p-1 text-xs font-medium text-zinc-100 shadow-2xl focus:outline-none"
              >
                <MenuItem>
                  <button
                    type="button"
                    onClick={() => setSort("recent")}
                    className={`w-full text-left px-2.5 py-2 rounded data-[focus]:bg-white/10 cursor-pointer ${
                      sort === "recent" ? "text-violet-300 font-semibold" : ""
                    }`}
                  >
                    Recents
                  </button>
                </MenuItem>
                <MenuItem>
                  <button
                    type="button"
                    onClick={() => setSort("az")}
                    className={`w-full text-left px-2.5 py-2 rounded data-[focus]:bg-white/10 cursor-pointer ${
                      sort === "az" ? "text-violet-300 font-semibold" : ""
                    }`}
                  >
                    Alphabetical
                  </button>
                </MenuItem>
              </MenuItems>
            </Menu>
          </div>
        </div>
      )}

      {/* Scrollable Items */}
      <div className="flex-1 overflow-y-auto studio-scroll px-2 pb-3 space-y-0.5">
        {/* Liked Songs Row */}
        {loadingLikes ? (
          <StudioLoader
            variant="inline"
            label={finalCollapsed ? "" : "Syncing likes…"}
          />
        ) : (
          <div
            role="button"
            tabIndex={0}
            onClick={() => navigate("/liked")}
            onKeyDown={(e) => e.key === "Enter" && navigate("/liked")}
            className={`group w-full flex items-center ${
              finalCollapsed ? "justify-center" : "gap-3"
            } p-2 rounded-md transition-colors cursor-pointer text-left ${
              location.pathname === "/liked"
                ? "bg-white/[0.1]"
                : "hover:bg-white/[0.06]"
            }`}
          >
            <div className="relative shrink-0">
              <LikedCover className="w-12 h-12 rounded-[4px]" iconSize={19} />
              {!finalCollapsed && likedSongs.length > 0 && (
                <button
                  type="button"
                  aria-label={isLikedPlaying ? "Pause Liked Songs" : "Play Liked Songs"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPlaylistSongs(likedSongs);
                    if (isCurrentInLiked) togglePlayPause();
                    else playSong(getSongId(likedSongs[0]), likedSongs, true);
                  }}
                  className={`absolute inset-0 rounded-[4px] bg-black/55 flex items-center justify-center text-white transition-opacity cursor-pointer ${
                    isLikedPlaying
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {isLikedPlaying ? (
                    <Pause size={17} fill="currentColor" />
                  ) : (
                    <Play size={17} fill="currentColor" className="translate-x-[1px]" />
                  )}
                </button>
              )}
            </div>

            {!finalCollapsed && (
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[15px] font-medium leading-[1.25] truncate ${
                    isCurrentInLiked ? "text-violet-300" : "text-white"
                  }`}
                >
                  Liked Songs
                </p>
                <p className="text-[13px] text-[#b3b3b3] leading-[1.25] mt-0.5 truncate tabular-nums">
                  Playlist • {likedSongs.length}{" "}
                  {likedSongs.length === 1 ? "song" : "songs"}
                </p>
              </div>
            )}

            {!finalCollapsed && isCurrentInLiked && (
              <Equalizer playing={isPlaying} className="mr-1 shrink-0" />
            )}
          </div>
        )}

        {/* Compact create button when collapsed */}
        {finalCollapsed && (
          <Tooltip content="Create playlist" placement="right">
            <button
              type="button"
              onClick={() => openCreatePlaylistModal()}
              aria-label="Create playlist"
              className="w-full flex items-center justify-center p-2 rounded-md text-[#b3b3b3] hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
            >
              <span className="w-12 h-12 rounded-[4px] bg-white/[0.06] flex items-center justify-center">
                <Plus size={20} />
              </span>
            </button>
          </Tooltip>
        )}

        {/* Custom User Playlists */}
        {visibleCustomPlaylists.map((pl) => {
          const route = `/my-playlist/${pl.id}`;
          const active = location.pathname === route;
          const isCurrent = activeCollectionKey === `my-playlist:${pl.id}`;
          const isLoadingItem = loadingCustomId === pl.id;
          const isActivePlaying = isCurrent && isPlaying;

          return (
            <ContextMenu key={`custom-${pl.id}`}>
              <ContextMenuTrigger asChild>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(route)}
                  onKeyDown={(e) => e.key === "Enter" && navigate(route)}
                  className={`group w-full flex items-center ${
                    finalCollapsed ? "justify-center" : "gap-3"
                  } p-2 rounded-md transition-colors cursor-pointer text-left ${
                    active ? "bg-white/[0.1]" : "hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="relative w-12 h-12 shrink-0">
                    <PlaylistMosaicCover
                      images={pl.coverImages}
                      title={pl.name}
                      className="w-12 h-12 rounded-[4px]"
                      iconSize={18}
                    />
                    {!finalCollapsed && pl.songCount > 0 && (
                      <button
                        type="button"
                        disabled={isLoadingItem}
                        aria-label={isActivePlaying ? `Pause ${pl.name}` : `Play ${pl.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlayCustomPlaylist(pl);
                        }}
                        className={`absolute inset-0 rounded-[4px] bg-black/55 flex items-center justify-center text-white transition-opacity cursor-pointer disabled:cursor-wait ${
                          isActivePlaying || isLoadingItem
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        {isLoadingItem ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : isActivePlaying ? (
                          <Pause size={17} fill="currentColor" />
                        ) : (
                          <Play size={17} fill="currentColor" className="translate-x-[1px]" />
                        )}
                      </button>
                    )}
                  </div>

                  {!finalCollapsed && (
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[15px] font-medium leading-[1.25] truncate ${
                          isCurrent ? "text-violet-300" : "text-white"
                        }`}
                      >
                        {pl.name}
                      </p>
                      <p className="text-[13px] text-[#b3b3b3] leading-[1.25] mt-0.5 truncate tabular-nums">
                        Playlist • {pl.songCount || 0}{" "}
                        {(pl.songCount || 0) === 1 ? "song" : "songs"}
                      </p>
                    </div>
                  )}

                  {!finalCollapsed && isCurrent && (
                    <Equalizer playing={isPlaying} className="mr-1 shrink-0" />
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

        {/* Saved Items */}
        {loadingLibrary ? (
          <StudioLoader
            variant="inline"
            label={finalCollapsed ? "" : "Syncing library…"}
          />
        ) : items.length > 0 ? (
          items.map((item) => {
            const itemId = item.itemId || item.item_id || item.id;
            const itemType = item.itemType || item.item_type || item.type;
            const route = `/${itemType}/${itemId}`;
            const active = location.pathname === route;
            const isPlayable =
              itemType === "album" ||
              itemType === "playlist" ||
              itemType === "artist";
            const isCurrent = isPlayable && isCollectionCurrent(itemType, itemId);
            const isLoadingItem =
              isPlayable && isCollectionLoading(itemType, itemId);
            const isActivePlaying = isCurrent && isPlaying;

            return (
              <ContextMenu key={`${itemType}-${itemId}`}>
                <ContextMenuTrigger asChild>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(route)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(route)}
                    className={`group w-full flex items-center ${
                      finalCollapsed ? "justify-center" : "gap-3"
                    } p-2 rounded-md transition-colors cursor-pointer text-left ${
                      active ? "bg-white/[0.1]" : "hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="relative w-12 h-12 shrink-0">
                      <SmartImage
                        src={getImageUrl(item.image, 1)}
                        alt={item.title}
                        className={`w-12 h-12 object-cover ${
                          itemType === "artist"
                            ? "rounded-full"
                            : "rounded-[4px]"
                        }`}
                      />
                      {!finalCollapsed && isPlayable && (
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
                          className={`absolute inset-0 bg-black/55 flex items-center justify-center text-white transition-opacity cursor-pointer disabled:cursor-wait ${
                            itemType === "artist"
                              ? "rounded-full"
                              : "rounded-[4px]"
                          } ${
                            isActivePlaying || isLoadingItem
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100"
                          }`}
                        >
                          {isLoadingItem ? (
                            <Loader2 size={16} className="animate-spin" />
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

                    {!finalCollapsed && (
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[15px] font-medium leading-[1.25] truncate ${
                            isCurrent ? "text-violet-300" : "text-white"
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[13px] text-[#b3b3b3] leading-[1.25] mt-0.5 capitalize truncate">
                          {itemType}
                        </p>
                      </div>
                    )}

                    {!finalCollapsed && isCurrent && (
                      <Equalizer playing={isPlaying} className="mr-1 shrink-0" />
                    )}
                  </div>
                </ContextMenuTrigger>

                <ContextMenuContent className="w-52 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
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
          })
        ) : (
          !finalCollapsed && visibleCustomPlaylists.length === 0 && (
            <div className="mt-4 mx-1 p-4 rounded-lg bg-[#1f1f1f] text-center">
              <p className="text-xs font-bold text-white">
                {search || filter ? "No matches found" : "Build your library"}
              </p>
              <p className="text-[11px] text-[#b3b3b3] mt-1 leading-relaxed">
                {search || filter
                  ? "Try clearing your filter or search."
                  : "Save playlists, albums, and artists for quick access."}
              </p>
            </div>
          )
        )}
      </div>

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
          if (target) {
            const ok = await deletePlaylist(target.id);
            if (ok && location.pathname === `/my-playlist/${target.id}`) {
              navigate("/library", { replace: true });
            }
          }
        }}
      />
    </aside>
  );
}
