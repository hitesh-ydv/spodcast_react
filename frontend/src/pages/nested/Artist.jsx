import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Play,
  Pause,
  Shuffle,
  BadgeCheck,
  MoreHorizontal,
  Share2,
  Pin,
  PinOff,
  Clock,
} from "lucide-react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import ScrollContainer from "@/layouts/ScrollContainer";
import MediaCard from "@/components/MediaCard";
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
import { useArtist } from "@/hooks/service";
import { useCollectionPlayer } from "@/hooks/useCollectionPlayer";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";
import { formatCount, getImageUrl, getSongId } from "@/utils/media";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";
import { endSpodcastDrag, startSpodcastDrag } from "@/utils/dnd";

export default function Artist() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: artist, isLoading, error } = useArtist(id);
  const { toggleArtist, isArtistSaved, toggleLike, isLiked } = useLibrary();
  const { recordQuickPick, togglePinQuickPick, isPinned } = useQuickPicks();
  const { playCollection, isCollectionCurrent, isCollectionLoading } =
    useCollectionPlayer();
  const { saveToRecent } = useRecent();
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
  const [showAllPopular, setShowAllPopular] = useState(false);
  const imageUrl = getImageUrl(artist?.image, 2);

  useEffect(() => {
    if (!artist) return;
    setShowAllPopular(false);
    recordActivity({
      id: artist.id,
      type: "artist",
      title: artist.name,
      image: imageUrl,
    });
    let active = true;
    extractDominantColor(imageUrl).then((res) => {
      if (active) setTheme(res);
    });
    return () => {
      active = false;
    };
  }, [artist?.id, imageUrl]);

  if (isLoading) return <StudioLoader label="Loading artist" />;

  if (error || !artist) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-xl font-bold text-white">Artist unavailable</h2>
        <p className="text-sm text-[#b3b3b3] mt-1 mb-5">
          {error?.message || "We couldn't find this artist."}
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

  const topSongs = artist.topSongs || [];
  const topAlbums = artist.topAlbums || [];
  const singles = artist.singles || [];
  const similarArtists = artist.similarArtists || [];
  const displayedPopular = showAllPopular ? topSongs : topSongs.slice(0, 5);
  const saved = isArtistSaved(artist.id);
  const pinned = isPinned("artist", artist.id);
  const isCurrentInTop = topSongs.some(
    (s) => getSongId(s) === getSongId(currentSong)
  );
  const isArtistPlaying = isCurrentInTop && isPlaying;

  const rememberArtist = () => {
    const payload = {
      id: artist.id,
      type: "artist",
      name: artist.name,
      image: imageUrl,
      artists: [],
    };
    saveToRecent(payload);
    recordQuickPick(payload);
  };

  const handlePlayAll = () => {
    if (topSongs.length === 0) return;
    rememberArtist();
    setPlaylistSongs(topSongs);
    setActiveCollectionKey(`artist:${artist.id}`);
    if (isCurrentInTop) togglePlayPause();
    else playSong(getSongId(topSongs[0]), topSongs, true);
  };

  const handleShufflePlay = () => {
    if (topSongs.length === 0) return;
    rememberArtist();
    const shuffled = [...topSongs].sort(() => Math.random() - 0.5);
    setPlaylistSongs(shuffled);
    setActiveCollectionKey(`artist:${artist.id}`);
    playSong(getSongId(shuffled[0]), shuffled, true);
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) notify.success("Artist link copied", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  return (
    <DetailBackdrop theme={theme}>
      {/* Hero — matches Album & Playlist proportions */}
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-left gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 2xl:px-10 pt-6 sm:pt-8 md:pt-10 pb-6">
        <div
          draggable
          onDragStart={(e) => startSpodcastDrag(e, artist, "artist")}
          onDragEnd={endSpodcastDrag}
          title="Drag to Your Library"
          className="cursor-grab active:cursor-grabbing shrink-0 rounded-full transition-transform duration-200 hover:scale-[1.02]"
        >
          <SmartImage
            src={imageUrl}
            alt={artist.name}
            eager
            className="w-40 h-40 sm:w-44 sm:h-44 md:w-52 md:h-52 xl:w-60 xl:h-60 2xl:w-64 2xl:h-64 rounded-full object-cover shadow-[0_18px_50px_rgba(0,0,0,0.65)] border border-white/10 shrink-0 pointer-events-none"
          />
        </div>

        <div className="min-w-0 space-y-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-zinc-200/90">
            <BadgeCheck size={16} fill="#38bdf8" className="text-[#121212]" />
            Verified Artist
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl xl:text-6xl 2xl:text-7xl font-black tracking-tight text-white line-clamp-2 leading-tight">
            {artist.name}
          </h1>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold text-zinc-300 pt-1">
            <span className="tabular-nums">
              {formatCount(artist.followerCount)} followers
            </span>
            {topSongs.length > 0 && (
              <>
                <span className="text-zinc-500">•</span>
                <span className="tabular-nums">
                  {topSongs.length} popular{" "}
                  {topSongs.length === 1 ? "song" : "songs"}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Seamless tinted content wash */}
      <div className="relative" style={{ background: theme.contentScrim }}>
        {/* Action Bar — identical rhythm to Album & Playlist */}
        <div className="flex flex-wrap items-center gap-3 px-4 sm:px-6 md:px-8 2xl:px-10 pt-5 pb-5">
          <button
            type="button"
            onClick={handlePlayAll}
            aria-label={isArtistPlaying ? "Pause artist" : "Play artist"}
            className="w-13 h-13 rounded-full studio-gradient-btn btn-press text-white flex items-center justify-center hover:scale-105 transition cursor-pointer"
          >
            {isArtistPlaying ? (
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
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center transition cursor-pointer btn-press"
            >
              <Shuffle size={18} />
            </button>
          </Tooltip>

          <button
            type="button"
            onClick={() => toggleArtist(artist)}
            className={`px-5 h-10 rounded-full text-xs font-bold border transition cursor-pointer btn-press ${
              saved
                ? "bg-white text-black border-white hover:bg-zinc-200"
                : "bg-white/[0.06] text-white border-white/25 hover:border-white hover:bg-white/[0.12]"
            }`}
          >
            {saved ? "Following" : "Follow"}
          </button>

          <Menu as="div" className="relative">
            <MenuButton
              aria-label="More options"
              className="w-10 h-10 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center transition cursor-pointer"
            >
              <MoreHorizontal size={20} />
            </MenuButton>
            <MenuItems
              anchor="bottom start"
              className="z-50 mt-1.5 w-48 rounded-md border border-white/10 bg-[#282828] p-1 text-xs font-medium text-zinc-100 shadow-2xl focus:outline-none"
            >
              <MenuItem>
                <button
                  type="button"
                  onClick={() =>
                    togglePinQuickPick({
                      id: artist.id,
                      type: "artist",
                      name: artist.name,
                      image: imageUrl,
                      artists: [],
                    })
                  }
                  className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                >
                  {pinned ? <PinOff size={14} /> : <Pin size={14} />}
                  {pinned ? "Unpin from Quick Picks" : "Pin to Quick Picks"}
                </button>
              </MenuItem>
              <MenuItem>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded data-[focus]:bg-white/10 cursor-pointer"
                >
                  <Share2 size={14} />
                  Copy Link
                </button>
              </MenuItem>
            </MenuItems>
          </Menu>
        </div>

        {/* Popular Track Table — matches Album & Playlist table header */}
        {topSongs.length > 0 && (
          <div className="px-2 sm:px-4 md:px-6 2xl:px-8 space-y-0.5">
            <h2 className="text-xl font-bold tracking-tight text-white px-2 mb-2">
              Popular
            </h2>
            <div className="flex items-center gap-2.5 sm:gap-3.5 px-2 sm:px-3 py-2 mb-1 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3]">
              <span className="w-6 text-center">#</span>
              <span className="flex-1">Title</span>
              <span className="hidden lg:block w-44 xl:w-56 2xl:w-64">Album</span>
              <span className="hidden sm:flex w-10 justify-end">
                <Clock size={14} />
              </span>
            </div>

            {displayedPopular.map((song, idx) => {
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
                    rememberArtist();
                    setPlaylistSongs(topSongs);
                    setActiveCollectionKey(`artist:${artist.id}`);
                    if (isCurrent) togglePlayPause();
                    else playSong(sid, topSongs, true);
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

            {topSongs.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllPopular((prev) => !prev)}
                className="mt-2 ml-3 text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer py-1.5"
              >
                {showAllPopular ? "Show less" : "See more"}
              </button>
            )}
          </div>
        )}

        {/* Discography & Related Shelves */}
        <div className="space-y-6 mt-8">
          {topAlbums.length > 0 && (
            <ScrollContainer title="Albums">
              {topAlbums.map((album) => {
                const type = album.type || "album";
                return (
                  <MediaCard
                    key={album.id}
                    id={album.id}
                    type={type}
                    title={album.name}
                    image={album.image}
                    item={album}
                    isCurrent={isCollectionCurrent(type, album.id)}
                    isPlaying={isPlaying}
                    isLoading={isCollectionLoading(type, album.id)}
                    onPlay={
                      type === "album" || type === "playlist"
                        ? () =>
                            playCollection({
                              id: album.id,
                              type,
                              title: album.name,
                              image: album.image,
                              item: album,
                            })
                        : undefined
                    }
                  />
                );
              })}
            </ScrollContainer>
          )}

          {singles.length > 0 && (
            <ScrollContainer title="Singles">
              {singles.map((single) => {
                const sid = getSongId(single);
                const type = single.type || "song";
                const isSong = type === "song";
                const isCurrent = isSong
                  ? getSongId(currentSong) === sid
                  : isCollectionCurrent(type, sid);
                const isLoading = !isSong && isCollectionLoading(type, sid);
                return (
                  <MediaCard
                    key={sid}
                    id={sid}
                    type={type}
                    title={single.name}
                    image={single.image}
                    item={single}
                    isCurrent={isCurrent}
                    isPlaying={isPlaying}
                    isLoading={isLoading}
                    onPlay={
                      isSong
                        ? () => {
                            if (isCurrent) togglePlayPause();
                            else playSong(sid, singles, true);
                          }
                        : type === "album" || type === "playlist"
                        ? () =>
                            playCollection({
                              id: sid,
                              type,
                              title: single.name,
                              image: single.image,
                              item: single,
                            })
                        : undefined
                    }
                  />
                );
              })}
            </ScrollContainer>
          )}

          {similarArtists.length > 0 && (
            <ScrollContainer title="Fans also like">
              {similarArtists.map((sim) => (
                <MediaCard
                  key={sim.id}
                  id={sim.id}
                  type="artist"
                  title={sim.name}
                  image={sim.image}
                  subtitle="Artist"
                  round
                  isCurrent={isCollectionCurrent("artist", sim.id)}
                  isPlaying={isPlaying}
                  isLoading={isCollectionLoading("artist", sim.id)}
                  onPlay={() =>
                    playCollection({
                      id: sim.id,
                      type: "artist",
                      title: sim.name,
                      image: sim.image,
                      item: sim,
                    })
                  }
                />
              ))}
            </ScrollContainer>
          )}
        </div>
      </div>
    </DetailBackdrop>
  );
}
