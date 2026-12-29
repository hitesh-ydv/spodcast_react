import { Volume2, Volume1, VolumeX } from "lucide-react";
import { useAudio } from "@/context/AudioContext";

export default function VolumeControl() {
  const { volume, isMuted, setVolume, toggleMute } = useAudio();
  const displayVol = isMuted ? 0 : volume;

  const Icon =
    displayVol === 0 ? VolumeX : displayVol < 50 ? Volume1 : Volume2;

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleMute}
        aria-label={isMuted ? "Unmute" : "Mute"}
        className="text-zinc-400 hover:text-white p-1.5 rounded-full hover:bg-white/[0.08] transition cursor-pointer"
      >
        <Icon size={18} />
      </button>

      <input
        type="range"
        min="0"
        max="100"
        value={displayVol}
        onChange={(e) => setVolume(e.target.value)}
        aria-label="Volume"
        className="studio-slider w-24"
        style={{
          background: `linear-gradient(to right, #8b5cf6 ${displayVol}%, rgba(255,255,255,0.16) ${displayVol}%)`,
        }}
      />
    </div>
  );
}
