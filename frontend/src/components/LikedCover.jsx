import { Heart } from "lucide-react";

export default function LikedCover({ className = "w-12 h-12 rounded-lg", iconSize = 20 }) {
  return (
    <div
      className={`bg-gradient-to-br from-violet-600 via-indigo-600 to-fuchsia-500 flex items-center justify-center shadow-inner shrink-0 ${className}`}
    >
      <Heart size={iconSize} fill="white" className="text-white drop-shadow" />
    </div>
  );
}
