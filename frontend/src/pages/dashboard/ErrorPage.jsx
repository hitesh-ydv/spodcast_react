import { Link } from "react-router-dom";
import { Disc3 } from "lucide-react";

export default function ErrorPage() {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[60vh] text-white px-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center text-violet-400 mb-5">
        <Disc3 size={30} />
      </div>
      <h1 className="text-6xl font-black tracking-tight studio-text-gradient">
        404
      </h1>
      <h2 className="text-xl font-bold mt-2">Track not found</h2>
      <p className="text-zinc-400 text-sm mt-1.5 mb-7 max-w-sm">
        The page you're looking for doesn't exist or may have been moved.
      </p>
      <Link
        to="/"
        className="studio-gradient-btn px-6 py-2.5 rounded-full text-sm font-semibold text-white transition"
      >
        Back to Home
      </Link>
    </div>
  );
}
