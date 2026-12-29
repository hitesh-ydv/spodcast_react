import { useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import BrandMark from "@/components/BrandMark";

const URL = import.meta.env.VITE_API_URL2;

export default function Signup() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSignup = async (e) => {
    e.preventDefault();
    setMessage("");
    setIsError(false);
    setLoading(true);

    try {
      await axios.post(`${URL}/api/auth/signup`, {
        name,
        email,
        password,
      });

      setMessage("Verification email sent! Please check your inbox.");
      setIsError(false);
      setLoading(false);
      setTimeout(() => navigate("/login"), 3500);
    } catch (err) {
      setLoading(false);
      setIsError(true);
      setMessage(err.response?.data?.msg || "Signup failed. Please try again.");
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-black flex items-center justify-center p-4">
      <div className="pointer-events-none absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full bg-violet-600/20 blur-[140px] aurora-1" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 w-[420px] h-[420px] rounded-full bg-indigo-600/20 blur-[140px] aurora-2" />

      <form
        onSubmit={handleSignup}
        className="relative z-10 w-full max-w-md p-8 sm:p-10 rounded-xl border border-white/10 bg-[#121212] shadow-2xl space-y-4"
      >
        <div className="flex flex-col items-center gap-3 mb-4">
          <BrandMark size={40} />
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Create your account
          </h2>
        </div>

        <input
          type="text"
          placeholder="Full Name"
          className="w-full px-4 py-3 rounded-xl bg-white/[0.06] border border-white/[0.08] focus:border-violet-500 text-sm text-white placeholder:text-zinc-500 outline-none transition"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />

        <input
          type="email"
          placeholder="Email Address"
          className="w-full px-4 py-3 rounded-xl bg-white/[0.06] border border-white/[0.08] focus:border-violet-500 text-sm text-white placeholder:text-zinc-500 outline-none transition"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password"
          className="w-full px-4 py-3 rounded-xl bg-white/[0.06] border border-white/[0.08] focus:border-violet-500 text-sm text-white placeholder:text-zinc-500 outline-none transition"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full studio-gradient-btn text-white font-semibold py-3 rounded-xl text-sm transition disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Creating account..." : "Sign Up"}
        </button>

        {message && (
          <p
            className={`text-center text-xs font-medium mt-2 ${
              isError ? "text-red-400" : "text-violet-300"
            }`}
          >
            {message}
          </p>
        )}

        <p className="text-center text-zinc-400 text-xs pt-2">
          Already have an account?{" "}
          <button
            type="button"
            className="text-violet-400 hover:underline font-semibold cursor-pointer"
            onClick={() => navigate("/login")}
          >
            Log in
          </button>
        </p>
      </form>
    </div>
  );
}
