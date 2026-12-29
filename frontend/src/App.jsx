import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import StudioToaster from "./components/StudioToaster";
import AuthRoute from "./routes/AuthRoute";
import ProtectedRoute from "./routes/ProtectedRoute";
import { SearchProvider } from "./context/SearchContext";
import { RecentProvider } from "./context/RecentContext";
import { LibraryProvider } from "./context/LibraryContext";
import { UserPlaylistsProvider } from "./context/UserPlaylistsContext";
import { QuickPicksProvider } from "./context/QuickPicksContext";
import { SettingsProvider } from "./context/SettingsContext";
import { OfflineProvider } from "./context/OfflineProvider";
import { ActivityProvider } from "./context/ActivityContext";
import { LoadingProvider } from "./context/LoadingContext";
import TopLoadingBar from "./components/TopLoadingBar";
import StudioLoader from "./components/StudioLoader";
import { listenForLogout } from "./utils/logoutChannel";
import "./App.css";

const Login = lazy(() => import("./pages/auth/Login"));
const Signup = lazy(() => import("./pages/auth/Signup"));
const DashboardLayout = lazy(() => import("./pages/dashboard/DashboardLayout"));

function RouteFallback() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black">
      <StudioLoader label="Starting Spodcast" />
    </div>
  );
}

function App() {
  useEffect(() => {
    const stopListening = listenForLogout(() => {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    });
    const onStorage = (e) => {
      if (e.key === "token" && !e.newValue && window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      stopListening();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    const getSession = async () => {
      try {
        const res = await fetch(
          `${import.meta.env.VITE_API_URL}/api/session`
        );
        const data = await res.json();
        if (data?.token) {
          sessionStorage.setItem("token", data.token);
        }
      } catch {
        // Handled by DashboardLayout retry/maintenance view
      }
    };

    if (!sessionStorage.getItem("token")) {
      getSession();
    }
  }, []);

  useEffect(() => {
    const activate = () => {
      const firstBtn = document.querySelector("button, a, input");
      if (firstBtn) firstBtn.focus();
    };
    document.addEventListener("tv-ready", activate);
    return () => document.removeEventListener("tv-ready", activate);
  }, []);

  return (
    <LoadingProvider>
      <TopLoadingBar />
      <StudioToaster />

      <SettingsProvider>
        <SearchProvider>
          <RecentProvider>
            <LibraryProvider>
              <UserPlaylistsProvider>
                <QuickPicksProvider>
                  <OfflineProvider>
                    <ActivityProvider>
                      <Router>
                        <Suspense fallback={<RouteFallback />}>
                          <Routes>
                            <Route element={<AuthRoute />}>
                              <Route path="/login" element={<Login />} />
                              <Route path="/signup" element={<Signup />} />
                            </Route>

                            <Route element={<ProtectedRoute />}>
                              <Route path="/*" element={<DashboardLayout />} />
                            </Route>
                          </Routes>
                        </Suspense>
                      </Router>
                    </ActivityProvider>
                  </OfflineProvider>
                </QuickPicksProvider>
              </UserPlaylistsProvider>
            </LibraryProvider>
          </RecentProvider>
        </SearchProvider>
      </SettingsProvider>
    </LoadingProvider>
  );
}

export default App;
