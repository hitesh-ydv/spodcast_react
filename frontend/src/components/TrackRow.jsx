import { useState } from "react";
import { Heart, Play, Pause, ListPlus, FolderPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import api from "@/api/api";
import { useSearch } from "@/context/SearchContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import SmartImage from "./SmartImage";
import Equalizer from "./Equalizer";
import Tooltip from "./Tooltip";
import { endSpodcastDrag, startSpodcastDrag } from "@/utils/dnd";
import {
  formatDuration,
  getArtistList,
  getImageUrl,
  getSongId,
  getSongTitle,
} from "@/utils/media";

const artistIdCache = new Map();

export default function TrackRow({
  song,
  index,
  isCurrent = false,
  isPlaying = false,
  isLiked = false,
  onPlay,
  onToggleLike,
  onAddToQueue,
  showAlbum = false,
}) {
  const navigate = useNavigate();
  const { setQuery } = useSearch();
  const playlistsCtx = useUserPlaylists();
  const [isDragging, setIsDragging] = useState(false);
  const id = getSongId(song);
  const title = getSongTitle(song);
  const image = getImageUrl(song.image, 1);
  const artists = getArtistList(song);
  const duration = song.duration ? formatDuration(song.duration) : null;
  const isActivePlaying = isCurrent && isPlaying;

  const handleArtistClick = async (e, artist) => {
    e.stopPropagation();
    if (!artist) return;

    if (artist.id) {
      navigate(`/artist/${artist.id}`);
      return;
    }

    const name = artist.name?.trim();
    if (!name) return;

    const cacheKey = name.toLowerCase();
    if (artistIdCache.has(cacheKey)) {
      const cachedId = artistIdCache.get(cacheKey);
      if (cachedId) navigate(`/artist/${cachedId}`);
      else {
        setQuery(name);
        navigate("/search");
      }
      return;
    }

    try {
      const { data } = await api.get(
        `/api/search/artists?query=${encodeURIComponent(name)}&limit=1`
      );
      const match = data?.data?.results?.[0];
      if (match?.id) {
        artistIdCache.set(cacheKey, match.id);
        navigate(`/artist/${match.id}`);
      } else {
        artistIdCache.set(cacheKey, null);
        setQuery(name);
        navigate("/search");
      }
    } catch {
      setQuery(name);
      navigate("/search");
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={Boolean(id)}
      onDragStart={(e) => {
        if (!id) return;
        const payload = startSpodcastDrag(e, song, "song");
        if (payload) setIsDragging(true);
      }}
      onDragEnd={() => {
        setIsDragging(false);
        endSpodcastDrag();
      }}
      onClick={onPlay}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPlay();
        }
      }}
      className={`cv-auto relative group flex items-center gap-2.5 sm:gap-3.5 px-2 sm:px-3 py-2 rounded-md transition-all duration-150 cursor-pointer ${
        isDragging
          ? "opacity-55 scale-[0.985] bg-violet-500/15"
          : isCurrent
          ? "bg-white/[0.12]"
          : "hover:bg-white/[0.08]"
      }`}
    >
      {/* Active subtle left indicator bar */}
      {isCurrent && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-violet-400"
        />
      )}
      {/* Track number / play indicator */}
      {typeof index === "number" && (
        <div className="w-6 text-center shrink-0 flex items-center justify-center">
          {isCurrent ? (
            <span className="group-hover:hidden">
              <Equalizer playing={isPlaying} className="h-3.5" />
            </span>
          ) : (
            <span className="text-xs font-medium text-zinc-500 tabular-nums group-hover:hidden">
              {index + 1}
            </span>
          )}
          <span className="hidden group-hover:inline-flex text-white">
            {isActivePlaying ? (
              <Pause size={14} fill="currentColor" />
            ) : (
              <Play size={14} fill="currentColor" className="translate-x-[0.5px]" />
            )}
          </span>
        </div>
      )}

      {/* Artwork */}
      <div className="relative w-11 h-11 rounded overflow-hidden shrink-0 bg-[#242424]">
        <SmartImage src={image} alt={title} className="w-full h-full object-cover" />
        {typeof index !== "number" && (
          <div
            className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
              isActivePlaying ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}
          >
            {isActivePlaying ? (
              <Pause size={16} fill="white" className="text-white" />
            ) : (
              <Play
                size={16}
                fill="white"
                className="text-white translate-x-[0.5px]"
              />
            )}
          </div>
        )}
      </div>

      {/* Title & Artist */}
      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (id) navigate(`/song/${id}`);
          }}
          className={`text-[15px] sm:text-[15.5px] font-medium sm:font-semibold leading-[1.25] tracking-[-0.01em] truncate block max-w-full hover:underline cursor-pointer text-left ${
            isCurrent ? "text-violet-300" : "text-white"
          }`}
        >
          {title}
        </button>

        <p className="text-[13px] sm:text-[13.5px] text-[#b3b3b3] leading-[1.25] truncate mt-0.5 font-normal">
          {artists.length > 0 ? (
            artists.map((a, i) => (
              <span key={a?.id || `${a?.name}-${i}`}>
                <span
                  role="link"
                  tabIndex={0}
                  onClick={(e) => handleArtistClick(e, a)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleArtistClick(e, a);
                    }
                  }}
                  className="hover:underline hover:text-white cursor-pointer transition-colors"
                >
                  {a?.name}
                </span>
                {i < artists.length - 1 && ", "}
              </span>
            ))
          ) : (
            <span>Unknown Artist</span>
          )}
        </p>
      </div>

      {/* Optional Album column */}
      {showAlbum && song.album?.name && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (song.album?.id) navigate(`/album/${song.album.id}`);
          }}
          className="hidden lg:block w-44 xl:w-56 2xl:w-64 text-[13px] text-[#b3b3b3] hover:text-white hover:underline truncate text-left cursor-pointer"
        >
          {song.album.name}
        </button>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {playlistsCtx?.openAddToPlaylistModal && (
          <Tooltip content="Add to Playlist">
            <button
              type="button"
              aria-label={`Add ${title} to playlist`}
              onClick={(e) => {
                e.stopPropagation();
                playlistsCtx.openAddToPlaylistModal(song);
              }}
              className="touch-visible p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer"
            >
              <FolderPlus size={16} />
            </button>
          </Tooltip>
        )}

        {onAddToQueue && (
          <Tooltip content="Add to Queue">
            <button
              type="button"
              aria-label={`Add ${title} to queue`}
              onClick={(e) => {
                e.stopPropagation();
                onAddToQueue(song);
              }}
              className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 opacity-0 group-hover:opacity-100 transition cursor-pointer hidden sm:inline-flex"
            >
              <ListPlus size={16} />
            </button>
          </Tooltip>
        )}

        {onToggleLike && (
          <Tooltip content={isLiked ? "Remove from Liked" : "Save to Liked"}>
            <button
              type="button"
              aria-label={isLiked ? "Unlike song" : "Like song"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleLike(song);
              }}
              className={`p-2 rounded-full transition cursor-pointer btn-press ${
                isLiked
                  ? "text-violet-400 opacity-100 heart-pop"
                  : "touch-visible text-zinc-400 hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100"
              }`}
            >
              <Heart
                size={16}
                fill={isLiked ? "currentColor" : "none"}
                strokeWidth={2}
              />
            </button>
          </Tooltip>
        )}

        {duration && (
          <span className="text-[13px] text-[#b3b3b3] tabular-nums w-11 text-right hidden sm:inline">
            {duration}
          </span>
        )}
      </div>
    </div>
  );
}
