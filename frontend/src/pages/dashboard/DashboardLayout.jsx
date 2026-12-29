import { lazy, Suspense, useEffect, useState, useCallback } from "react";
import axios from "axios";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import MiddleSection from "@/layouts/MiddleSection";
import OfflineBanner from "@/components/OfflineBanner";
import MaintenanceModal from "@/components/MaintenanceModal";
import BrandMark from "@/components/BrandMark";
import { AudioProvider } from "@/context/AudioContext";
import { RoomProvider } from "@/context/RoomContext";
import { useOffline } from "@/context/OfflineProvider";
import { useUserPlaylists } from "@/context/UserPlaylistsContext";
import { useAudio } from "@/context/AudioContext";

const PlaylistModal = lazy(() => import("@/components/PlaylistModal"));
const AudioLabModal = lazy(() => import("@/components/AudioLabModal"));

function AudioLabHost() {
  const { isAudioLabOpen } = useAudio();
  if (!isAudioLabOpen) return null;
  return (
    <Suspense fallback={null}>
      <AudioLabModal />
    </Suspense>
  );
}

const API_URL = import.meta.env.VITE_API_URL;

export default function DashboardLayout() {
  const [loading, setLoading] = useState(true);
  const [maintenance, setMaintenance] = useState(false);
  const { showOfflineBanner, isSlowNetwork } = useOffline();
  const { modalState } = useUserPlaylists();

  const init = useCallback(async () => {
    setLoading(true);
    try {
      let token = sessionStorage.getItem("token");
      if (!token) {
        const { data } = await axios.get(`${API_URL}/api/session`, {
          timeout: 10000,
        });
        token = data.token;
        sessionStorage.setItem("token", token);
      }
      setMaintenance(false);
    } catch {
      setMaintenance(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    init();
  }, [init]);

  return (
    <AudioProvider>
      <RoomProvider>
        {loading && (
          <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black gap-5 fade-up-soft">
            <div className="relative flex items-center justify-center">
              <div className="absolute w-32 h-32 rounded-full bg-violet-600/25 blur-[50px] loader-halo" />
              <BrandMark size={52} />
            </div>
            <div className="w-32 h-[2px] rounded-full loader-sweep-track">
              <span className="loader-sweep-bar" />
            </div>
          </div>
        )}

        {!loading && maintenance && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-4">
            <MaintenanceModal isOpen onRetry={init} />
          </div>
        )}

        {!loading && !maintenance && (
          <div className="flex flex-col h-dvh w-full overflow-hidden bg-black text-white safe-top safe-x">
            <Navbar />

            <main className="flex-1 min-h-0 overflow-hidden">
              <MiddleSection />
            </main>

            <Footer />

            <OfflineBanner isOffline={showOfflineBanner} isSlow={isSlowNetwork} />

            {modalState.open && (
              <Suspense fallback={null}>
                <PlaylistModal />
              </Suspense>
            )}

            <AudioLabHost />
          </div>
        )}
      </RoomProvider>
    </AudioProvider>
  );
}
