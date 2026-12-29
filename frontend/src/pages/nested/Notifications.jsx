import { useState } from "react";
import { Bell, Music, Mic2 } from "lucide-react";

export default function Notifications() {
  const [tab, setTab] = useState("music");

  return (
    <div className="p-4 sm:p-6 md:p-8 2xl:p-10 max-w-3xl 2xl:max-w-4xl mx-auto">
      <div className="mb-7">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white flex items-center gap-2.5">
          <Bell size={24} className="text-violet-400" />
          What's New
        </h1>
        <p className="text-zinc-400 text-sm mt-1">
          Latest releases from artists and shows you follow.
        </p>
      </div>

      <div className="flex gap-2 mb-8">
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

      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-10 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-500/15 text-violet-400 flex items-center justify-center mb-3">
          {tab === "music" ? <Music size={22} /> : <Mic2 size={22} />}
        </div>
        <h2 className="text-base font-bold text-white">You're all caught up</h2>
        <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
          {tab === "music"
            ? "New drops from your followed artists will show up right here."
            : "Podcast release notifications are coming soon."}
        </p>
      </div>
    </div>
  );
}
