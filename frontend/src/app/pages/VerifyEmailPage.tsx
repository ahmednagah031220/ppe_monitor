import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";

/** Old invite links pointed here; new flow sets password on /setup-account. */
export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token");

  useEffect(() => {
    if (token) {
      navigate(`/setup-account?token=${encodeURIComponent(token)}`, { replace: true });
    }
  }, [navigate, token]);
  if (token) {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <p className="text-muted-foreground">Redirecting…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center p-6">
      <div className="max-w-md w-full border rounded-lg p-6 space-y-4">
        <h1 className="text-2xl font-bold">Account setup</h1>
        <p className="text-muted-foreground text-sm">
          Open the link from your invite email. It will take you to a page where you can verify your email and set
          your password in one step.
        </p>
      </div>
    </div>
  );
}
