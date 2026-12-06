import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { div } from "motion/react-m";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { AuthShell, useAuthMotion } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { loginSchema, type LoginValues } from "@/lib/validation";

const m = { div };
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { canInteractive } = useAuthMotion();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginValues) => {
    try {
      const user = await login(values.email, values.password);
      toast.success(`Welcome back, ${user.full_name}`);
      const from =
        location.state && typeof location.state.from === "string"
          ? location.state.from
          : "/account";
      navigate(from, { replace: true });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Sign in failed. Please try again.";
      setError("root", { message });
    }
  };

  return (
    <AuthShell>
      <m.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: EASE_OUT_EXPO }}
        className="rounded-3xl border border-[#0B4035]/15 bg-white/95 p-6 shadow-xl shadow-[#071E1A]/5 sm:p-8"
      >
        <div className="border-b border-[#0B4035]/10 pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#16A085]">
            Welcome back
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#071E1A] sm:text-3xl">
            Sign in
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#0B4035]/80">
            Welcome back. Sign in to manage your donations or your organization.
          </p>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="mt-6 flex flex-col gap-5"
        >
          {errors.root && (
            <m.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive"
            >
              {errors.root.message}
            </m.div>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="email" className="text-sm font-medium text-[#071E1A]">
              Email
            </Label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/55"
                aria-hidden="true"
              />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                aria-invalid={Boolean(errors.email)}
                className="h-11 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/40 pl-10 text-[#071E1A] transition-all duration-200 placeholder:text-[#0B4035]/40 focus-visible:border-[#16A085] focus-visible:bg-white focus-visible:ring-[#16A085]"
                {...register("email")}
              />
            </div>
            {errors.email && (
              <p className="text-sm text-destructive">{errors.email.message}</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label
              htmlFor="password"
              className="text-sm font-medium text-[#071E1A]"
            >
              Password
            </Label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/55"
                aria-hidden="true"
              />
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                aria-invalid={Boolean(errors.password)}
                className="h-11 rounded-xl border-[#0B4035]/20 bg-[#F5F0E5]/40 pl-10 pr-12 text-[#071E1A] transition-all duration-200 placeholder:text-[#0B4035]/40 focus-visible:border-[#16A085] focus-visible:bg-white focus-visible:ring-[#16A085]"
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#0B4035]/70 transition-colors hover:text-[#071E1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password && (
              <p className="text-sm text-destructive">
                {errors.password.message}
              </p>
            )}
          </div>

          <m.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="pt-1"
          >
            <Button
              type="submit"
              disabled={isSubmitting}
              className={`group relative h-11 w-full overflow-hidden rounded-xl bg-[#0B4035] font-semibold text-[#F5F0E5] shadow-md shadow-[#071E1A]/15 transition-all duration-200 hover:bg-[#102D27] active:scale-[0.99] focus-visible:ring-[#16A085] ${
                canInteractive ? "hover:-translate-y-0.5" : ""
              }`}
            >
              <span
                aria-hidden="true"
                className="seva-cta-shine pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
              />
              <span className="relative flex items-center justify-center gap-2">
                {isSubmitting ? "Signing in…" : "Sign in"}
                {!isSubmitting && (
                  <ArrowRight
                    className="h-4 w-4 text-[#F1B84B] transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                )}
              </span>
            </Button>
          </m.div>

          <p className="border-t border-[#0B4035]/10 pt-4 text-center text-sm text-[#0B4035]/80">
            New to SEVA-AI?{" "}
            <Link
              to="/register"
              className="inline-flex min-h-[44px] items-center font-semibold text-[#0B4035] underline decoration-[#16A085]/50 underline-offset-4 transition-colors hover:text-[#16A085]"
            >
              Create an account
            </Link>
          </p>
        </form>
      </m.div>
    </AuthShell>
  );
}
