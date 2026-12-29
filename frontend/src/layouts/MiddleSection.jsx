import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import LeftSidebar from "../components/LeftSidebar";
import MainContent from "../components/MainContent";
import RightSidebar from "../components/RightSidebar";
import { useAudio } from "../context/AudioContext";

const MiddleSection = () => {
  const { currentSong, rightPanelOpen, rightDrawerOpen, setRightDrawerOpen } =
    useAudio();

  // Auto-close slide-over drawer when resizing up to desktop docked layout or pressing Esc
  useEffect(() => {
    if (!rightDrawerOpen) return;

    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = (e) => {
      if (e.matches) setRightDrawerOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setRightDrawerOpen(false);
    };

    mq.addEventListener?.("change", onMq);
    window.addEventListener("keydown", onKey);
    return () => {
      mq.removeEventListener?.("change", onMq);
      window.removeEventListener("keydown", onKey);
    };
  }, [rightDrawerOpen, setRightDrawerOpen]);

  return (
    <div className="relative flex h-full w-full gap-0 md:gap-2 px-1.5 sm:px-2 pb-1.5 sm:pb-2 2xl:gap-2.5 2xl:px-2.5 2xl:pb-2.5 overflow-hidden bg-black">
      <div className="hidden md:flex h-full shrink-0">
        <LeftSidebar />
      </div>

      <MainContent />

      {/* Docked Right Sidebar on laptop / desktop / large monitors */}
      {currentSong && rightPanelOpen && (
        <div className="hidden lg:flex h-full shrink-0">
          <RightSidebar />
        </div>
      )}

      {/* Slide-over Now Playing / Queue drawer on phones & portrait tablets */}
      <AnimatePresence>
        {currentSong && rightDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-[95] flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setRightDrawerOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 320 }}
              className="relative h-full w-[min(360px,92vw)] shadow-2xl safe-top safe-bottom bg-[#121212]"
            >
              <RightSidebar
                isDrawer
                onClose={() => setRightDrawerOpen(false)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MiddleSection;
