import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Play, Pause, Trash2, Pin, PinOff, Loader2, ChevronLeft, RefreshCw, Ban } from "lucide-react";
import ScrollContainer from "@/layouts/ScrollContainer";
import MediaCard from "@/components/MediaCard";
import SmartImage from "@/components/SmartImage";
import LikedCover from "@/components/LikedCover";
import StudioLoader from "@/components/StudioLoader";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSettings } from "@/context/SettingsContext";
import { useHome, useCurrentUser } from "@/hooks/service";
import { useCollectionPlayer } from "@/hooks/useCollectionPlayer";
import { useRecommendations } from "@/hooks/useRecommendations";
import api from "@/api/api";
import { extractDominantColor } from "@/utils/extractColor";
import { getArtistList, getImageUrl, getSongId } from "@/utils/media";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";

const DEFAULT_HOME_BG =
  "linear-gradient(180deg, rgba(88, 28, 135, 0.32) 0px, rgba(18, 18, 18, 0.94) 260px, #121212 100%)";

const HOME_FILTERS = [
  { key: "all", label: "All" },
  { key: "music", label: "Music" },
  { key: "albums", label: "Albums" },
  { key: "playlists", label: "Playlists" },
  { key: "artists", label: "Artists" },
];

export default function Home() {
  const { data, isLoading, isError, refetch } = useHome();
  const { data: user } = useCurrentUser();
  const { playSong, currentSong, isPlaying, togglePlayPause, setPlaylistSongs } =
    useAudio();
  const { recentPlayed, saveToRecent, removeRecent } = useRecent();
  const { likedSongs } = useLibrary();
  const {
    quickPicks: serverQuickPicks,
    recordQuickPick,
    togglePinQuickPick,
    removeQuickPick,
  } = useQuickPicks();
  const { playCollection, isCollectionCurrent, isCollectionLoading } =
    useCollectionPlayer();
  const {
    shelves: recommendationShelves,
    isRefreshing: isRefreshingRecs,
    refresh: refreshRecommendations,
    dismissItem: dismissRecommendation,
  } = useRecommendations();
  const { settings } = useSettings();
  const navigate = useNavigate();

  const [activeFilter, setActiveFilter] = useState("all");
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const rootRef = useRef(null);
  const [ambientLayer, setAmbientLayer] = useState({
    current: DEFAULT_HOME_BG,
    previous: DEFAULT_HOME_BG,
    showCurrent: true,
    key: 0,
  });
  const [hoveredColorImg, setHoveredColorImg] = useState(null);

  // Fade sticky chip bar in ONLY after user scrolls down (real Spotify behavior)
  useEffect(() => {
    const scrollEl = rootRef.current?.closest(".studio-scroll");
    if (!scrollEl) return;

    const onScroll = () => {
      setHeaderScrolled(scrollEl.scrollTop > 18);
    };

    onScroll();
    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    return () => scrollEl.removeEventListener("scroll", onScroll);
  }, [isLoading]);

  // Silky dual-layer opacity crossfade on Quick Pick hover or active track
  useEffect(() => {
    const applyBg = (nextBg) => {
      setAmbientLayer((prev) => {
        if (prev.current === nextBg) return prev;
        return {
          previous: prev.current,
          current: nextBg,
          showCurrent: false,
          key: prev.key + 1,
        };
      });
    };

    if (!settings.ambientColors) {
      applyBg("linear-gradient(180deg, #121212 0%, #121212 100%)");
      return;
    }

    const targetImg =
      hoveredColorImg || (currentSong ? getImageUrl(currentSong.image, 1) : null);

    if (!targetImg) {
      applyBg(DEFAULT_HOME_BG);
      return;
    }

    let active = true;
    extractDominantColor(targetImg).then((theme) => {
      if (active) applyBg(theme.pageGradient);
    });
    return () => {
      active = false;
    };
  }, [hoveredColorImg, currentSong?.id, settings.ambientColors]);

  useEffect(() => {
    if (ambientLayer.showCurrent) return;
    const raf = requestAnimationFrame(() => {
      setAmbientLayer((prev) => ({ ...prev, showCurrent: true }));
    });
    return () => cancelAnimationFrame(raf);
  }, [ambientLayer.key]);

  const fetchAndQueueSuggestions = async (song) => {
    try {
      const { data: res } = await api.get(`/api/songs/${song.id}/suggestions`);
      if (Array.isArray(res?.data)) {
        setPlaylistSongs([song, ...res.data]);
      }
    } catch {
      // Keep queue as-is
    }
  };

  const handleSongPlay = (song) => {
    const id = getSongId(song);
    if (getSongId(currentSong) === id) {
      togglePlayPause();
      return;
    }

    playSong(id, null, true);
    if (settings.autoplay) {
      fetchAndQueueSuggestions({ ...song, name: song.name || song.title });
    }
    const meta = {
      id,
      type: "song",
      name: song.title || song.name,
      image: getImageUrl(song.image, 1),
      artists: getArtistList(song),
    };
    saveToRecent({ ...meta, image: getImageUrl(song.image, 2) });
    recordQuickPick(meta);
  };

  const getCardPlaybackProps = (item, fallbackType = "song") => {
    const type = String(
      item.type || item.itemType || item.item_type || fallbackType
    ).toLowerCase();
    const id = String(item.id || item.itemId || item.item_id || "");

    if (type === "song") {
      return {
        isCurrent: getSongId(currentSong) === id,
        isLoading: false,
        onPlay: () =>
          handleSongPlay({
            id,
            title: item.title || item.name,
            image: item.image,
            artists: item.artists,
            more_info: item.more_info,
          }),
      };
    }

    if (type === "album" || type === "playlist" || type === "artist") {
      return {
        isCurrent: isCollectionCurrent(type, id),
        isLoading: isCollectionLoading(type, id),
        onPlay: () =>
          playCollection({
            id,
            type,
            title: item.title || item.name,
            image: item.image,
            item,
          }),
      };
    }

    return { isCurrent: false, isLoading: false, onPlay: undefined };
  };

  const firstName = user?.name?.split(" ")?.[0];

  const quickPicks = useMemo(() => {
    const items = [];
    const seen = new Set();

    if (likedSongs.length > 0) {
      items.push({
        id: "liked-songs",
        type: "liked",
        title: "Liked Songs",
        route: "/liked",
        isLikedTile: true,
        isFromServer: false,
      });
    }

    for (const qp of serverQuickPicks) {
      if (items.length >= 8) break;
      const qid = String(qp.item_id || qp.itemId);
      const qtype = String(qp.item_type || qp.itemType || "song");
      const key = `${qtype}-${qid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: key,
        rawId: qid,
        songId: qid,
        type: qtype,
        title: qp.title,
        image: getImageUrl(qp.image, 1),
        route: `/${qtype}/${qid}`,
        isPinned: Boolean(qp.is_pinned),
        isFromServer: true,
      });
    }

    for (const r of recentPlayed) {
      if (items.length >= 8) break;
      const rid = String(r.itemId || r.item_id);
      const rtype = r.itemType || r.item_type || "song";
      const key = `${rtype}-${rid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: key,
        rawId: rid,
        songId: rid,
        type: rtype,
        title: r.name || r.title,
        image: getImageUrl(r.image, 1),
        route: `/${rtype}/${rid}`,
        isPinned: false,
        isFromServer: false,
      });
    }

    return items;
  }, [likedSongs.length, serverQuickPicks, recentPlayed]);

  const recommendedShelf = useMemo(
    () => recommendationShelves.find((s) => s.key === "recommended") || null,
    [recommendationShelves]
  );

  const secondaryRecShelves = useMemo(
    () => recommendationShelves.filter((s) => s.key !== "recommended"),
    [recommendationShelves]
  );

  const discoverArtistsShelf = useMemo(
    () => recommendationShelves.find((s) => s.key === "discover_artists") || null,
    [recommendationShelves]
  );

  if (isLoading) return <StudioLoader label="Curating your feed" />;

  if (isError) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-xl font-bold text-white">Couldn't load Home</h2>
        <p className="text-sm text-[#b3b3b3] mt-1 mb-5">
          Check your connection or backend status and try again.
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="px-6 py-2.5 rounded-full bg-white text-black hover:scale-105 transition text-sm font-bold cursor-pointer btn-press"
        >
          Try again
        </button>
      </div>
    );
  }

  const showSection = (group) =>
    activeFilter === "all" || activeFilter === group;

  const isExpandedGrid = activeFilter !== "all";

  const renderRecommendationShelf = (shelf, { showRefresh = false } = {}) => {
    if (!shelf?.items?.length) return null;
    const isArtistShelf = shelf.type === "artist";

    return (
      <ScrollContainer
        key={shelf.key}
        title={shelf.title}
        headerAction={
          <div className="flex items-center gap-1.5">
            {!isArtistShelf && (
              <button
                type="button"
                onClick={() => {
                  const queue = shelf.items.filter((i) => i?.id);
                  if (!queue.length) return;
                  setPlaylistSongs(queue);
                  playSong(getSongId(queue[0]), queue, true);
                }}
                aria-label={`Play all ${shelf.title}`}
                title="Play Mix"
                className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white text-zinc-200 hover:text-black text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer btn-press"
              >
                <Play size={12} fill="currentColor" />
                Play Mix
              </button>
            )}
            {showRefresh && (
              <button
                type="button"
                disabled={isRefreshingRecs}
                onClick={refreshRecommendations}
                aria-label="Refresh recommendations"
                title="Refresh recommendations"
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-[#b3b3b3] hover:text-white flex items-center justify-center transition cursor-pointer disabled:opacity-60 btn-press"
              >
                <RefreshCw
                  size={14}
                  className={isRefreshingRecs ? "animate-spin text-violet-300" : ""}
                />
              </button>
            )}
          </div>
        }
      >
        {shelf.items.map((item) => {
          const itemType = item.type || shelf.type || "song";
          const playback = getCardPlaybackProps(item, itemType);

          return (
            <ContextMenu key={`${shelf.key}-${itemType}-${item.id}`}>
              <ContextMenuTrigger asChild>
                <div>
                  <MediaCard
                    id={item.id}
                    type={itemType}
                    title={item.title || item.name}
                    image={item.image}
                    item={isArtistShelf ? undefined : item}
                    subtitle={isArtistShelf ? "Artist" : undefined}
                    round={isArtistShelf}
                    isCurrent={playback.isCurrent}
                    isPlaying={isPlaying}
                    isLoading={playback.isLoading}
                    onPlay={playback.onPlay}
                  />
                </div>
              </ContextMenuTrigger>

              <ContextMenuContent className="w-48 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                <ContextMenuItem
                  onClick={() =>
                    dismissRecommendation({
                      itemType,
                      itemId: item.id,
                      artists: getArtistList(item),
                    })
                  }
                  className="flex items-center gap-2 focus:bg-white/10 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Ban size={14} className="text-zinc-300" />
                  Not interested
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          );
        })}
      </ScrollContainer>
    );
  };

  const renderGridShelf = (title, list, fallbackType, round = false) => {
    if (!list?.length) return null;
    return (
      <section className="px-3.5 sm:px-5 md:px-6 2xl:px-8 fade-up-soft">
        <div className="flex items-center gap-3 mb-4">
          <button
            type="button"
            onClick={() => setActiveFilter("all")}
            aria-label="Back to All"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center transition cursor-pointer btn-press"
          >
            <ChevronLeft size={16} />
          </button>
          <h2 className="text-xl sm:text-2xl 2xl:text-3xl font-bold tracking-tight text-white">
            {title}
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1920px]:grid-cols-7 min-[2300px]:grid-cols-8 gap-2 sm:gap-2.5 lg:gap-3">
          {list.map((item) => {
            const playback = getCardPlaybackProps(item, fallbackType);
            return (
              <MediaCard
                key={`${fallbackType}-${item.id}`}
                id={item.id}
                type={item.type || fallbackType}
                title={item.title || item.name}
                image={item.image}
                item={round ? undefined : item}
                subtitle={round ? "Artist" : undefined}
                round={round}
                widthClass="w-full"
                isCurrent={playback.isCurrent}
                isPlaying={isPlaying}
                isLoading={playback.isLoading}
                onPlay={playback.onPlay}
              />
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div ref={rootRef} className="relative min-h-full pb-12 overflow-x-clip">
      {/* Dual-layer crossfading ambient gradient — starts cleanly from y=0 with no grey seam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[340px] rounded-t-[8px]"
        style={{ background: ambientLayer.previous }}
      />
      <div
        key={ambientLayer.key}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[340px] rounded-t-[8px] transition-opacity duration-700 ease-out"
        style={{
          background: ambientLayer.current,
          opacity: ambientLayer.showCurrent ? 1 : 0,
        }}
      />

      {/* Foreground Content */}
      <div className="relative z-10">
      {/* Sticky Spotify Filter Chips — transparent at top, solid matte on scroll */}
      <div
        className={`sticky top-0 z-20 flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide px-3.5 sm:px-5 md:px-6 2xl:px-8 pt-3 sm:pt-4 pb-2.5 sm:pb-3 rounded-t-[8px] transition-all duration-300 ${
          headerScrolled
            ? "bg-[#121212]/95 backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
            : "bg-transparent"
        }`}
      >
        {HOME_FILTERS.map((f) => {
          const active = activeFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setActiveFilter(f.key)}
              className={`h-8 px-3.5 rounded-full text-[13px] transition-all duration-150 cursor-pointer btn-press shrink-0 flex items-center justify-center ${
                active
                  ? "bg-white text-black font-semibold"
                  : "bg-white/[0.12] text-white font-medium hover:bg-white/[0.2]"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      {isExpandedGrid ? (
        <div className="space-y-8 pt-2">
          {activeFilter === "music" && (
            <>
              {recommendedShelf &&
                renderGridShelf(
                  recommendedShelf.title,
                  recommendedShelf.items,
                  "song"
                )}
              {renderGridShelf(
                firstName ? `Made for ${firstName}` : "Trending Now",
                data?.new_trending,
                "song"
              )}
            </>
          )}
          {activeFilter === "albums" &&
            renderGridShelf("New Releases", data?.new_albums, "album")}
          {activeFilter === "playlists" && (
            <>
              {renderGridShelf("Top Charts", data?.charts, "playlist")}
              {renderGridShelf("Editorial Picks", data?.top_playlists, "playlist")}
            </>
          )}
          {activeFilter === "artists" && (
            <>
              {discoverArtistsShelf &&
                renderGridShelf(
                  discoverArtistsShelf.title,
                  discoverArtistsShelf.items,
                  "artist",
                  true
                )}
              {renderGridShelf("Popular Artists", data?.artist_recos, "artist", true)}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-6 pt-2">
          {/* Iconic Spotify 2×4 Quick-Access Grid */}
          {quickPicks.length > 0 && (
            <section
              className="px-3.5 sm:px-5 md:px-6 2xl:px-8 fade-up-soft"
              onMouseLeave={() => setHoveredColorImg(null)}
            >
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1.5 sm:gap-2 2xl:gap-2.5">
                {quickPicks.map((item) => {
                  const isSong = item.type === "song";
                  const isPlayable =
                    isSong ||
                    item.type === "album" ||
                    item.type === "playlist" ||
                    item.type === "artist";
                  const isCurrent = isSong
                    ? getSongId(currentSong) === item.songId
                    : isPlayable && isCollectionCurrent(item.type, item.rawId);
                  const isLoadingItem =
                    !isSong &&
                    isPlayable &&
                    isCollectionLoading(item.type, item.rawId);

                  const tile = (
                    <div
                      onClick={() => navigate(item.route)}
                      onMouseEnter={() => {
                        if (!item.isLikedTile && item.image) {
                          setHoveredColorImg(item.image);
                        }
                      }}
                      className="group relative flex items-center gap-2 sm:gap-3 pr-2 sm:pr-2.5 h-12 sm:h-14 2xl:h-16 rounded-[4px] bg-white/[0.08] hover:bg-white/[0.18] overflow-hidden cursor-pointer transition-colors duration-200"
                    >
                      {item.isLikedTile ? (
                        <LikedCover
                          className="w-12 h-12 sm:w-14 sm:h-14 2xl:w-16 2xl:h-16 rounded-none shadow-[4px_0_16px_rgba(0,0,0,0.4)] shrink-0"
                          iconSize={18}
                        />
                      ) : (
                        <SmartImage
                          src={item.image}
                          alt={item.title}
                          className="w-12 h-12 sm:w-14 sm:h-14 2xl:w-16 2xl:h-16 object-cover shrink-0 shadow-[4px_0_16px_rgba(0,0,0,0.4)]"
                        />
                      )}

                      <div className="min-w-0 flex-1 flex items-center gap-1 sm:gap-1.5">
                        {item.isPinned && (
                          <Pin
                            size={11}
                            className="text-violet-400 shrink-0 rotate-45"
                            fill="currentColor"
                          />
                        )}
                        <span
                          className={`text-[12px] sm:text-[13px] md:text-sm font-bold line-clamp-2 sm:truncate leading-tight ${
                            isCurrent ? "text-violet-300" : "text-white"
                          }`}
                        >
                          {item.title}
                        </span>
                      </div>

                      {isPlayable && (
                        <button
                          type="button"
                          disabled={isLoadingItem}
                          aria-label={isCurrent && isPlaying ? "Pause" : "Play"}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isSong) {
                              handleSongPlay({
                                id: item.songId,
                                name: item.title,
                                image: item.image,
                              });
                            } else {
                              playCollection({
                                id: item.rawId,
                                type: item.type,
                                title: item.title,
                                image: item.image,
                              });
                            }
                          }}
                          className={`hidden sm:flex w-9 h-9 md:w-10 md:h-10 rounded-full studio-gradient-btn btn-press text-white items-center justify-center shrink-0 transition-all duration-200 cursor-pointer disabled:cursor-wait ${
                            (isCurrent && isPlaying) || isLoadingItem
                              ? "opacity-100 scale-100"
                              : "opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100"
                          }`}
                        >
                          {isLoadingItem ? (
                            <Loader2 size={16} className="animate-spin" />
                          ) : isCurrent && isPlaying ? (
                            <Pause size={16} fill="currentColor" />
                          ) : (
                            <Play
                              size={16}
                              fill="currentColor"
                              className="translate-x-[1px]"
                            />
                          )}
                        </button>
                      )}
                    </div>
                  );

                  if (item.isLikedTile) return <div key={item.id}>{tile}</div>;

                  return (
                    <ContextMenu key={item.id}>
                      <ContextMenuTrigger asChild>{tile}</ContextMenuTrigger>
                      <ContextMenuContent className="w-52 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                        <ContextMenuItem
                          onClick={() =>
                            togglePinQuickPick({
                              id: item.rawId,
                              type: item.type,
                              name: item.title,
                              image: item.image,
                            })
                          }
                          className="flex items-center gap-2 focus:bg-white/10 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                        >
                          {item.isPinned ? (
                            <>
                              <PinOff size={14} className="text-violet-300" />
                              Unpin from Quick Picks
                            </>
                          ) : (
                            <>
                              <Pin size={14} className="text-violet-300" />
                              Pin to Quick Picks
                            </>
                          )}
                        </ContextMenuItem>
                        {item.isFromServer && (
                          <ContextMenuItem
                            onClick={() => removeQuickPick(item.type, item.rawId)}
                            className="flex items-center gap-2 text-red-400 focus:bg-red-500/15 focus:text-red-300 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                          >
                            <Trash2 size={14} />
                            Remove from Quick Picks
                          </ContextMenuItem>
                        )}
                      </ContextMenuContent>
                    </ContextMenu>
                  );
                })}
              </div>
            </section>
          )}

          {/* Shelves */}
          <div className="space-y-6 fade-up-soft stagger-2">
            {recommendedShelf &&
              renderRecommendationShelf(recommendedShelf, { showRefresh: true })}

            {showSection("all") && data?.new_trending?.length > 0 && (
              <ScrollContainer
                title={firstName ? `Made for ${firstName}` : "Trending Now"}
                actionLabel="Show all"
                onAction={() => setActiveFilter("music")}
              >
                {data.new_trending.map((item) => {
                  const playback = getCardPlaybackProps(item, "song");
                  return (
                    <MediaCard
                      key={item.id}
                      id={item.id}
                      type={item.type || "song"}
                      title={item.title || item.name}
                      image={item.image}
                      item={item}
                      isCurrent={playback.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={playback.isLoading}
                      onPlay={playback.onPlay}
                    />
                  );
                })}
              </ScrollContainer>
            )}

            {recentPlayed.length > 0 && (
              <ScrollContainer title="Jump back in" clear>
                {recentPlayed.map((item) => {
                  const itemId = String(item.itemId || item.item_id);
                  const itemType = item.itemType || item.item_type || "song";
                  const playback = getCardPlaybackProps(
                    { ...item, id: itemId, type: itemType },
                    itemType
                  );

                  return (
                    <ContextMenu key={`${itemType}-${itemId}`}>
                      <ContextMenuTrigger asChild>
                        <div>
                          <MediaCard
                            id={itemId}
                            type={itemType}
                            title={item.name || item.title}
                            image={item.image}
                            item={item}
                            round={itemType === "artist"}
                            isCurrent={playback.isCurrent}
                            isPlaying={isPlaying}
                            isLoading={playback.isLoading}
                            onPlay={playback.onPlay}
                          />
                        </div>
                      </ContextMenuTrigger>

                      <ContextMenuContent className="w-48 bg-[#282828] border border-white/10 text-zinc-100 p-1 rounded-md shadow-2xl">
                        <ContextMenuItem
                          onClick={() => removeRecent(itemType, itemId)}
                          className="flex items-center gap-2 text-red-400 focus:bg-red-500/15 focus:text-red-300 rounded px-2.5 py-2 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 size={14} />
                          Remove from Recent
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  );
                })}
              </ScrollContainer>
            )}

            {secondaryRecShelves.map((shelf) =>
              renderRecommendationShelf(shelf)
            )}

            {data?.artist_recos?.length > 0 && (
              <ScrollContainer
                title="Popular artists"
                actionLabel="Show all"
                onAction={() => setActiveFilter("artists")}
              >
                {data.artist_recos.map((item) => {
                  const playback = getCardPlaybackProps(item, "artist");
                  return (
                    <MediaCard
                      key={item.id}
                      id={item.id}
                      type="artist"
                      title={item.title || item.name}
                      image={item.image}
                      subtitle="Artist"
                      round
                      isCurrent={playback.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={playback.isLoading}
                      onPlay={playback.onPlay}
                    />
                  );
                })}
              </ScrollContainer>
            )}

            {data?.new_albums?.length > 0 && (
              <ScrollContainer
                title="New releases"
                actionLabel="Show all"
                onAction={() => setActiveFilter("albums")}
              >
                {data.new_albums.map((item) => {
                  const playback = getCardPlaybackProps(item, "album");
                  return (
                    <MediaCard
                      key={item.id}
                      id={item.id}
                      type={item.type || "album"}
                      title={item.title || item.name}
                      image={item.image}
                      item={item}
                      isCurrent={playback.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={playback.isLoading}
                      onPlay={playback.onPlay}
                    />
                  );
                })}
              </ScrollContainer>
            )}

            {data?.charts?.length > 0 && (
              <ScrollContainer
                title="Charts"
                actionLabel="Show all"
                onAction={() => setActiveFilter("playlists")}
              >
                {data.charts.map((item) => {
                  const playback = getCardPlaybackProps(item, "playlist");
                  return (
                    <MediaCard
                      key={item.id}
                      id={item.id}
                      type={item.type || "playlist"}
                      title={item.title || item.name}
                      image={item.image}
                      item={item}
                      isCurrent={playback.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={playback.isLoading}
                      onPlay={playback.onPlay}
                    />
                  );
                })}
              </ScrollContainer>
            )}

            {data?.top_playlists?.length > 0 && (
              <ScrollContainer
                title="Editorial picks"
                actionLabel="Show all"
                onAction={() => setActiveFilter("playlists")}
              >
                {data.top_playlists.map((item) => {
                  const playback = getCardPlaybackProps(item, "playlist");
                  return (
                    <MediaCard
                      key={item.id}
                      id={item.id}
                      type={item.type || "playlist"}
                      title={item.title || item.name}
                      image={item.image}
                      item={item}
                      isCurrent={playback.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={playback.isLoading}
                      onPlay={playback.onPlay}
                    />
                  );
                })}
              </ScrollContainer>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
