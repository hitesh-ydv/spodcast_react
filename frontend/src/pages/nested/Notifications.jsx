import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  Music,
  Mic2,
  Play,
  Pause,
  Heart,
  Plus,
  Check,
  Loader2,
  RefreshCw,
} from "lucide-react";
import StudioLoader from "@/components/StudioLoader";
import SmartImage from "@/components/SmartImage";
import { useHome } from "@/hooks/service";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useRecent } from "@/context/RecentContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSettings } from "@/context/SettingsContext";
import { useCollectionPlayer } from "@/hooks/useCollectionPlayer";
import api from "@/api/api";
import { getArtistList, getArtistNames, getImageUrl, getSongId } from "@/utils/media";

function ReleaseRow({
  item,
  fallbackType = "album",
  isCurrent,
  isPlaying,
  isLoading,
  onPlay,
  onNavigate,
  isSaved,
  onToggleSave,
}) {
  const type = String(item.type || fallbackType).toLowerCase();
  const title = item.title || item.name || "Untitled";
  const artists =
    getArtistNames(item) ||
    item.subtitle ||
    item.more_info?.music ||
    "";
  const year = item.year || item.more_info?.year || "";
  const releaseDate = item.more_info?.release_date || "";
  const image = getImageUrl(item.image, 2);

  return (
    <div
      onClick={onNavigate}
      className="group flex items-center gap-3.5 sm:gap-4 p-3 sm:p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] transition cursor-pointer"
    >
      <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-lg overflow-hidden shrink-0 bg-[#222222] shadow-md">
        <SmartImage
          src={image}
          alt={title}
          className="w-full h-full object-cover"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <p
            className={`text-[15px] sm:text-base font-bold truncate ${
              isCurrent ? "text-violet-300" : "text-white"
            }`}
          >
            {title}
          </p>
        </div>

        {artists && (
          <p className="text-xs sm:text-[13px] text-[#b3b3b3] truncate">
            {artists}
          </p>
        )}

        <div className="flex items-center gap-2 pt-0.5 text-[11px] font-medium text-zinc-400">
          <span className="capitalize px-2 py-0.5 rounded-full bg-white/[0.07] text-zinc-300">
            {type}
          </span>
          {(releaseDate || year) && <span>{releaseDate || year}</span>}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {onToggleSave && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave();
            }}
            aria-label={isSaved ? `Remove ${title}` : `Save ${title}`}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
              isSaved
                ? "text-violet-400 bg-violet-500/15 hover:bg-violet-500/25"
                : "text-zinc-400 hover:text-white hover:bg-white/10"
            }`}
          >
            {type === "song" ? (
              <Heart size={17} fill={isSaved ? "currentColor" : "none"} />
            ) : isSaved ? (
              <Check size={17} />
            ) : (
              <Plus size={17} />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          disabled={isLoading}
          aria-label={isCurrent && isPlaying ? `Pause ${title}` : `Play ${title}`}
          className="w-10 h-10 rounded-full bg-white text-black hover:scale-105 active:scale-95 transition flex items-center justify-center cursor-pointer shadow-lg shrink-0 disabled:opacity-70"
        >
          {isLoading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : isCurrent && isPlaying ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" className="translate-x-[1px]" />
          )}
        </button>
      </div>
    </div>
  );
}

export default function Notifications() {
  const [tab, setTab] = useState("music");
  const navigate = useNavigate();

  const { data, isLoading, isError, refetch } = useHome();
  const { playSong, currentSong, isPlaying, togglePlayPause, setPlaylistSongs } =
    useAudio();
  const {
    toggleLike,
    isLiked,
    toggleLibrary,
    isAlbumSaved,
    isArtistSaved,
    isPlaylistSaved,
  } = useLibrary();
  const { saveToRecent } = useRecent();
  const { recordQuickPick } = useQuickPicks();
  const { settings } = useSettings();
  const { playCollection, isCollectionCurrent, isCollectionLoading } =
    useCollectionPlayer();

  // Reuse Home screen's exact "New releases" (new_albums) + new song drops from new_trending
  const { newReleases, trendingSongs } = useMemo(() => {
    const albums = Array.isArray(data?.new_albums) ? data.new_albums : [];
    const seen = new Set(albums.map((a) => `${a.type || "album"}-${a.id}`));
    const songs = (Array.isArray(data?.new_trending) ? data.new_trending : []).filter(
      (item) => {
        const type = String(item.type || "").toLowerCase();
        const key = `${type}-${item.id}`;
        if (type !== "song" || seen.has(key)) return false;
        seen.add(key);
        return true;
      }
    );
    return { newReleases: albums, trendingSongs: songs };
  }, [data]);

  const handleSongPlay = async (song) => {
    const id = getSongId(song);
    if (!id) return;
    if (getSongId(currentSong) === id) {
      togglePlayPause();
      return;
    }

    playSong(id, null, true);
    if (settings.autoplay) {
      try {
        const { data: res } = await api.get(`/api/songs/${id}/suggestions`);
        if (Array.isArray(res?.data)) {
          setPlaylistSongs([{ ...song, name: song.name || song.title }, ...res.data]);
        }
      } catch {
        // Keep queue as-is
      }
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

  const getPlaybackProps = (item, fallbackType = "album") => {
    const type = String(item.type || fallbackType).toLowerCase();
    const id = String(item.id || "");
    if (type === "song") {
      return {
        isCurrent: getSongId(currentSong) === id,
        isLoading: false,
        onPlay: () => handleSongPlay(item),
        onNavigate: () => navigate(`/song/${id}`),
        isSaved: isLiked(id),
        onToggleSave: () =>
          toggleLike({
            id,
            name: item.title || item.name,
            image: item.image,
            artists: item.artists,
          }),
      };
    }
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
      onNavigate: () => navigate(`/${type}/${id}`),
      isSaved:
        type === "album"
          ? isAlbumSaved(id)
          : type === "artist"
          ? isArtistSaved(id)
          : isPlaylistSaved(id),
      onToggleSave: () => toggleLibrary(item, type),
    };
  };

  const hasMusicDrops = newReleases.length > 0 || trendingSongs.length > 0;

  return (
    <div className="p-4 sm:p-6 md:p-8 2xl:p-10 max-w-3xl 2xl:max-w-4xl mx-auto pb-14">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white flex items-center gap-2.5">
          <Bell size={24} className="text-violet-400" />
          What's New
        </h1>
        <p className="text-zinc-400 text-sm mt-1">
          Latest releases and fresh drops from the Home feed.
        </p>
      </div>

      <div className="flex gap-2 mb-7">
        <button
          type="button"
          onClick={() => setTab("music")}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            tab === "music"
              ? "bg-white text-black"
              : "bg-white/[0.07] text-zinc-300 hover:bg-white/[0.12]"
          }`}
        >
          <Music size={14} />
          Music
        </button>
        <button
          type="button"
          onClick={() => setTab("podcasts")}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
            tab === "podcasts"
              ? "bg-white text-black"
              : "bg-white/[0.07] text-zinc-300 hover:bg-white/[0.12]"
          }`}
        >
          <Mic2 size={14} />
          Podcasts & Shows
        </button>
      </div>

      {tab === "podcasts" && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-10 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-500/15 text-violet-400 flex items-center justify-center mb-3">
            <Mic2 size={22} />
          </div>
          <h2 className="text-base font-bold text-white">You're all caught up</h2>
          <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
            Podcast release notifications are coming soon.
          </p>
        </div>
      )}

      {tab === "music" && isLoading && (
        <div className="py-12">
          <StudioLoader label="Loading new releases" />
        </div>
      )}

      {tab === "music" && !isLoading && isError && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-10 text-center space-y-3">
          <h2 className="text-base font-bold text-white">
            Couldn't load new releases
          </h2>
          <p className="text-xs text-zinc-400">
            Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer transition"
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      )}

      {tab === "music" && !isLoading && !isError && !hasMusicDrops && (
        <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-10 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-500/15 text-violet-400 flex items-center justify-center mb-3">
            <Music size={22} />
          </div>
          <h2 className="text-base font-bold text-white">You're all caught up</h2>
          <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
            Fresh drops from the Home feed will show up right here.
          </p>
        </div>
      )}

      {tab === "music" && !isLoading && !isError && hasMusicDrops && (
        <div className="space-y-8">
          {newReleases.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">New Releases</h2>
              <div className="space-y-2">
                {newReleases.map((item) => {
                  const props = getPlaybackProps(item, "album");
                  return (
                    <ReleaseRow
                      key={`${item.type || "album"}-${item.id}`}
                      item={item}
                      fallbackType="album"
                      isCurrent={props.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={props.isLoading}
                      onPlay={props.onPlay}
                      onNavigate={props.onNavigate}
                      isSaved={props.isSaved}
                      onToggleSave={props.onToggleSave}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {trendingSongs.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-bold text-white">
                Fresh & Trending Songs
              </h2>
              <div className="space-y-2">
                {trendingSongs.map((item) => {
                  const props = getPlaybackProps(item, "song");
                  return (
                    <ReleaseRow
                      key={`song-${item.id}`}
                      item={item}
                      fallbackType="song"
                      isCurrent={props.isCurrent}
                      isPlaying={isPlaying}
                      isLoading={props.isLoading}
                      onPlay={props.onPlay}
                      onNavigate={props.onNavigate}
                      isSaved={props.isSaved}
                      onToggleSave={props.onToggleSave}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
