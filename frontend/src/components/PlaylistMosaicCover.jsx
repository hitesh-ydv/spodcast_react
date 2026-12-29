import { ListMusic } from "lucide-react";
import SmartImage from "./SmartImage";
import { getImageUrl } from "@/utils/media";

export default function PlaylistMosaicCover({
  images = [],
  title = "Playlist",
  className = "w-12 h-12 rounded-md",
  iconSize = 20,
}) {
  const valid = (Array.isArray(images) ? images : []).filter(Boolean).slice(0, 4);

  if (valid.length >= 4) {
    return (
      <div
        className={`grid grid-cols-2 grid-rows-2 overflow-hidden bg-[#242424] shrink-0 ${className}`}
      >
        {valid.map((src, idx) => (
          <SmartImage
            key={`${src}-${idx}`}
            src={getImageUrl(src, 1)}
            alt={idx === 0 ? title : ""}
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }

  if (valid.length >= 1) {
    return (
      <div className={`overflow-hidden bg-[#242424] shrink-0 ${className}`}>
        <SmartImage
          src={getImageUrl(valid[0], 2)}
          alt={title}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`bg-gradient-to-br from-[#2a2438] via-[#1f1f26] to-[#17171c] flex items-center justify-center border border-white/[0.06] shrink-0 ${className}`}
    >
      <ListMusic size={iconSize} className="text-violet-300/80" />
    </div>
  );
}
