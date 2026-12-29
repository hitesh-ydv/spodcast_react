export default function StudioLoader({
  label = "Loading",
  variant = "page", // "page" | "inline"
}) {
  if (variant === "inline") {
    return (
      <div
        role="status"
        aria-label={label}
        className="flex items-center justify-center gap-2.5 py-7 px-3 text-[#b3b3b3] fade-up-soft"
      >
        <span className="relative w-5 h-5 shrink-0" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="w-full h-full vinyl-orbit-fast">
            <circle
              cx="12"
              cy="12"
              r="9.5"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="2"
            />
            <circle
              cx="12"
              cy="12"
              r="9.5"
              fill="none"
              stroke="#a78bfa"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="24 40"
            />
          </svg>
        </span>
        {label && (
          <span className="text-xs font-medium tracking-wide">{label}</span>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label={label}
      className="relative flex flex-col items-center justify-center w-full h-full min-h-[340px] px-6 select-none overflow-hidden fade-up-soft"
    >
      {/* Whisper-soft ambient halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-56 h-56 rounded-full bg-violet-600/18 blur-[80px] loader-halo"
      />

      {/* Precision Hi-Fi Vinyl Record + Orbiting Hairline Arc */}
      <div className="relative w-24 h-24 flex items-center justify-center">
        {/* Outer orbiting metallic arc */}
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full vinyl-orbit"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="spodcast-arc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c4b5fd" />
              <stop offset="55%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="rgba(139,92,246,0)" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="47"
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1.2"
          />
          <circle
            cx="50"
            cy="50"
            r="47"
            fill="none"
            stroke="url(#spodcast-arc)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="110 190"
          />
        </svg>

        {/* Brushed matte spinning vinyl disc */}
        <div className="relative w-[78px] h-[78px] rounded-full vinyl-grooves vinyl-orbit shadow-[0_12px_36px_rgba(0,0,0,0.75)] border border-white/[0.09] flex items-center justify-center">
          {/* Inner jewel label */}
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 shadow-inner border border-white/20 flex items-center justify-center">
            <div className="w-2.5 h-2.5 rounded-full bg-[#121212] ring-1 ring-white/25" />
          </div>
        </div>
      </div>

      {/* Ultra-clean micro caption */}
      {label && (
        <p className="relative mt-6 text-[10.5px] font-semibold uppercase tracking-[0.26em] text-[#a8a8a8]">
          {label}
        </p>
      )}
    </div>
  );
}
