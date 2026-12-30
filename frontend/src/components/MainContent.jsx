import { lazy, Suspense, useEffect, useRef } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import StudioLoader from "./StudioLoader";

const Home = lazy(() => import("../pages/nested/Home"));
const Search = lazy(() => import("../pages/nested/Search"));
const UserProfile = lazy(() => import("../pages/nested/UserProfile"));
const Notifications = lazy(() => import("../pages/nested/Notifications"));
const Artist = lazy(() => import("../pages/nested/Artist"));
const Track = lazy(() => import("../pages/nested/Song"));
const Playlist = lazy(() => import("../pages/nested/Playlist"));
const UserPlaylist = lazy(() => import("../pages/nested/UserPlaylist"));
const Album = lazy(() => import("../pages/nested/Album"));
const LikedSong = lazy(() => import("../pages/nested/LikedSong"));
const LibraryPage = lazy(() => import("../pages/nested/Library"));
const SettingsPage = lazy(() => import("../pages/nested/Settings"));
const WrappedPage = lazy(() => import("../pages/nested/Wrapped"));
const BlendPage = lazy(() => import("../pages/nested/Blend"));
const MessagesPage = lazy(() => import("../pages/nested/Messages"));
const ErrorPage = lazy(() => import("../pages/dashboard/ErrorPage"));

export default function MainContent() {
  const scrollRef = useRef(null);
  const scrollPositionsRef = useRef({});
  const { pathname } = useLocation();

  // Restore scroll position per route without triggering any React re-renders
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = scrollPositionsRef.current[pathname] || 0;
  }, [pathname]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const handleScroll = () => {
      scrollPositionsRef.current[pathname] = el.scrollTop;
    };

    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [pathname]);

  const isFullHeightRoute = pathname.startsWith("/messages");

  return (
    <div
      ref={scrollRef}
      className={`studio-panel flex-1 min-w-0 h-full overflow-x-hidden ${
        isFullHeightRoute
          ? "overflow-hidden flex flex-col"
          : "overflow-y-auto studio-scroll"
      }`}
    >
      <div
        key={pathname}
        className={`page-enter ${
          isFullHeightRoute ? "h-full flex-1 min-h-0 flex flex-col" : "min-h-full"
        }`}
      >
        <Suspense fallback={<StudioLoader label="Loading" />}>
          <Routes>
            <Route
              path="/"
              element={
                <Suspense fallback={<StudioLoader label="Curating your feed" />}>
                  <Home />
                </Suspense>
              }
            />
            <Route
              path="/search"
              element={
                <Suspense fallback={<StudioLoader label="Opening search" />}>
                  <Search />
                </Suspense>
              }
            />
            <Route path="/user/:userid" element={<UserProfile />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route
              path="/artist/:id"
              element={
                <Suspense fallback={<StudioLoader label="Loading artist" />}>
                  <Artist />
                </Suspense>
              }
            />
            <Route path="/song/:id" element={<Track />} />
            <Route path="/playlist/:id" element={<Playlist />} />
            <Route path="/my-playlist/:id" element={<UserPlaylist />} />
            <Route path="/album/:id" element={<Album />} />
            <Route path="/liked" element={<LikedSong />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/wrapped" element={<WrappedPage />} />
            <Route path="/blend" element={<BlendPage />} />
            <Route path="/blend/:code" element={<BlendPage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/messages/:convId" element={<MessagesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<ErrorPage />} />
          </Routes>
        </Suspense>
      </div>
    </div>
  );
}
