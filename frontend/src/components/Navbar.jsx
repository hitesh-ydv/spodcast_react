import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import {
  Home,
  Search,
  X,
  Clock,
  Bell,
  Users,
  Radio,
  MessageCircle,
  LogOut,
  User as UserIcon,
  Settings,
  Compass,
  Share2,
  Download,
  Sparkles,
} from "lucide-react";
import { useSearch } from "@/context/SearchContext";
import { useLibrary } from "@/context/LibraryContext";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useRecent } from "@/context/RecentContext";
import { useQuickPicks } from "@/context/QuickPicksContext";
import { useRoom } from "@/context/RoomContext";
import { useDm } from "@/context/DmContext";
import { useSettings } from "@/context/SettingsContext";
import { useCurrentUser } from "@/hooks/service";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { broadcastLogout } from "@/utils/logoutChannel";
import { copyToClipboard } from "@/utils/clipboard";
import { notify } from "@/utils/toast";
import BrandMark from "./BrandMark";
import Tooltip from "./Tooltip";

const RoomModal = lazy(() => import("./RoomModal"));

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef(null);
  const searchWrapRef = useRef(null);

  const { query, setQuery } = useSearch();
  const { clearLibraryData } = useLibrary();
  const { clearPlaylistsData } = useUserPlaylists();
  const { clearRecentPlayed } = useRecent();
  const { clearQuickPicksData } = useQuickPicks();
  const { room, unreadChatCount } = useRoom();
  const { totalBadge: dmUnreadBadge } = useDm() || {};
  const {
    clearUserData,
    recentSearches,
    removeRecentSearch,
    clearRecentSearches,
  } = useSettings();
  const { data: user } = useCurrentUser();
  const { canInstall, isIOS, promptInstall } = usePWAInstall();

  const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const isHomePage = location.pathname === "/";
  const isSearchPage = location.pathname === "/search";
  const isBrowseActive = isSearchPage && !query.trim();
  const showRecentDropdown =
    isSearchFocused && !query.trim() && recentSearches.length > 0;

  // Global Cmd/Ctrl + K shortcut to jump to search
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (location.pathname !== "/search") navigate("/search");
        requestAnimationFrame(() => inputRef.current?.focus());
      } else if (e.key === "Escape" && isSearchFocused) {
        setIsSearchFocused(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [location.pathname, navigate, isSearchFocused]);

  // Close recent searches dropdown on outside click
  useEffect(() => {
    if (!showRecentDropdown) return;
    const onPointerDown = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [showRecentDropdown]);

  const handleSelectRecent = (term) => {
    setQuery(term);
    setIsSearchFocused(false);
    inputRef.current?.blur();
    if (!isSearchPage) navigate("/search");
  };

  const handleGoHome = () => navigate("/");

  const handleBrowse = () => {
    setQuery("");
    navigate("/search");
  };

  const handleInputChange = (e) => {
    const value = e.target.value;
    setQuery(value);
    if (value.trim().length > 0 && location.pathname !== "/search") {
      navigate("/search");
    }
  };

  const handleShare = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) notify.success("Link copied to clipboard", { id: "share" });
    else notify.error("Couldn't copy link", { id: "share" });
  };

  const handleInstallApp = async () => {
    if (canInstall) {
      const outcome = await promptInstall();
      if (outcome === "accepted") {
        notify.success("Spodcast installed!", { id: "pwa-install" });
      }
      return;
    }
    if (isIOS) {
      notify.info("Tap Share → Add to Home Screen to install Spodcast", {
        id: "pwa-install",
        duration: 5000,
      });
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    clearLibraryData();
    clearPlaylistsData();
    clearRecentPlayed();
    clearQuickPicksData();
    clearUserData();
    broadcastLogout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="w-full min-h-14 sm:min-h-16 2xl:min-h-[72px] px-2.5 sm:px-3 md:px-4 2xl:px-6 flex items-center justify-between gap-2 sm:gap-3 shrink-0 bg-black select-none">
      {/* Left: Brand */}
      <div className="flex items-center gap-3 shrink-0 md:w-auto lg:w-52 xl:w-64 2xl:w-72">
        <button
          type="button"
          onClick={handleGoHome}
          aria-label="Spodcast Home"
          className="cursor-pointer rounded-full hover:opacity-90 transition btn-press"
        >
          <span className="hidden sm:inline-flex">
            <BrandMark size={34} showText />
          </span>
          <span className="inline-flex sm:hidden">
            <BrandMark size={30} />
          </span>
        </button>
      </div>

      {/* Center: Iconic Spotify Home Circle + Compact Pill Search with Browse */}
      <div className="flex items-center justify-center gap-2 flex-1 max-w-[440px] xl:max-w-[500px] 2xl:max-w-[560px] min-[1920px]:max-w-[620px] min-w-0">
        <Tooltip content="Home" placement="bottom">
          <button
            type="button"
            onClick={handleGoHome}
            aria-label="Home"
            className={`hidden md:flex w-10 h-10 lg:w-11 lg:h-11 rounded-full items-center justify-center shrink-0 transition cursor-pointer btn-press ${
              isHomePage
                ? "bg-[#1f1f1f] text-white"
                : "bg-[#1f1f1f] text-[#b3b3b3] hover:text-white hover:bg-[#2a2a2a] hover:scale-[1.03]"
            }`}
          >
            <Home size={20} strokeWidth={isHomePage ? 2.4 : 1.9} />
          </button>
        </Tooltip>

        <div ref={searchWrapRef} className="relative flex-1 min-w-0">
          <div
            onClick={(e) => {
              if (e.target.closest("button")) return;
              if (!isSearchPage) navigate("/search");
              inputRef.current?.focus();
            }}
            className="w-full h-9 sm:h-11 flex items-center gap-2 pl-3 sm:pl-3.5 pr-2 sm:pr-2.5 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] focus-within:bg-[#242424] focus-within:ring-2 focus-within:ring-white/85 transition-all duration-150 cursor-text"
          >
            <Search size={17} className="sm:w-[18px] sm:h-[18px] text-[#b3b3b3] shrink-0" />

            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={handleInputChange}
              onFocus={() => {
                setIsSearchFocused(true);
                if (!isSearchPage) navigate("/search");
              }}
              onBlur={() => setIsSearchFocused(false)}
              placeholder="What do you want to play?"
              aria-label="Search music"
              className="flex-1 min-w-0 h-full bg-transparent text-[13px] sm:text-[13.5px] font-medium text-white placeholder:text-[#b3b3b3] outline-none cursor-text"
            />

            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={(e) => {
                  e.stopPropagation();
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            ) : (
              <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold text-[#9a9a9a] bg-white/[0.06] border border-white/[0.08] rounded shrink-0 pointer-events-none">
                Ctrl K
              </kbd>
            )}

            {/* Spotify divider + Browse button inside search pill */}
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-white/15 shrink-0">
              <Tooltip content="Browse" placement="bottom">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleBrowse();
                  }}
                  aria-label="Browse categories"
                  className={`p-1 rounded-full transition cursor-pointer hover:scale-105 ${
                    isBrowseActive
                      ? "text-violet-400"
                      : "text-[#b3b3b3] hover:text-white"
                  }`}
                >
                  <Compass size={18} strokeWidth={isBrowseActive ? 2.4 : 1.9} />
                </button>
              </Tooltip>
            </div>
          </div>

          <AnimatePresence>
            {showRecentDropdown && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onMouseDown={(e) => e.preventDefault()}
                className="absolute left-0 right-0 top-[calc(100%+8px)] z-[90] rounded-2xl bg-[#242424]/98 backdrop-blur-xl border border-white/10 shadow-[0_18px_48px_rgba(0,0,0,0.72)] p-2 overflow-hidden"
              >
                <div className="flex items-center justify-between px-2.5 pt-1 pb-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#b3b3b3]">
                    Recent searches
                  </span>
                  <button
                    type="button"
                    onClick={() => clearRecentSearches()}
                    className="text-[11px] font-semibold text-[#b3b3b3] hover:text-white transition cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                <div className="space-y-0.5 overflow-hidden">
                  {recentSearches.slice(0, 5).map((term) => (
                    <div
                      key={term}
                      className="group flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/[0.08] transition"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectRecent(term)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                      >
                        <Clock
                          size={14}
                          className="text-[#9a9a9a] group-hover:text-white transition shrink-0"
                        />
                        <span className="text-[13px] font-medium text-white/90 group-hover:text-white truncate">
                          {term}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${term}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeRecentSearch(term);
                        }}
                        className="p-1 rounded-full text-[#9a9a9a] hover:text-white hover:bg-white/15 transition cursor-pointer shrink-0"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Right: Clean Spotify Minimal Actions (Settings lives inside Profile popup) */}
      <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 md:w-auto lg:w-52 xl:w-64 2xl:w-72">
        <Tooltip
          content={
            room?.isConnected ? `Live room ${room.code}` : "Listen Together"
          }
          placement="bottom"
        >
          <button
            type="button"
            onClick={() => setIsRoomModalOpen(true)}
            aria-label="Listen Together"
            className={`h-9 rounded-full flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer btn-press ${
              room?.isConnected
                ? "px-3 bg-violet-500/20 border border-violet-500/40 text-violet-200 hover:bg-violet-500/30"
                : "w-9 justify-center text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f]"
            }`}
          >
            {room?.isConnected ? (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-400" />
                </span>
                <Radio size={14} />
                <span className="hidden xl:inline tabular-nums">
                  {room.participants?.length || 1}
                </span>
                {unreadChatCount > 0 && (
                  <span className="px-1.5 py-[1px] rounded-full bg-violet-500 text-white text-[10px] font-bold tabular-nums">
                    {unreadChatCount}
                  </span>
                )}
              </>
            ) : (
              <Users size={18} />
            )}
          </button>
        </Tooltip>

        <Tooltip content="Messages" placement="bottom">
          <button
            type="button"
            onClick={() => navigate("/messages")}
            aria-label="Messages"
            className={`relative w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer btn-press ${
              location.pathname.startsWith("/messages")
                ? "text-white bg-[#1f1f1f]"
                : "text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f]"
            }`}
          >
            <MessageCircle size={18} />
            {dmUnreadBadge > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-fuchsia-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums ring-2 ring-black">
                {dmUnreadBadge > 9 ? "9+" : dmUnreadBadge}
              </span>
            )}
          </button>
        </Tooltip>

        <Tooltip content="What's New" placement="bottom">
          <button
            type="button"
            onClick={() => navigate("/notifications")}
            aria-label="Notifications"
            className={`hidden sm:flex w-9 h-9 rounded-full items-center justify-center transition cursor-pointer btn-press ${
              location.pathname === "/notifications"
                ? "text-white bg-[#1f1f1f]"
                : "text-[#b3b3b3] hover:text-white hover:bg-[#1f1f1f]"
            }`}
          >
            <Bell size={18} />
          </button>
        </Tooltip>

        {/* Iconic Spotify Avatar Ring */}
        <Menu>
          <MenuButton
            aria-label="Account menu"
            className="cursor-pointer w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#1f1f1f] hover:bg-[#2a2a2a] hover:scale-[1.04] flex items-center justify-center transition shrink-0 btn-press ml-0.5"
          >
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-xs font-bold text-white">
              {user?.avatar ? (
                <img
                  src={user.avatar}
                  alt={user.name || "Profile"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{user?.name?.charAt(0)?.toUpperCase() || "U"}</span>
              )}
            </span>
          </MenuButton>

          <MenuItems
            anchor="bottom end"
            className="z-[80] mt-2 w-56 origin-top-right rounded-[6px] border border-white/10 bg-[#282828] p-1 text-sm text-zinc-100 shadow-[0_16px_40px_rgba(0,0,0,0.65)] focus:outline-none"
          >
            {user?.name && (
              <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
                <p className="text-[13px] font-bold text-white truncate">
                  {user.name}
                </p>
                {user.email && (
                  <p className="text-[11px] text-[#b3b3b3] truncate mt-0.5">
                    {user.email}
                  </p>
                )}
              </div>
            )}

            <MenuItem>
              <button
                type="button"
                onClick={() => navigate(`/user/${user?.google_id || "me"}`)}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium data-[focus]:bg-white/10 cursor-pointer"
              >
                <span>Profile</span>
                <UserIcon size={15} className="text-[#b3b3b3]" />
              </button>
            </MenuItem>

            <MenuItem>
              <button
                type="button"
                onClick={() => navigate("/wrapped")}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium text-violet-300 data-[focus]:bg-violet-500/15 cursor-pointer"
              >
                <span>Spodcast Wrapped</span>
                <Sparkles size={15} />
              </button>
            </MenuItem>

            <MenuItem>
              <button
                type="button"
                onClick={() => navigate("/blend")}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium text-fuchsia-300 data-[focus]:bg-fuchsia-500/15 cursor-pointer"
              >
                <span>Blend with Friends</span>
                <Users size={15} />
              </button>
            </MenuItem>

            <MenuItem>
              <button
                type="button"
                onClick={() => navigate("/notifications")}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium data-[focus]:bg-white/10 cursor-pointer"
              >
                <span>What's New</span>
                <Bell size={15} className="text-[#b3b3b3]" />
              </button>
            </MenuItem>

            <MenuItem>
              <button
                type="button"
                onClick={() => setIsRoomModalOpen(true)}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium data-[focus]:bg-white/10 cursor-pointer"
              >
                <span>Listening Rooms</span>
                <Users size={15} className="text-[#b3b3b3]" />
              </button>
            </MenuItem>

            <MenuItem>
              <button
                type="button"
                onClick={handleShare}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium data-[focus]:bg-white/10 cursor-pointer"
              >
                <span>Share Link</span>
                <Share2 size={15} className="text-[#b3b3b3]" />
              </button>
            </MenuItem>

            {(canInstall || isIOS) && (
              <MenuItem>
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium text-violet-300 data-[focus]:bg-violet-500/15 cursor-pointer"
                >
                  <span>Install App</span>
                  <Download size={15} />
                </button>
              </MenuItem>
            )}

            <MenuItem>
              <button
                type="button"
                onClick={() => navigate("/settings")}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium data-[focus]:bg-white/10 cursor-pointer"
              >
                <span>Settings</span>
                <Settings size={15} className="text-[#b3b3b3]" />
              </button>
            </MenuItem>

            <div className="my-1 h-px bg-white/[0.08]" />

            <MenuItem>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-[13px] font-medium text-red-400 data-[focus]:bg-red-500/15 cursor-pointer"
              >
                <span>Log out</span>
                <LogOut size={15} />
              </button>
            </MenuItem>
          </MenuItems>
        </Menu>
      </div>

      {isRoomModalOpen && (
        <Suspense fallback={null}>
          <RoomModal
            isOpen={isRoomModalOpen}
            onClose={() => setIsRoomModalOpen(false)}
          />
        </Suspense>
      )}
    </header>
  );
}
