import LeftSidebar from "../components/LeftSidebar";
import MainContent from "../components/MainContent";
import RightSidebar from "../components/RightSidebar";
import { useAudio } from "../context/AudioContext";

const MiddleSection = () => {
  const { currentSong, rightPanelOpen } = useAudio();

  return (
    <div className="flex h-full w-full gap-2 px-2 pb-2 overflow-hidden bg-black">
      <div className="hidden md:flex h-full">
        <LeftSidebar />
      </div>

      <MainContent />

      {currentSong && rightPanelOpen && (
        <div className="hidden lg:flex h-full">
          <RightSidebar />
        </div>
      )}
    </div>
  );
};

export default MiddleSection;
