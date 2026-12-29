import { GoogleLogin } from "@react-oauth/google";
import { motion, AnimatePresence } from "framer-motion";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useRecent } from "@/context/RecentContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useSettings } from "@/context/SettingsContext";
import BrandMark from "@/components/BrandMark";
import { notify } from "@/utils/toast";

const URL = import.meta.env.VITE_API_URL2;

const TAGLINES = [
  "Millions of tracks. Instant vibes.",
  "Listen together in real-time rooms.",
  "Clean, fast, distraction-free audio.",
  "Your soundtrack starts here.",
];

export default function Login() {
  const navigate = useNavigate();
  const { clearLibraryData, fetchLikedSongs, fetchLibrary } = useLibrary();
  const { clearPlaylistsData, fetchPlaylists } = useUserPlaylists();
  const { clearRecentPlayed, fetchRecent } = useRecent();
  const { clearQuickPicksData, fetchQuickPicks } = useQuickPicks();
  const { clearUserData, bootstrapUserData } = useSettings();

  const [loading, setLoading] = useState(false);
  const [taglineIdx, setTaglineIdx] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setTaglineIdx((prev) => (prev + 1) % TAGLINES.length);
    }, 3200);
    return () => clearInterval(interval);
  }, []);

  const handleSuccess = async (credentialResponse) => {
    try {
      setLoading(true);
      const { data } = await axios.post(`${URL}/api/auth/google`, {
        idToken: credentialResponse.credential,
      });

      localStorage.setItem("token", data.token);
      localStorage.removeItem("user");

      clearLibraryData();
      clearPlaylistsData();
      clearRecentPlayed();
      clearQuickPicksData();
      clearUserData();

      await Promise.all([
        fetchLikedSongs(),
        fetchLibrary(),
        fetchPlaylists(),
        fetchRecent(),
        fetchQuickPicks(),
        bootstrapUserData(),
      ]);
      navigate("/", { replace: true });
    } catch {
      notify.error("Sign-in failed. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-black flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
      {/* GPU-composited ambient aurora orbs (0 JS per frame) */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full bg-violet-600/25 blur-[140px] aurora-1" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-[460px] h-[460px] rounded-full bg-indigo-600/25 blur-[140px] aurora-2" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.8) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
        className="relative w-full max-w-md z-10"
      >
        <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#121212] p-6 sm:p-9 md:p-10 shadow-[0_24px_80px_rgba(0,0,0,0.7)] text-center">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/50 to-transparent" />

          {/* Spinning Vinyl + Brand Emblem */}
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 mx-auto mb-5 sm:mb-6">
            <div className="spin-vinyl w-full h-full rounded-full bg-[#09090d] border border-white/10 shadow-xl flex items-center justify-center">
              <div className="w-[74%] h-[74%] rounded-full border border-white/[0.06] flex items-center justify-center">
                <div className="w-[58%] h-[58%] rounded-full border border-white/[0.08] flex items-center justify-center">
                  <BrandMark size={30} />
                </div>
              </div>
            </div>
          </div>

          <h1 className="text-3xl font-black tracking-tight text-white">
            Spodcast
          </h1>

          <div className="h-6 mt-2 mb-8 flex items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={taglineIdx}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="text-sm text-zinc-400 font-medium"
              >
                {TAGLINES[taglineIdx]}
              </motion.p>
            </AnimatePresence>
          </div>

          <div className="flex justify-center min-h-[44px] items-center">
            {loading ? (
              <div className="w-8 h-8 border-2 border-white/15 border-t-violet-500 rounded-full animate-spin" />
            ) : (
              <GoogleLogin
                onSuccess={handleSuccess}
                onError={() => notify.error("Google login failed")}
                theme="filled_black"
                shape="pill"
                size="large"
              />
            )}
          </div>

          <p className="text-xs text-zinc-500 mt-8 leading-relaxed">
            Sign in with Google to sync your liked songs, library, and listening rooms.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
