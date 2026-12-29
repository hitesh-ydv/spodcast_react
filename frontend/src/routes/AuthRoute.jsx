import { Navigate, Outlet } from "react-router-dom";
import { useCurrentUser } from "@/hooks/service";
import StudioLoader from "@/components/StudioLoader";

// Only redirects away from /login when the backend verifies the session token is genuinely valid
const AuthRoute = () => {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const { data: user, isLoading } = useCurrentUser();

  if (!token) {
    return <Outlet />;
  }

  if (isLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black">
        <StudioLoader label="Checking session" />
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};

export default AuthRoute;
