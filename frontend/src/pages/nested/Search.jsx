import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Play,
  Pause,
  Search as SearchIcon,
  Loader2,
  Clock,
  X,
  Music,
  Flame,
  Headphones,
  Heart,
  Dumbbell,
  Radio,
  Disc3,
  Mic2,
  Sparkles,
  Moon,
  Guitar,
} from "lucide-react";
import ScrollContainer from "@/layouts/ScrollContainer";
import MediaCard from "@/components/MediaCard";
import TrackRow from "@/components/TrackRow";
import SmartImage from "@/components/SmartImage";
import StudioLoader from "@/components/StudioLoader";
import { useSearch } from "@/context/SearchContext";
import { useAudio } from "@/context/AudioContext";
import { useRecent } from "@/context/RecentContext";
import { useLibrary } from "@/context/LibraryContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSettings } from "@/context/SettingsContext";
import { useSearchResults, useTrendingSongs } from "@/hooks/service";
import { useCollectionPlayer } from "@/hooks/useCollectionPlayer";
import api from "@/api/api";
import { getArtistList, getImageUrl, getSongId, getSongTitle } from "@/utils/media";
import { notify } from "@/utils/toast";

const FILTERS = ["All", "Songs", "Artists", "Albums", "Playlists"];

const TRENDING_LANGUAGES = [
  { label: "Hindi", value: "hindi" },
  { label: "Punjabi", value: "punjabi" },
  { label: "English", value: "english" },
  { label: "Haryanvi", value: "haryanvi" },
  { label: "Tamil", value: "tamil" },
  { label: "Telugu", value: "telugu" },
];

// Authentic Spotify-style bold Browse All categories (no green)
const BROWSE_CATEGORIES = [
  { label: "Music", query: "Trending hits", color: "#dc148c", icon: Music },
  { label: "Punjabi", query: "Punjabi hits", color: "#7c3aed", icon: Flame },
  { label: "Bollywood", query: "Bollywood top songs", color: "#e11d48", icon: Sparkles },
  { label: "Pop", query: "English pop hits", color: "#2563eb", icon: Headphones },
  { label: "Hip-Hop", query: "Desi hip hop", color: "#d97706", icon: Mic2 },
  { label: "Lo-Fi & Chill", query: "lofi chill", color: "#4f46e5", icon: Moon },
  { label: "Love", query: "Romantic Hindi", color: "#be185d", icon: Heart },
  { label: "Workout", query: "Gym workout songs", color: "#b91c1c", icon: Dumbbell },
  { label: "Party", query: "Party dance hits", color: "#9333ea", icon: Disc3 },
  { label: "Retro", query: "90s Bollywood classics", color: "#475569", icon: Radio },
  { label: "Acoustic", query: "Acoustic unplugged", color: "#b45309", icon: Guitar },
  { label: "Devotional", query: "Bhajan devotional", color: "#c2410c", icon: Sparkles },
];

export default function Search() {
  const { query, setQuery } = useSearch();
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [activeFilter, setActiveFilter] = useState("All");
  const [trendingLang, setTrendingLang] = useState("hindi");

  const {
    playSong,
    currentSong,
    isPlaying,
    togglePlayPause,
    setPlaylistSongs,
    addToQueue,
  } = useAudio();
  const { saveToRecent } = useRecent();
  const { toggleLike, isLiked } = useLibrary();
  const { recordQuickPick } = useQuickPicks();
  const { settings, addRecentSearch } = useSettings();
  const { playCollection, isCollectionCurrent, isCollectionLoading } =
    useCollectionPlayer();
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 450);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    setActiveFilter("All");
  }, [debouncedQuery]);

  // Save to server-synced recent searches only after user settles on a query
  useEffect(() => {
    const trimmed = (query || "").trim();
    if (trimmed.length < 2) return;
    const t = setTimeout(() => {
      addRecentSearch(trimmed);
    }, 1200);
    return () => clearTimeout(t);
  }, [query, addRecentSearch]);

  const { data, isLoading, isFetching } = useSearchResults(debouncedQuery);
  const { data: trendingSongs = [], isLoading: isTrendingLoading } =
    useTrendingSongs(trendingLang, 12, !query.trim());

  const topResults = data?.topResults || [];
  const songs = data?.songs || [];
  const playlists = data?.playlists || [];
  const albums = data?.albums || [];
  const artists = data?.artists || [];

  const hasResults =
    songs.length > 0 ||
    playlists.length > 0 ||
    albums.length > 0 ||
    artists.length > 0 ||
    topResults.length > 0;

  const playWithSuggestions = async (song) => {
    const id = getSongId(song);
    if (!id) return;
    if (getSongId(currentSong) === id) {
      togglePlayPause();
      return;
    }

    playSong(id, songs.length > 0 ? songs : null, true);
    const meta = {
      id,
      type: "song",
      name: getSongTitle(song),
      image: getImageUrl(song.image, 1),
      artists: getArtistList(song),
    };
    saveToRecent({ ...meta, image: getImageUrl(song.image, 2) });
    recordQuickPick(meta);

    if (settings.autoplay) {
      try {
        const { data: res } = await api.get(`/api/songs/${id}/suggestions`);
        if (Array.isArray(res?.data) && res.data.length > 0) {
          setPlaylistSongs([song, ...res.data]);
        }
      } catch {
        // ignore suggestion failures
      }
    }
  };

  const playTrendingSong = (song) => {
    const id = getSongId(song);
    if (!id) return;
    if (getSongId(currentSong) === id) {
      togglePlayPause();
      return;
    }

    playSong(id, trendingSongs.length > 0 ? trendingSongs : null, true);
    const meta = {
      id,
      type: "song",
      name: getSongTitle(song),
      image: getImageUrl(song.image, 1),
      artists: getArtistList(song),
    };
    saveToRecent({ ...meta, image: getImageUrl(song.image, 2) });
    recordQuickPick(meta);
  };

  // Authentic Spotify Empty / "Browse all" view (full-bleed like Home.jsx so ScrollContainer aligns cleanly)
  if (!query.trim()) {
    const languagePills = (
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide px-3.5 sm:px-5 md:px-6 2xl:px-8 pb-1">
        {TRENDING_LANGUAGES.map((lang) => {
          const active = trendingLang === lang.value;
          return (
            <button
              key={lang.value}
              type="button"
              onClick={() => setTrendingLang(lang.value)}
              className={`px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold whitespace-nowrap transition cursor-pointer btn-press ${
                active
                  ? "bg-white text-black"
                  : "bg-[#232323] text-white/90 hover:bg-[#2f2f2f]"
              }`}
            >
              {lang.label}
            </button>
          );
        })}
      </div>
    );

    return (
      <div className="pt-3.5 sm:pt-5 md:pt-6 2xl:pt-8 pb-12 space-y-6 2xl:space-y-8 fade-up-soft">
        {/* Trending Now — exact Home.jsx shelf & MediaCard rhythm */}
        <div className="space-y-2.5">
          <div className="px-3.5 sm:px-5 md:px-6 2xl:px-8 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl md:text-[22px] 2xl:text-2xl font-bold tracking-tight text-white truncate">
                Trending now
              </h2>
            </div>
          </div>

          {languagePills}

          {isTrendingLoading ? (
            <div className="flex flex-row overflow-hidden gap-0.5 sm:gap-1 pl-2 sm:pl-3 md:pl-4 2xl:pl-5 pb-1">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex-shrink-0 w-[144px] sm:w-[168px] md:w-[178px] xl:w-[192px] 2xl:w-[212px] min-[1920px]:w-[232px] rounded-md p-2 sm:p-2.5 2xl:p-3 animate-pulse"
                >
                  <div className="aspect-square w-full rounded-md bg-white/[0.08] mb-2.5" />
                  <div className="h-3.5 w-3/4 rounded bg-white/[0.08] mb-1.5" />
                  <div className="h-3 w-1/2 rounded bg-white/[0.05]" />
                </div>
              ))}
            </div>
          ) : trendingSongs.length > 0 ? (
            <ScrollContainer>
              {trendingSongs.map((song) => {
                const id = getSongId(song);
                return (
                  <MediaCard
                    key={id}
                    id={id}
                    type="song"
                    title={getSongTitle(song)}
                    image={song.image}
                    item={song}
                    isCurrent={getSongId(currentSong) === id}
                    isPlaying={isPlaying}
                    onPlay={() => playTrendingSong(song)}
                  />
                );
              })}
            </ScrollContainer>
          ) : null}
        </div>

        {/* Browse All — auto-fill responsive grid scaled to actual pane width */}
        <section className="px-3.5 sm:px-5 md:px-6 2xl:px-8">
          <h1 className="text-xl sm:text-2xl 2xl:text-[26px] font-bold tracking-tight text-white mb-4">
            Browse all
          </h1>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(195px,1fr))] lg:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(245px,1fr))] gap-3 sm:gap-4 2xl:gap-5">
            {BROWSE_CATEGORIES.map(({ label, query: q, color, icon: Icon }) => (
              <button
                key={label}
                type="button"
                onClick={() => setQuery(q)}
                style={{ backgroundColor: color }}
                className="relative aspect-[16/10] w-full rounded-xl p-4 sm:p-5 text-left overflow-hidden cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all shadow-[0_8px_24px_rgba(0,0,0,0.35)] group"
              >
                <span className="relative z-10 text-lg sm:text-xl lg:text-[22px] 2xl:text-2xl font-extrabold tracking-tight text-white block pr-8 leading-tight">
                  {label}
                </span>

                {/* Classic Spotify tilted bottom-right graphic tile */}
                <div className="absolute -right-3 -bottom-3 w-20 h-20 sm:w-24 sm:h-24 lg:w-26 lg:h-26 rounded-lg bg-black/20 backdrop-blur-xs shadow-2xl rotate-[24deg] flex items-center justify-center border border-white/10 group-hover:rotate-[18deg] group-hover:scale-105 transition-transform duration-300">
                  <Icon
                    size={32}
                    className="sm:w-10 sm:h-10 text-white/90 -rotate-[12deg]"
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (isLoading && !data) {
    return <StudioLoader label="Searching catalog" />;
  }

  const top = topResults[0];
  const isTopPlayable =
    top &&
    (top.type === "song" ||
      top.type === "album" ||
      top.type === "playlist" ||
      top.type === "artist");
  const isTopCurrent =
    top &&
    (top.type === "song"
      ? getSongId(currentSong) === String(top.id)
      : isCollectionCurrent(top.type, top.id));
  const isTopLoading =
    top &&
    (top.type === "album" || top.type === "playlist" || top.type === "artist") &&
    isCollectionLoading(top.type, top.id);

  return (
    <div className="pb-12">
      {/* Sticky Spotify Filter Chips */}
      <div className="sticky top-0 z-20 flex items-center gap-2 overflow-x-auto scrollbar-hide px-3.5 sm:px-5 md:px-6 2xl:px-8 py-3 sm:py-3.5 bg-[#121212]/95 backdrop-blur-md">
        {FILTERS.map((filter) => {
          const active = activeFilter === filter;
          return (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer btn-press shrink-0 ${
                active
                  ? "bg-white text-black"
                  : "bg-[#232323] text-white hover:bg-[#2f2f2f]"
              }`}
            >
              {filter}
            </button>
          );
        })}
        {isFetching && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-[#b3b3b3] font-medium shrink-0">
            <Loader2 size={12} className="animate-spin text-violet-400" />
            Updating
          </span>
        )}
      </div>

      {!hasResults ? (
        <div className="flex flex-col items-center justify-center py-28 px-6 text-center fade-up-soft">
          <div className="w-14 h-14 rounded-full bg-[#242424] flex items-center justify-center text-[#b3b3b3] mb-4">
            <SearchIcon size={24} />
          </div>
          <h2 className="text-xl font-bold text-white">
            No results found for "{debouncedQuery}"
          </h2>
          <p className="text-sm text-[#b3b3b3] mt-1.5">
            Please make sure your words are spelled correctly, or use fewer or different keywords.
          </p>
        </div>
      ) : (
        <div className="space-y-6 mt-2 fade-up-soft">
          {/* Iconic Spotify "All" View */}
          {activeFilter === "All" && (
            <>
              {(top || songs.length > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 px-3.5 sm:px-5 md:px-6 2xl:px-8">
                  {/* Top Result Card */}
                  {top && (
                    <div className="lg:col-span-5 flex flex-col">
                      <h2 className="text-[22px] font-bold tracking-tight text-white mb-3">
                        Top result
                      </h2>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/${top.type}/${top.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") navigate(`/${top.type}/${top.id}`);
                        }}
                        className="media-card relative flex-1 rounded-lg p-5 bg-[#181818] hover:bg-[#282828] transition-colors duration-200 cursor-pointer flex flex-col justify-between min-h-[220px]"
                      >
                        <SmartImage
                          src={getImageUrl(top.image, 2)}
                          alt={top.title}
                          eager
                          className={`w-[92px] h-[92px] object-cover shadow-[0_8px_24px_rgba(0,0,0,0.55)] ${
                            top.type === "artist" ? "rounded-full" : "rounded-md"
                          }`}
                        />

                        <div className="mt-5 pr-14">
                          <h3 className="text-2xl sm:text-3xl 2xl:text-4xl font-extrabold tracking-tight text-white line-clamp-1">
                            {top.title}
                          </h3>
                          <p className="text-sm font-medium text-[#b3b3b3] mt-1.5 flex items-center gap-2 truncate">
                            <span className="capitalize px-2.5 py-0.5 rounded-full bg-black/50 text-white text-xs font-semibold shrink-0">
                              {top.type}
                            </span>
                            <span className="truncate">
                              {top.primaryArtists || top.description || ""}
                            </span>
                          </p>
                        </div>

                        {isTopPlayable && (
                          <button
                            type="button"
                            disabled={isTopLoading}
                            aria-label={isTopCurrent && isPlaying ? "Pause" : "Play"}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (top.type === "song") {
                                playWithSuggestions({
                                  ...top,
                                  name: top.title || top.name,
                                });
                              } else {
                                playCollection({
                                  id: top.id,
                                  type: top.type,
                                  title: top.title || top.name,
                                  image: top.image,
                                  item: top,
                                });
                              }
                            }}
                            className={`card-play-btn btn-press ${
                              (isTopCurrent && isPlaying) || isTopLoading ? "active" : ""
                            } absolute bottom-5 right-5 w-12 h-12 rounded-full studio-gradient-btn flex items-center justify-center cursor-pointer disabled:cursor-wait`}
                          >
                            {isTopLoading ? (
                              <Loader2 size={20} className="animate-spin" />
                            ) : isTopCurrent && isPlaying ? (
                              <Pause size={20} fill="currentColor" />
                            ) : (
                              <Play
                                size={20}
                                fill="currentColor"
                                className="translate-x-[1px]"
                              />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Top 4 Songs */}
                  {songs.length > 0 && (
                    <div className={top ? "lg:col-span-7" : "lg:col-span-12"}>
                      <div className="flex items-end justify-between mb-3">
                        <h2 className="text-[22px] font-bold tracking-tight text-white">
                          Songs
                        </h2>
                        {songs.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setActiveFilter("Songs")}
                            className="text-xs font-bold text-[#b3b3b3] hover:text-white hover:underline cursor-pointer"
                          >
                            Show all
                          </button>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        {songs.slice(0, 4).map((song) => {
                          const sid = getSongId(song);
                          return (
                            <TrackRow
                              key={sid}
                              song={song}
                              isCurrent={getSongId(currentSong) === sid}
                              isPlaying={isPlaying}
                              isLiked={isLiked(sid)}
                              onPlay={() => playWithSuggestions(song)}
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
                  )}
                </div>
              )}

              {albums.length > 0 && (
                <ScrollContainer
                  title="Albums"
                  actionLabel="Show all"
                  onAction={() => setActiveFilter("Albums")}
                >
                  {albums.map((album) => (
                    <MediaCard
                      key={album.id}
                      id={album.id}
                      type="album"
                      title={album.name}
                      image={album.image}
                      item={album}
                      isCurrent={isCollectionCurrent("album", album.id)}
                      isPlaying={isPlaying}
                      isLoading={isCollectionLoading("album", album.id)}
                      onPlay={() =>
                        playCollection({
                          id: album.id,
                          type: "album",
                          title: album.name,
                          image: album.image,
                          item: album,
                        })
                      }
                    />
                  ))}
                </ScrollContainer>
              )}

              {playlists.length > 0 && (
                <ScrollContainer
                  title="Playlists"
                  actionLabel="Show all"
                  onAction={() => setActiveFilter("Playlists")}
                >
                  {playlists.map((pl) => (
                    <MediaCard
                      key={pl.id}
                      id={pl.id}
                      type="playlist"
                      title={pl.name}
                      image={pl.image}
                      subtitle="Playlist"
                      isCurrent={isCollectionCurrent("playlist", pl.id)}
                      isPlaying={isPlaying}
                      isLoading={isCollectionLoading("playlist", pl.id)}
                      onPlay={() =>
                        playCollection({
                          id: pl.id,
                          type: "playlist",
                          title: pl.name,
                          image: pl.image,
                          item: pl,
                        })
                      }
                    />
                  ))}
                </ScrollContainer>
              )}

              {artists.length > 0 && (
                <ScrollContainer
                  title="Artists"
                  actionLabel="Show all"
                  onAction={() => setActiveFilter("Artists")}
                >
                  {artists.map((artist) => (
                    <MediaCard
                      key={artist.id}
                      id={artist.id}
                      type="artist"
                      title={artist.name}
                      image={artist.image}
                      subtitle="Artist"
                      round
                      isCurrent={isCollectionCurrent("artist", artist.id)}
                      isPlaying={isPlaying}
                      isLoading={isCollectionLoading("artist", artist.id)}
                      onPlay={() =>
                        playCollection({
                          id: artist.id,
                          type: "artist",
                          title: artist.name,
                          image: artist.image,
                          item: artist,
                        })
                      }
                    />
                  ))}
                </ScrollContainer>
              )}
            </>
          )}

          {/* Dedicated Full Songs Table */}
          {activeFilter === "Songs" && songs.length > 0 && (
            <div className="px-2 sm:px-4 md:px-6 2xl:px-8 space-y-0.5">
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
                return (
                  <TrackRow
                    key={sid}
                    song={song}
                    index={idx}
                    showAlbum
                    isCurrent={getSongId(currentSong) === sid}
                    isPlaying={isPlaying}
                    isLiked={isLiked(sid)}
                    onPlay={() => playWithSuggestions(song)}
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
          )}

          {/* Dedicated Full Artists Grid */}
          {activeFilter === "Artists" && artists.length > 0 && (
            <div className="px-3.5 sm:px-5 md:px-6 2xl:px-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1920px]:grid-cols-7 min-[2300px]:grid-cols-8 gap-2 sm:gap-2.5 lg:gap-3">
              {artists.map((artist) => (
                <MediaCard
                  key={artist.id}
                  id={artist.id}
                  type="artist"
                  title={artist.name}
                  image={artist.image}
                  subtitle="Artist"
                  round
                  widthClass="w-full"
                  isCurrent={isCollectionCurrent("artist", artist.id)}
                  isPlaying={isPlaying}
                  isLoading={isCollectionLoading("artist", artist.id)}
                  onPlay={() =>
                    playCollection({
                      id: artist.id,
                      type: "artist",
                      title: artist.name,
                      image: artist.image,
                      item: artist,
                    })
                  }
                />
              ))}
            </div>
          )}

          {/* Dedicated Full Albums Grid */}
          {activeFilter === "Albums" && albums.length > 0 && (
            <div className="px-3.5 sm:px-5 md:px-6 2xl:px-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1920px]:grid-cols-7 min-[2300px]:grid-cols-8 gap-2 sm:gap-2.5 lg:gap-3">
              {albums.map((album) => (
                <MediaCard
                  key={album.id}
                  id={album.id}
                  type="album"
                  title={album.name}
                  image={album.image}
                  item={album}
                  widthClass="w-full"
                  isCurrent={isCollectionCurrent("album", album.id)}
                  isPlaying={isPlaying}
                  isLoading={isCollectionLoading("album", album.id)}
                  onPlay={() =>
                    playCollection({
                      id: album.id,
                      type: "album",
                      title: album.name,
                      image: album.image,
                      item: album,
                    })
                  }
                />
              ))}
            </div>
          )}

          {/* Dedicated Full Playlists Grid */}
          {activeFilter === "Playlists" && playlists.length > 0 && (
            <div className="px-3.5 sm:px-5 md:px-6 2xl:px-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1920px]:grid-cols-7 min-[2300px]:grid-cols-8 gap-2 sm:gap-2.5 lg:gap-3">
              {playlists.map((pl) => (
                <MediaCard
                  key={pl.id}
                  id={pl.id}
                  type="playlist"
                  title={pl.name}
                  image={pl.image}
                  subtitle="Playlist"
                  widthClass="w-full"
                  isCurrent={isCollectionCurrent("playlist", pl.id)}
                  isPlaying={isPlaying}
                  isLoading={isCollectionLoading("playlist", pl.id)}
                  onPlay={() =>
                    playCollection({
                      id: pl.id,
                      type: "playlist",
                      title: pl.name,
                      image: pl.image,
                      item: pl,
                    })
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
