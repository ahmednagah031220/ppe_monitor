import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Shield, Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Checkbox } from "../components/ui/checkbox";
import { motion } from "motion/react";
import { apiRequest } from "../lib/api";
import { useAuth } from "../components/AuthProvider";
import { toast } from "sonner";
import type { LoginResponseDto, ManagedUserDto } from "../../../../shared/dto";

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuth } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [pendingUser, setPendingUser] = useState<ManagedUserDto | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [requestingReset, setRequestingReset] = useState(false);
  const [showResendInvite, setShowResendInvite] = useState(false);
  const [resendingInvite, setResendingInvite] = useState(false);

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const googleBtnContainerRef = useRef<HTMLDivElement>(null);
  const googleInitializedRef = useRef(false);

  async function loadGoogleScript(): Promise<void> {
    if ((window as any).google?.accounts?.id) return;
    const googleGsiScriptUrl = (import.meta.env.VITE_GOOGLE_GSI_SCRIPT_URL as string | undefined)?.trim();
    if (!googleGsiScriptUrl) {
      throw new Error("Missing required env var: VITE_GOOGLE_GSI_SCRIPT_URL");
    }
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = googleGsiScriptUrl;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Google script"));
      document.head.appendChild(script);
    });
  }

  const finishGoogleSignIn = useCallback(
    async (credential: string) => {
      const result = await apiRequest<LoginResponseDto>("/auth/google", {
        method: "POST",
        body: { id_token: credential },
      });
      if (result.user.force_password_change) {
        setPendingToken(result.token);
        setPendingUser(result.user);
        setEmail(result.user.email);
        toast.info("You must set a new password before continuing.");
        return;
      }
      setAuth({ user: result.user, token: result.token });
      navigate("/");
    },
    [navigate, setAuth],
  );

  useEffect(() => {
    if (!googleClientId || pendingToken) {
      return;
    }
    const el = googleBtnContainerRef.current;
    if (!el) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await loadGoogleScript();
        if (cancelled) return;
        el.innerHTML = "";
        if (!googleInitializedRef.current) {
          (window as any).google.accounts.id.initialize({
            client_id: googleClientId,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: (response: { credential?: string }) => {
              void (async () => {
                setLoading(true);
                try {
                  if (!response.credential) {
                    throw new Error("Google did not return a credential");
                  }
                  await finishGoogleSignIn(response.credential);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Google sign-in failed");
                } finally {
                  setLoading(false);
                }
              })();
            },
          });
          googleInitializedRef.current = true;
        }
        const width = Math.max(240, Math.floor(el.getBoundingClientRect().width || 320));
        (window as any).google.accounts.id.renderButton(el, {
          theme: "outline",
          size: "large",
          width,
          text: "continue_with",
        });
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : "Google sign-in unavailable");
        }
      }
    })();
    return () => {
      cancelled = true;
      el.innerHTML = "";
      const gid = (window as any).google?.accounts?.id;
      if (gid?.cancel) {
        try {
          gid.cancel();
        } catch {
          /* ignore */
        }
      }
    };
  }, [googleClientId, pendingToken, finishGoogleSignIn]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await apiRequest<LoginResponseDto>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      if (result.user.force_password_change) {
        setPendingToken(result.token);
        setPendingUser(result.user);
        toast.info("You must set a new password before continuing.");
        return;
      }
      setAuth({ user: result.user, token: result.token });
      navigate("/");
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unable to sign in";
      toast.error(msg);
      const lower = msg.toLowerCase();
      setShowResendInvite(
        lower.includes("verify your email") ||
          lower.includes("complete account setup") ||
          lower.includes("finish account setup") ||
          lower.includes("invite link has expired") ||
          lower.includes("invite email"),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingToken || !pendingUser) return;
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    setLoading(true);
    try {
      const result = await apiRequest<{ user: ManagedUserDto }>("/auth/change-password", {
        method: "POST",
        token: pendingToken,
        body: { new_password: newPassword },
      });
      setAuth({ user: result.user, token: pendingToken });
      toast.success("Password changed successfully");
      navigate("/");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to change password");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      toast.error("Enter your email first");
      return;
    }
    setRequestingReset(true);
    try {
      await apiRequest("/auth/request-password-reset", {
        method: "POST",
        body: { email },
      });
      toast.success("If the account exists, a reset link was sent.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to request reset");
    } finally {
      setRequestingReset(false);
    }
  };

  const handleResendInvite = async () => {
    if (!email) {
      toast.error("Enter your email first");
      return;
    }
    setResendingInvite(true);
    try {
      await apiRequest("/auth/resend-invite", {
        method: "POST",
        body: { email },
      });
      toast.success("If an unverified account exists, a new setup link was sent.");
      setShowResendInvite(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not resend invite");
    } finally {
      setResendingInvite(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Left Side - Visual */}
      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        className="hidden lg:flex flex-col justify-center items-center bg-gradient-to-br from-primary via-primary/90 to-primary/70 p-12 relative overflow-hidden"
      >
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImdyaWQiIHdpZHRoPSI2MCIgaGVpZ2h0PSI2MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHBhdGggZD0iTSAxMCAwIEwgMCAwIDAgMTAiIGZpbGw9Im5vbmUiIHN0cm9rZT0id2hpdGUiIHN0cm9rZS13aWR0aD0iMC41IiBvcGFjaXR5PSIwLjEiLz48L3BhdHRlcm4+PC9kZWZzPjxyZWN0IHdpZHRoPSIxMDAlIiBoZWlnaHQ9IjEwMCUiIGZpbGw9InVybCgjZ3JpZCkiLz48L3N2Zz4=')] opacity-30" />

        <div className="relative z-10 text-white max-w-md space-y-8">
          <div className="relative">
            <Shield className="size-24 mb-6 drop-shadow-2xl" />
            <div className="absolute -inset-4 bg-white/20 blur-3xl rounded-full" />
          </div>

          <div className="space-y-4">
            <h1 className="text-5xl font-bold leading-tight">
              PPE Compliance Monitoring System
            </h1>
            <p className="text-xl text-white/90">
              AI-powered safety monitoring for industrial environments
            </p>
          </div>

          <div className="space-y-4 pt-8">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-6 flex-shrink-0" />
              <p className="text-white/90">Real-time violation detection</p>
            </div>
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-6 flex-shrink-0" />
              <p className="text-white/90">Multi-camera monitoring</p>
            </div>
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-6 flex-shrink-0" />
              <p className="text-white/90">Comprehensive compliance analytics</p>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Right Side - Form */}
      <motion.div
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        className="flex items-center justify-center p-8 bg-background"
      >
        <div className="w-full max-w-md space-y-8">
          {/* Mobile Logo */}
          <div className="lg:hidden flex items-center gap-3 justify-center">
            <Shield className="size-10 text-primary" />
            <h1 className="text-2xl font-bold">PPE Monitor</h1>
          </div>

          <div className="space-y-2">
            <h2 className="text-3xl font-bold tracking-tight">Welcome back</h2>
            <p className="text-muted-foreground">
              Sign in to your safety monitoring dashboard
            </p>
          </div>

          <form onSubmit={pendingToken ? handleChangePassword : handleLogin} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="email">{pendingToken ? "Signed in as" : "Email"}</Label>
              <Input
                id="email"
                type="email"
                placeholder="officer@company.com"
                required
                className="h-12"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setShowResendInvite(false);
                }}
                disabled={Boolean(pendingToken)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{pendingToken ? "New Password" : "Password"}</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder={pendingToken ? "Enter new password" : "••••••••"}
                  required
                  className="h-12 pr-10"
                  value={pendingToken ? newPassword : password}
                  onChange={(event) => (pendingToken ? setNewPassword(event.target.value) : setPassword(event.target.value))}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
            </div>

            {!pendingToken ? <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Checkbox id="remember" />
                <label
                  htmlFor="remember"
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Remember me
                </label>
              </div>
              <Button variant="link" className="px-0" type="button" onClick={handleForgotPassword} disabled={requestingReset}>
                Forgot password?
              </Button>
            </div> : null}

            <Button type="submit" className="w-full h-12 text-base" disabled={loading}>
              {loading ? "Saving..." : pendingToken ? "Set New Password" : "Sign in"}
            </Button>

            {showResendInvite ? (
              <Button
                type="button"
                variant="secondary"
                className="w-full h-12"
                onClick={handleResendInvite}
                disabled={resendingInvite || !email}
              >
                {resendingInvite ? "Sending…" : "Resend setup email"}
              </Button>
            ) : null}
          </form>

          {/* Outside <form>: Google's button must not live inside the email/password form (avoids accidental submit / invalid_client quirks). */}
          {!pendingToken ? (
            <div className="space-y-6 w-full">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">Or continue with</span>
                </div>
              </div>
              {googleClientId ? (
                <div ref={googleBtnContainerRef} className="flex justify-center min-h-[44px] w-full" />
              ) : (
                <p className="text-center text-sm text-muted-foreground">Google sign-in is not configured</p>
              )}
            </div>
          ) : null}

          <p className="text-center text-sm text-muted-foreground">
            Protected by enterprise-grade security
          </p>
        </div>
      </motion.div>
    </div>
  );
}
