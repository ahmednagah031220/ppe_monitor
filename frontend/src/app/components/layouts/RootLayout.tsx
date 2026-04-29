import { Outlet, Navigate } from "react-router";
import { Navbar } from "../navigation/Navbar";
import { useAuth } from "../AuthProvider";

export function RootLayout() {
  const { token, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen grid place-items-center text-muted-foreground">Loading...</div>;
  }
  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      {/* Background gradient effect */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 size-80 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute top-1/2 -left-40 size-80 bg-success/5 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 right-1/3 size-80 bg-primary/5 rounded-full blur-3xl" />
      </div>

      <Navbar />
      <main className="container mx-auto px-4 py-6 relative">
        <Outlet />
      </main>
    </div>
  );
}
