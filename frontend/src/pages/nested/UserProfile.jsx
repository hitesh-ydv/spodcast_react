import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Heart, Disc3, Users, ListMusic, History, Sparkles, ArrowRight } from "lucide-react";
import { useCurrentUser } from "@/hooks/service";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useRecent } from "@/context/RecentContext";
import StudioLoader from "@/components/StudioLoader";
import { extractDominantColor, DEFAULT_THEME } from "@/utils/extractColor";

export default function UserProfile() {
  const { userid } = useParams();
  const navigate = useNavigate();
  const { data: user, isLoading } = useCurrentUser();
  const { likedSongs, library } = useLibrary();
  const { playlists: customPlaylists } = useUserPlaylists();
  const { recentPlayed } = useRecent();
  const [theme, setTheme] = useState(DEFAULT_THEME);

  useEffect(() => {
    if (!user?.avatar) return;
    let active = true;
    extractDominantColor(user.avatar).then((res) => {
      if (active) setTheme(res);
    });
    return () => {
      active = false;
    };
  }, [user?.avatar]);

  if (isLoading) return <StudioLoader label="Loading profile" />;

  if (!user || (userid && userid !== "me" && user.google_id && user.google_id !== userid)) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <h2 className="text-xl font-bold text-white">Profile unavailable</h2>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="mt-4 px-5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-sm font-semibold text-white cursor-pointer"
        >
          Back home
        </button>
      </div>
    );
  }

  const artistCount = library.filter((i) => (i.itemType || i.item_type) === "artist").length;
  const albumCount = library.filter((i) => (i.itemType || i.item_type) === "album").length;
  const playlistCount =
    library.filter((i) => (i.itemType || i.item_type) === "playlist").length +
    customPlaylists.length;

  const stats = [
    { label: "Liked Songs", value: likedSongs.length, icon: Heart, to: "/liked" },
    { label: "Following", value: artistCount, icon: Users, to: "/library" },
    { label: "Saved Albums", value: albumCount, icon: Disc3, to: "/library" },
    { label: "Playlists", value: playlistCount, icon: ListMusic, to: "/library" },
    { label: "Recent Items", value: recentPlayed.length, icon: History, to: "/" },
  ];

  return (
    <div className="min-h-full pb-12" style={{ background: theme.pageGradient }}>
      <div
        className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-left gap-5 sm:gap-6 px-4 sm:px-6 md:px-8 2xl:px-10 py-6 md:py-8"
        style={{ background: theme.heroGradient }}
      >
        {user.avatar ? (
          <img
            src={user.avatar}
            alt={user.name}
            className="w-32 h-32 sm:w-36 sm:h-36 md:w-44 md:h-44 2xl:w-52 2xl:h-52 rounded-full object-cover shadow-2xl border border-white/15 shrink-0"
          />
        ) : (
          <div className="w-32 h-32 sm:w-36 sm:h-36 md:w-44 md:h-44 2xl:w-52 2xl:h-52 rounded-full studio-gradient-btn flex items-center justify-center text-4xl sm:text-5xl font-black text-white shadow-2xl shrink-0">
            {user.name?.charAt(0)?.toUpperCase() || "U"}
          </div>
        )}

        <div className="space-y-1.5 min-w-0">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-zinc-200/80">
            Profile
          </span>
          <h1 className="text-2xl sm:text-4xl md:text-5xl 2xl:text-6xl font-black tracking-tight text-white truncate">
            {user.name}
          </h1>
          {user.email && (
            <p className="text-sm text-zinc-300 font-medium truncate">
              {user.email}
            </p>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-6 md:p-8 2xl:p-10 space-y-6">
        {/* Spodcast Wrapped Banner */}
        <button
          type="button"
          onClick={() => navigate("/wrapped")}
          className="w-full rounded-2xl p-5 sm:p-6 text-left flex items-center justify-between gap-4 bg-gradient-to-r from-violet-600/35 via-fuchsia-600/25 to-pink-600/25 hover:from-violet-600/45 hover:via-fuchsia-600/35 hover:to-pink-600/35 border border-violet-400/25 transition cursor-pointer group"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-2xl studio-gradient-btn flex items-center justify-center shrink-0 shadow-lg">
              <Sparkles size={22} className="text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-black text-white truncate">
                Your Spodcast Wrapped
              </p>
              <p className="text-xs sm:text-sm text-zinc-200/80 truncate mt-0.5">
                Top songs, artists, peak listening clock & downloadable story card
              </p>
            </div>
          </div>
          <ArrowRight
            size={20}
            className="text-white/80 group-hover:translate-x-1 transition-transform shrink-0"
          />
        </button>

        <div>
          <h2 className="text-lg font-bold text-white mb-4">Your Library Overview</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-3.5">
          {stats.map(({ label, value, icon: Icon, to }) => (
            <button
              key={label}
              type="button"
              onClick={() => navigate(to)}
              className="p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-left transition cursor-pointer"
            >
              <Icon size={18} className="text-violet-400 mb-3" />
              <p className="text-2xl font-bold text-white tabular-nums">{value}</p>
              <p className="text-xs font-medium text-zinc-400 mt-0.5">{label}</p>
            </button>
          ))}
          </div>
        </div>
      </div>
    </div>
  );
}
