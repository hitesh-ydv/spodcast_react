import { useEffect } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useCurrentUser } from "@/hooks/service";
import StudioLoader from "@/components/StudioLoader";

// Fail-closed route guard: verifies token with backend /api/user/me before rendering dashboard
const ProtectedRoute = () => {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const { data: user, isLoading, isError } = useCurrentUser();

  useEffect(() => {
    if (!token) return;
    const parts = token.trim().split(".");
    if (parts.length !== 3 || parts.some((p) => !p)) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
    }
  }, [token]);

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black">
        <StudioLoader label="Verifying session" />
      </div>
    );
  }

  if (isError || !user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
