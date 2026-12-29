import { createContext, useContext } from "react";

const SkelThemeContext = createContext("spod-skel-obsidian");

const SHIMMER_BY_MODE = {
  home: "spod-skel-obsidian",
  "detail-round": "spod-skel-aurora",
  detail: "spod-skel-silver",
  search: "spod-skel-scan",
  list: "spod-skel-pulse",
  inline: "spod-skel-soft",
  auth: "spod-skel-champagne",
};

function resolveVariant(variant, label) {
  if (variant && variant !== "page") return variant;
  const text = String(label || "").toLowerCase();
  if (/starting|verifying|checking/.test(text)) return "auth";
  if (/search/.test(text)) return "search";
  if (/release/.test(text)) return "list";
  if (/artist|profile/.test(text)) return "detail-round";
  if (/album|playlist|track|liked/.test(text)) return "detail";
  return "home";
}

function Skel({ className = "", delay = 0 }) {
  const shimmerClass = useContext(SkelThemeContext);
  return (
    <div
      aria-hidden="true"
      className={`spod-skeleton ${shimmerClass} ${className}`}
      style={delay ? { "--skel-delay": `${delay}s` } : undefined}
    />
  );
}

export default function StudioLoader({
  label = "Loading",
  variant = "page", // "page" | "inline" | "home" | "detail" | "detail-round" | "search" | "list" | "auth"
}) {
  const mode = resolveVariant(variant, label);
  const shimmerClass = SHIMMER_BY_MODE[mode] || "spod-skel-obsidian";

  const wrap = (content) => (
    <SkelThemeContext.Provider value={shimmerClass}>
      {content}
    </SkelThemeContext.Provider>
  );

  if (mode === "inline") {
    return wrap(
      <div
        role="status"
        aria-label={label || "Loading"}
        className="w-full px-2 py-2 space-y-2"
      >
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 p-1.5">
            <Skel className="w-11 h-11 rounded-md shrink-0" delay={i * 0.08} />
            <div className="flex-1 min-w-0 space-y-2">
              <Skel
                className={`h-3 rounded-full ${i % 2 === 0 ? "w-3/4" : "w-3/5"}`}
                delay={i * 0.08 + 0.04}
              />
              <Skel
                className="h-2.5 w-2/5 rounded-full opacity-75"
                delay={i * 0.08 + 0.07}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "auth") {
    return wrap(
      <div
        role="status"
        aria-label={label || "Loading"}
        className="w-full h-dvh bg-black flex flex-col p-2.5 gap-2.5 select-none"
      >
        {/* Subtle navbar skeleton */}
        <div className="h-12 sm:h-14 flex items-center justify-between gap-4 px-2">
          <Skel className="w-8 h-8 sm:w-28 sm:h-8 rounded-full" />
          <Skel className="flex-1 max-w-md h-10 rounded-full" />
          <div className="flex items-center gap-2">
            <Skel className="w-8 h-8 rounded-full" />
            <Skel className="w-9 h-9 rounded-full" />
          </div>
        </div>

        {/* Main panel skeleton */}
        <div className="flex-1 min-h-0 flex gap-2.5">
          <div className="hidden md:flex flex-col w-60 rounded-lg bg-[#121212] p-3 gap-3">
            <Skel className="h-5 w-28 rounded-full mb-1" />
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skel className="w-11 h-11 rounded-md shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skel className="h-3 w-3/4 rounded-full" />
                  <Skel className="h-2.5 w-1/2 rounded-full opacity-70" />
                </div>
              </div>
            ))}
          </div>

          <div className="flex-1 rounded-lg bg-[#121212] p-5 space-y-6 overflow-hidden">
            <div className="flex gap-2">
              <Skel className="w-12 h-8 rounded-full" />
              <Skel className="w-16 h-8 rounded-full" />
              <Skel className="w-20 h-8 rounded-full" />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skel key={i} className="h-14 rounded-[4px]" />
              ))}
            </div>
            <div className="space-y-3">
              <Skel className="h-5 w-44 rounded-full" />
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="space-y-2.5">
                    <Skel className="aspect-square w-full rounded-lg" />
                    <Skel className="h-3.5 w-4/5 rounded-full" />
                    <Skel className="h-3 w-3/5 rounded-full opacity-70" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer player bar skeleton */}
        <div className="h-16 flex items-center justify-between gap-4 px-2">
          <div className="flex items-center gap-3 w-48">
            <Skel className="w-11 h-11 rounded-md shrink-0" />
            <div className="flex-1 space-y-2 hidden sm:block">
              <Skel className="h-3 w-28 rounded-full" />
              <Skel className="h-2.5 w-20 rounded-full opacity-70" />
            </div>
          </div>
          <div className="hidden sm:flex flex-col items-center gap-2 flex-1 max-w-md">
            <div className="flex items-center gap-3">
              <Skel className="w-6 h-6 rounded-full" />
              <Skel className="w-8 h-8 rounded-full" />
              <Skel className="w-6 h-6 rounded-full" />
            </div>
            <Skel className="w-full h-1 rounded-full" />
          </div>
          <div className="hidden sm:flex items-center gap-2 w-32 justify-end">
            <Skel className="w-24 h-1.5 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  if (mode === "detail" || mode === "detail-round") {
    const isRound = mode === "detail-round";
    return wrap(
      <div
        role="status"
        aria-label={label || "Loading"}
        className="w-full min-h-full select-none"
      >
        {/* Hero Banner */}
        <div className="flex flex-col items-center sm:flex-row sm:items-end gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 pt-8 pb-6 bg-gradient-to-b from-white/[0.06] to-transparent">
          <Skel
            className={`w-40 h-40 sm:w-44 sm:h-44 md:w-52 md:h-52 shrink-0 shadow-2xl ${
              isRound ? "rounded-full" : "rounded-lg"
            }`}
          />
          <div className="flex-1 w-full flex flex-col items-center sm:items-start gap-3 pb-1">
            <Skel className="h-3 w-16 rounded-full opacity-70" />
            <Skel className="h-8 sm:h-11 w-3/4 max-w-sm rounded-lg" />
            <Skel className="h-3.5 w-1/2 max-w-xs rounded-full opacity-75" />
          </div>
        </div>

        {/* Action Row */}
        <div className="flex items-center gap-4 px-4 sm:px-6 md:px-8 py-4">
          <Skel className="w-12 h-12 rounded-full" />
          <Skel className="w-8 h-8 rounded-full opacity-75" />
          <Skel className="w-8 h-8 rounded-full opacity-75" />
        </div>

        {/* Tracklist Rows */}
        <div className="px-4 sm:px-6 md:px-8 pb-10 space-y-2.5">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3.5 py-2 px-2">
              <Skel className="w-4 h-3.5 rounded shrink-0 opacity-60" delay={i * 0.05} />
              <Skel className="w-11 h-11 rounded shrink-0" delay={i * 0.05 + 0.02} />
              <div className="flex-1 min-w-0 space-y-2">
                <Skel
                  className={`h-3.5 rounded-full ${
                    i % 3 === 0 ? "w-2/5" : i % 3 === 1 ? "w-3/5" : "w-1/2"
                  }`}
                  delay={i * 0.05 + 0.04}
                />
                <Skel className="h-2.5 w-1/4 rounded-full opacity-70" delay={i * 0.05 + 0.06} />
              </div>
              <Skel className="hidden sm:block w-10 h-3 rounded-full opacity-60" delay={i * 0.05 + 0.08} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === "search") {
    return wrap(
      <div
        role="status"
        aria-label={label || "Loading"}
        className="w-full px-4 sm:px-6 md:px-8 pt-5 pb-12 space-y-7 select-none"
      >
        <div className="flex gap-2">
          {["w-12", "w-16", "w-16", "w-16", "w-20"].map((w, i) => (
            <Skel key={i} className={`${w} h-8 rounded-full`} />
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-6">
          <div className="space-y-3">
            <Skel className="h-5 w-28 rounded-full" />
            <div className="rounded-xl bg-white/[0.03] p-5 space-y-4">
              <Skel className="w-24 h-24 rounded-lg" />
              <Skel className="h-6 w-3/5 rounded-md" />
              <Skel className="h-3.5 w-2/5 rounded-full opacity-70" />
            </div>
          </div>

          <div className="space-y-3">
            <Skel className="h-5 w-20 rounded-full" />
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 p-1.5">
                  <Skel className="w-11 h-11 rounded shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skel className="h-3.5 w-1/2 rounded-full" />
                    <Skel className="h-2.5 w-1/3 rounded-full opacity-70" />
                  </div>
                  <Skel className="w-9 h-3 rounded-full opacity-60" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <Skel className="h-5 w-32 rounded-full" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-2.5">
                <Skel className="aspect-square w-full rounded-lg" />
                <Skel className="h-3.5 w-4/5 rounded-full" />
                <Skel className="h-3 w-3/5 rounded-full opacity-70" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === "list") {
    return wrap(
      <div
        role="status"
        aria-label={label || "Loading"}
        className="w-full space-y-3 select-none"
      >
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4 p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.04]"
          >
            <Skel className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg shrink-0" delay={i * 0.06} />
            <div className="flex-1 min-w-0 space-y-2">
              <Skel
                className={`h-4 rounded-full ${i % 2 === 0 ? "w-2/5" : "w-1/2"}`}
                delay={i * 0.06 + 0.03}
              />
              <Skel className="h-3 w-1/3 rounded-full opacity-70" delay={i * 0.06 + 0.05} />
              <Skel className="h-4 w-16 rounded-full opacity-60" delay={i * 0.06 + 0.07} />
            </div>
            <Skel className="w-10 h-10 rounded-full shrink-0" delay={i * 0.06 + 0.09} />
          </div>
        ))}
      </div>
    );
  }

  // Default: Spotify-exact Home feed skeleton
  return wrap(
    <div
      role="status"
      aria-label={label || "Loading"}
      className="w-full px-3.5 sm:px-5 md:px-6 2xl:px-8 pt-4 sm:pt-5 pb-12 space-y-7 select-none"
    >
      {/* Filter chips */}
      <div className="flex items-center gap-2">
        <Skel className="w-12 h-8 rounded-full" />
        <Skel className="w-16 h-8 rounded-full" />
        <Skel className="w-18 h-8 rounded-full" />
        <Skel className="w-20 h-8 rounded-full" />
      </div>

      {/* Quick Picks 8-tile grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 h-12 sm:h-14 rounded-[4px] bg-white/[0.03] overflow-hidden pr-3"
          >
            <Skel className="w-12 h-12 sm:w-14 sm:h-14 rounded-none shrink-0" delay={i * 0.045} />
            <Skel
              className={`h-3 rounded-full ${i % 2 === 0 ? "w-3/5" : "w-1/2"}`}
              delay={i * 0.045 + 0.04}
            />
          </div>
        ))}
      </div>

      {/* Two horizontal card shelves */}
      {[0, 1].map((shelf) => (
        <div key={shelf} className="space-y-3.5">
          <div className="flex items-center justify-between">
            <Skel className={`${shelf === 0 ? "w-48" : "w-36"} h-6 rounded-md`} delay={shelf * 0.1} />
            <Skel className="w-14 h-3.5 rounded-full opacity-60" delay={shelf * 0.1 + 0.05} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className={`space-y-2.5 ${i >= 4 ? "hidden lg:block" : ""} ${
                  i >= 5 ? "hidden xl:block" : ""
                }`}
              >
                <Skel
                  className="aspect-square w-full rounded-lg"
                  delay={shelf * 0.12 + i * 0.055}
                />
                <Skel
                  className="h-3.5 w-4/5 rounded-full"
                  delay={shelf * 0.12 + i * 0.055 + 0.04}
                />
                <Skel
                  className="h-3 w-3/5 rounded-full opacity-70"
                  delay={shelf * 0.12 + i * 0.055 + 0.07}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
