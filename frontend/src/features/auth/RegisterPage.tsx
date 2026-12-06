import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  HandHeart,
  Info,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { div, span } from "motion/react-m";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { AuthShell, useAuthMotion } from "@/components/layout/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api";
import { registerSchema, type RegisterValues } from "@/lib/validation";

const m = { div, span };
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;
const SPRING_ROLE = { type: "spring", stiffness: 360, damping: 24 } as const;

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const { canInteractive } = useAuthMotion();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: "",
      email: "",
      role: "donor",
      password: "",
      confirmPassword: "",
    },
  });

  const selectedRole = watch("role");

  const onSubmit = async (values: RegisterValues) => {
    try {
      const user = await registerUser({
        email: values.email,
        password: values.password,
        full_name: values.full_name,
        role: values.role,
      });
      toast.success(`Welcome to SEVA-AI, ${user.full_name}`);
      navigate("/account", { replace: true });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Registration failed. Please try again.";
      setError("root", { message });
    }
  };

  return (
    <AuthShell contentWidthClass="max-w-lg">
      <m.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: EASE_OUT_EXPO }}
        className="rounded-3xl border border-[#0B4035]/15 bg-white/95 p-6 shadow-xl shadow-[#071E1A]/5 sm:p-8"
      >
        <div className="border-b border-[#0B4035]/10 pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#16A085]">
            Join SEVA-AI
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#071E1A] sm:text-3xl">
            Create an account
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#0B4035]/80">
            Join as a donor to give items, or as an organization to publish your
            needs. Organization verification happens after registration.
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

          {/* Group 1: Role selector */}
          <fieldset className="flex flex-col gap-2.5">
            <legend className="text-sm font-semibold text-[#071E1A]">
              I am registering as
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`relative flex min-h-[44px] cursor-pointer flex-col gap-2 rounded-2xl border p-4 transition-all duration-200 ${
                  selectedRole === "donor"
                    ? "border-[#0B4035] bg-[#16A085]/10 shadow-sm ring-1 ring-[#0B4035]/20"
                    : "border-[#0B4035]/15 bg-[#F5F0E5]/45 hover:border-[#16A085]/45 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#071E1A]">
                    <input
                      type="radio"
                      value="donor"
                      aria-label="Donor"
                      className="h-4 w-4 accent-[#0B4035]"
                      {...register("role")}
                    />
                    <HandHeart
                      className="h-4 w-4 text-[#16A085]"
                      aria-hidden="true"
                    />
                    Donor
                  </span>
                  {selectedRole === "donor" && (
                    <m.span
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={SPRING_ROLE}
                      className="text-[#0B4035]"
                      aria-hidden="true"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </m.span>
                  )}
                </div>
                <span className="text-xs leading-relaxed text-[#0B4035]/80">
                  Give items to organizations in need.
                </span>
              </label>

              <label
                className={`relative flex min-h-[44px] cursor-pointer flex-col gap-2 rounded-2xl border p-4 transition-all duration-200 ${
                  selectedRole === "organization"
                    ? "border-[#0B4035] bg-[#16A085]/10 shadow-sm ring-1 ring-[#0B4035]/20"
                    : "border-[#0B4035]/15 bg-[#F5F0E5]/45 hover:border-[#16A085]/45 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#071E1A]">
                    <input
                      type="radio"
                      value="organization"
                      aria-label="Organization"
                      className="h-4 w-4 accent-[#0B4035]"
                      {...register("role")}
                    />
                    <Building2
                      className="h-4 w-4 text-[#0B4035]"
                      aria-hidden="true"
                    />
                    Organization
                  </span>
                  {selectedRole === "organization" && (
                    <m.span
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={SPRING_ROLE}
                      className="text-[#0B4035]"
                      aria-hidden="true"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </m.span>
                  )}
                </div>
                <span className="text-xs leading-relaxed text-[#0B4035]/80">
                  Ashram, NGO, or charitable trust.
                </span>
              </label>
            </div>

            {selectedRole === "organization" && (
              <m.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                className="flex items-start gap-2.5 rounded-xl border border-[#F1B84B]/45 bg-[#F1B84B]/15 px-3.5 py-2.5 text-xs leading-relaxed text-[#071E1A]"
              >
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#0B4035]"
                  aria-hidden="true"
                />
                <span>
                  After creating your account, you will submit your organization
                  details and verification document for administrator review
                  before publishing needs or receiving offers.
                </span>
              </m.div>
            )}
          </fieldset>

          {/* Group 2: Identity */}
          <div className="flex flex-col gap-4 rounded-2xl border border-[#0B4035]/10 bg-[#F5F0E5]/35 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0B4035]/70">
              Account identity
            </p>

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="full_name"
                className="text-sm font-medium text-[#071E1A]"
              >
                Full name
              </Label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/55"
                  aria-hidden="true"
                />
                <Input
                  id="full_name"
                  autoComplete="name"
                  placeholder="Your full name"
                  aria-invalid={Boolean(errors.full_name)}
                  className="h-11 rounded-xl border-[#0B4035]/20 bg-white pl-10 text-[#071E1A] transition-all duration-200 placeholder:text-[#0B4035]/40 focus-visible:border-[#16A085] focus-visible:ring-[#16A085]"
                  {...register("full_name")}
                />
              </div>
              {errors.full_name && (
                <p className="text-sm text-destructive">
                  {errors.full_name.message}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="email"
                className="text-sm font-medium text-[#071E1A]"
              >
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
                  className="h-11 rounded-xl border-[#0B4035]/20 bg-white pl-10 text-[#071E1A] transition-all duration-200 placeholder:text-[#0B4035]/40 focus-visible:border-[#16A085] focus-visible:ring-[#16A085]"
                  {...register("email")}
                />
              </div>
              {errors.email && (
                <p className="text-sm text-destructive">{errors.email.message}</p>
              )}
            </div>
          </div>

          {/* Group 3: Security */}
          <div className="flex flex-col gap-4 rounded-2xl border border-[#0B4035]/10 bg-[#F5F0E5]/35 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0B4035]/70">
              Password security
            </p>

            <div className="flex flex-col gap-1.5">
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
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  aria-invalid={Boolean(errors.password)}
                  className="h-11 rounded-xl border-[#0B4035]/20 bg-white pl-10 pr-12 text-[#071E1A] transition-all duration-200 placeholder:text-[#0B4035]/40 focus-visible:border-[#16A085] focus-visible:ring-[#16A085]"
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

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="confirmPassword"
                className="text-sm font-medium text-[#071E1A]"
              >
                Confirm password
              </Label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0B4035]/55"
                  aria-hidden="true"
                />
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  aria-invalid={Boolean(errors.confirmPassword)}
                  className="h-11 rounded-xl border-[#0B4035]/20 bg-white pl-10 pr-12 text-[#071E1A] transition-all duration-200 placeholder:text-[#0B4035]/40 focus-visible:border-[#16A085] focus-visible:ring-[#16A085]"
                  {...register("confirmPassword")}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  aria-pressed={showConfirmPassword}
                  className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#0B4035]/70 transition-colors hover:text-[#071E1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A085]"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="text-sm text-destructive">
                  {errors.confirmPassword.message}
                </p>
              )}
            </div>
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
                {isSubmitting ? "Creating account…" : "Create account"}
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
            Already have an account?{" "}
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center font-semibold text-[#0B4035] underline decoration-[#16A085]/50 underline-offset-4 transition-colors hover:text-[#16A085]"
            >
              Sign in
            </Link>
          </p>
        </form>
      </m.div>
    </AuthShell>
  );
}
