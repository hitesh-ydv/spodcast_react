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
  History,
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
import { useSearchResults } from "@/hooks/service";
import { useCollectionPlayer } from "@/hooks/useCollectionPlayer";
import api from "@/api/api";
import { getArtistList, getImageUrl, getSongId, getSongTitle } from "@/utils/media";
import { notify } from "@/utils/toast";

const FILTERS = ["All", "Songs", "Artists", "Albums", "Playlists"];

const RECENT_SEARCH_KEY = "spodcast:recent-searches";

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

function loadRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export default function Search() {
  const { query, setQuery } = useSearch();
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [activeFilter, setActiveFilter] = useState("All");
  const [recentSearches, setRecentSearches] = useState(loadRecentSearches);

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
  const { settings } = useSettings();
  const { playCollection, isCollectionCurrent, isCollectionLoading } =
    useCollectionPlayer();
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 350);
    return () => clearTimeout(t);
  }, [query]);

  // Save to recent searches only after user settles on a query (avoids half-typed junk)
  useEffect(() => {
    const trimmed = (query || "").trim();
    if (trimmed.length < 2) return;
    const t = setTimeout(() => {
      setRecentSearches((prev) => {
        const next = [
          trimmed,
          ...prev.filter((s) => s.toLowerCase() !== trimmed.toLowerCase()),
        ].slice(0, 8);
        try {
          localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [query]);

  const removeRecentSearch = (term) => {
    setRecentSearches((prev) => {
      const next = prev.filter((s) => s !== term);
      try {
        localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const clearRecentSearches = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_SEARCH_KEY);
    } catch {}
  };

  const { data, isLoading, isFetching } = useSearchResults(debouncedQuery);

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

  // Authentic Spotify Empty / "Browse all" view
  if (!query.trim()) {
    return (
      <div className="p-5 md:p-6 pb-12 space-y-8 fade-up-soft">
        {recentSearches.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                <History size={18} className="text-[#b3b3b3]" />
                Recent searches
              </h2>
              <button
                type="button"
                onClick={clearRecentSearches}
                className="text-xs font-bold text-[#b3b3b3] hover:text-white transition cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentSearches.map((term) => (
                <div
                  key={term}
                  className="inline-flex items-center gap-1.5 pl-3.5 pr-1.5 py-1.5 rounded-full bg-[#242424] hover:bg-[#2f2f2f] transition text-xs font-semibold text-white"
                >
                  <button
                    type="button"
                    onClick={() => setQuery(term)}
                    className="cursor-pointer"
                  >
                    {term}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${term}`}
                    onClick={() => removeRecentSearch(term)}
                    className="p-0.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/10 transition cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <h1 className="text-2xl font-bold tracking-tight text-white mb-4">
            Browse all
          </h1>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {BROWSE_CATEGORIES.map(({ label, query: q, color, icon: Icon }) => (
              <button
                key={label}
                type="button"
                onClick={() => setQuery(q)}
                style={{ backgroundColor: color }}
                className="relative h-40 md:h-44 rounded-lg p-4 text-left overflow-hidden cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all shadow-[0_8px_24px_rgba(0,0,0,0.35)] group"
              >
                <span className="relative z-10 text-xl md:text-[22px] font-extrabold tracking-tight text-white block pr-8 leading-tight">
                  {label}
                </span>

                {/* Classic Spotify tilted bottom-right graphic tile */}
                <div className="absolute -right-3 -bottom-3 w-24 h-24 rounded-md bg-black/20 backdrop-blur-xs shadow-2xl rotate-[24deg] flex items-center justify-center border border-white/10 group-hover:rotate-[18deg] group-hover:scale-105 transition-transform duration-300">
                  <Icon size={38} className="text-white/90 -rotate-[12deg]" />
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
      <div className="sticky top-0 z-20 flex items-center gap-2 overflow-x-auto scrollbar-hide px-5 md:px-6 py-3.5 bg-[#121212]/95 backdrop-blur-md">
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
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 px-5 md:px-6">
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
                          <h3 className="text-3xl font-extrabold tracking-tight text-white line-clamp-1">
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
            </>
          )}

          {/* Dedicated Full Songs Table */}
          {activeFilter === "Songs" && songs.length > 0 && (
            <div className="px-4 md:px-6 space-y-0.5">
              <div className="flex items-center gap-3.5 px-3 py-2 mb-1 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#b3b3b3]">
                <span className="w-6 text-center">#</span>
                <span className="flex-1">Title</span>
                <span className="hidden md:block w-44">Album</span>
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
            <div className="px-5 md:px-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2">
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
            <div className="px-5 md:px-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2">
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
            <div className="px-5 md:px-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2">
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
