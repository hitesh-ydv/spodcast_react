import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AtSign, Check, Loader2, Sparkles, User } from "lucide-react";
import { useDm } from "@/context/DmContext";
import { useCurrentUser } from "@/hooks/service";
import { notify } from "@/utils/toast";

const API_URL2 = import.meta.env.VITE_API_URL2;

function authHeaders() {
  const token = localStorage.getItem("token");
  return token
    ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

/**
 * Shown immediately after login whenever the user hasn't picked their
 * Instagram-style @username and Messages display name yet.
 */
export default function ChatProfileSetupModal() {
  const { profile, profileLoaded, setProfile } = useDm() || {};
  const { data: user } = useCurrentUser();

  const shouldShow = Boolean(profileLoaded && profile && !profile.username);

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [status, setStatus] = useState({ checking: false, available: null, reason: "" });
  const [saving, setSaving] = useState(false);

  // Pre-fill display name with account name so setup takes 2 seconds
  useEffect(() => {
    if (!shouldShow) return;
    setDisplayName((prev) => prev || profile?.name || user?.name || "");
  }, [shouldShow, profile?.name, user?.name]);

  // Live @username availability check
  useEffect(() => {
    if (!shouldShow) return;
    const clean = username.trim().replace(/^@+/, "").toLowerCase();
    if (!clean) {
      setStatus({ checking: false, available: null, reason: "" });
      return;
    }

    const timer = setTimeout(async () => {
      setStatus({ checking: true, available: null, reason: "" });
      try {
        const res = await fetch(
          `${API_URL2}/api/dm/username/check?u=${encodeURIComponent(clean)}`,
          { headers: authHeaders() }
        );
        const data = await res.json();
        setStatus({
          checking: false,
          available: Boolean(data?.available),
          reason: data?.reason || "",
        });
      } catch {
        setStatus({ checking: false, available: null, reason: "" });
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [username, shouldShow]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanUser = username.trim().replace(/^@+/, "").toLowerCase();
    const cleanName = displayName.trim();

    if (cleanName.length < 2) {
      notify.error("Display name must be at least 2 characters", { id: "dm-setup" });
      return;
    }
    if (!cleanUser || status.available === false) {
      notify.error(status.reason || "Pick a valid available @username", { id: "dm-setup" });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_URL2}/api/dm/username`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          username: cleanUser,
          name: cleanName,
          bio: bio.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        notify.error(data?.message || "Couldn't save profile", { id: "dm-setup" });
        return;
      }
      setProfile(data.data);
      notify.success(`Welcome @${data.data.username}!`, { id: "dm-setup" });
    } catch {
      notify.error("Couldn't save profile right now", { id: "dm-setup" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {shouldShow && (
        <motion.div
          key="chat-setup-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl"
        >
          <motion.div
            key="chat-setup-card"
            role="dialog"
            aria-modal="true"
            aria-label="Set up your Spodcast profile"
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-md rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-violet-950/75 via-[#14141c] to-[#0e0e13] border border-white/15 shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 right-0 w-56 h-56 rounded-full bg-fuchsia-500/20 blur-3xl"
            />

            <div className="relative z-10 space-y-6">
              <div className="text-center space-y-2">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center shadow-xl">
                  <Sparkles size={26} className="text-white" />
                </div>
                <h2 className="text-2xl font-black tracking-tight text-white">
                  Set up your profile
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400">
                  Choose the name and unique <span className="text-violet-300 font-semibold">@username</span> friends will see in Messages &amp; Blend. You can edit this anytime later.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Display Name */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                    Display Name
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl bg-black/45 border border-white/15 focus-within:border-violet-400 px-3.5 py-2.5 transition">
                    <User size={16} className="text-zinc-400 shrink-0" />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      maxLength={40}
                      required
                      className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white placeholder:text-zinc-500 outline-none"
                    />
                  </div>
                </div>

                {/* @username */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                    Username
                  </label>
                  <div className="flex items-center gap-2 rounded-xl bg-black/45 border border-white/15 focus-within:border-violet-400 px-3.5 py-2.5 transition">
                    <AtSign size={16} className="text-violet-300 shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.replace(/\s+/g, "").toLowerCase())
                      }
                      placeholder="rahul.beats"
                      maxLength={20}
                      required
                      className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white placeholder:text-zinc-500 outline-none"
                    />
                    {status.checking && (
                      <Loader2 size={15} className="animate-spin text-zinc-400 shrink-0" />
                    )}
                    {!status.checking && status.available === true && (
                      <Check size={16} className="text-emerald-400 shrink-0" />
                    )}
                  </div>
                  {username.trim() && status.available === false && (
                    <p className="text-xs text-rose-400 px-1">
                      {status.reason || "Not available"}
                    </p>
                  )}
                  {username.trim() && status.available === true && (
                    <p className="text-xs text-emerald-400 px-1">
                      @{username.trim().replace(/^@+/, "").toLowerCase()} is available!
                    </p>
                  )}
                </div>

                {/* Optional Bio */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 px-1">
                    Music Bio <span className="text-zinc-600 normal-case">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Late night Hindi & Lo-Fi vibes"
                    maxLength={120}
                    className="w-full rounded-xl bg-black/45 border border-white/15 focus:border-violet-400 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    saving ||
                    !username.trim() ||
                    displayName.trim().length < 2 ||
                    status.available === false ||
                    status.checking
                  }
                  className="w-full py-3 rounded-full bg-white text-black text-sm font-extrabold hover:scale-[1.01] active:scale-[0.98] transition cursor-pointer disabled:opacity-45 shadow-xl mt-2"
                >
                  {saving ? "Saving…" : "Continue to Spodcast"}
                </button>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
