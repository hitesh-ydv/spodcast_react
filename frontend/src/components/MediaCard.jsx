import { useState } from "react";
import { Play, Pause, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import SmartImage from "./SmartImage";
import Equalizer from "./Equalizer";
import defaultArtistImg from "@/assets/default-artist.jpg";
import { getArtistList, getImageUrl } from "@/utils/media";
import { endSpodcastDrag, startSpodcastDrag } from "@/utils/dnd";

export default function MediaCard({
  id,
  type = "song",
  title,
  image,
  item,
  subtitle,
  round = false,
  widthClass = "w-[144px] sm:w-[168px] md:w-[178px] xl:w-[192px] 2xl:w-[212px] min-[1920px]:w-[232px]",
  isCurrent = false,
  isPlaying = false,
  isLoading = false,
  onPlay,
}) {
  const navigate = useNavigate();
  const [isDragging, setIsDragging] = useState(false);
  const resolvedImage = getImageUrl(image, 2);
  const artists = item ? getArtistList(item) : [];
  const isActivePlaying = isCurrent && isPlaying;
  const canPlay = typeof onPlay === "function";
  const canDrag = Boolean(
    id && ["song", "album", "playlist", "artist"].includes(type)
  );

  return (
    <div
      role="button"
      tabIndex={0}
      draggable={canDrag}
      onDragStart={(e) => {
        if (!canDrag) return;
        const payload = startSpodcastDrag(
          e,
          { ...(item || {}), id, type, title, name: title, image: image || resolvedImage },
          type
        );
        if (payload) setIsDragging(true);
      }}
      onDragEnd={() => {
        setIsDragging(false);
        endSpodcastDrag();
      }}
      onClick={() => navigate(`/${type}/${id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(`/${type}/${id}`);
        }
      }}
      className={`media-card card-lift group flex-shrink-0 ${widthClass} rounded-md p-2 sm:p-2.5 2xl:p-3 bg-transparent hover:bg-[#1f1f1f] cursor-pointer transition-[opacity,transform,background-color] duration-200 ${
        isDragging ? "opacity-55 scale-[0.97]" : ""
      }`}
    >
      <div
        className={`relative aspect-square w-full overflow-hidden mb-2.5 bg-[#242424] shadow-[0_8px_24px_rgba(0,0,0,0.5)] ${
          round ? "rounded-full" : "rounded-md"
        }`}
      >
        <SmartImage
          src={resolvedImage}
          alt={title}
          fallback={round || type === "artist" ? defaultArtistImg : undefined}
          className="w-full h-full object-cover"
        />

        {isCurrent && (
          <div className="absolute top-2 left-2 bg-black/70 backdrop-blur-md px-2 py-1 rounded-full flex items-center gap-1.5 border border-white/10">
            <Equalizer playing={isPlaying} className="h-3" />
          </div>
        )}

        {canPlay && (
          <button
            type="button"
            disabled={isLoading}
            aria-label={isActivePlaying ? `Pause ${title}` : `Play ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              onPlay(e);
            }}
            className={`card-play-btn btn-press ${
              isActivePlaying || isLoading ? "active" : ""
            } absolute bottom-2 right-2 w-10 h-10 sm:w-12 sm:h-12 rounded-full studio-gradient-btn flex items-center justify-center cursor-pointer hover:scale-[1.06] disabled:cursor-wait`}
          >
            {isLoading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : isActivePlaying ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play
                size={18}
                fill="currentColor"
                strokeWidth={1.8}
                className="translate-x-[1px]"
              />
            )}
          </button>
        )}
      </div>

      <h3
        className={`text-[15px] sm:text-[15.5px] font-semibold truncate leading-[1.25] tracking-[-0.01em] ${
          isCurrent ? "studio-text-gradient" : "text-white"
        }`}
      >
        {title}
      </h3>

      <p className="text-[13px] sm:text-[13.5px] text-[#b3b3b3] line-clamp-2 mt-0.5 leading-[1.32] font-normal min-h-[2.25rem]">
        {subtitle ? (
          subtitle
        ) : artists.length > 0 ? (
          artists.slice(0, 3).map((a, idx) => (
            <span key={a?.id || idx}>
              {a?.id ? (
                <span
                  role="link"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/artist/${a.id}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      navigate(`/artist/${a.id}`);
                    }
                  }}
                  className="hover:underline hover:text-zinc-200 cursor-pointer"
                >
                  {a.name}
                </span>
              ) : (
                <span>{a?.name}</span>
              )}
              {idx < Math.min(artists.length, 3) - 1 && ", "}
            </span>
          ))
        ) : (
          <span className="capitalize">{type}</span>
        )}
      </p>
    </div>
  );
}
