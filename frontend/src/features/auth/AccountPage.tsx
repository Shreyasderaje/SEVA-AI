import {
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  CreditCard,
  HandHeart,
  LogOut,
  PackagePlus,
  ShieldCheck,
} from "lucide-react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import { div } from "motion/react-m";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAuthMotion } from "@/components/layout/AuthShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-context";
import type { AccountStatus, UserRole } from "@/types/auth";

const m = { div };
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

const ROLE_LABELS: Record<UserRole, string> = {
  donor: "Donor",
  organization: "Organization",
  admin: "Administrator",
};

const STATUS_VARIANTS: Record<
  AccountStatus,
  "success" | "warning" | "destructive"
> = {
  active: "success",
  inactive: "warning",
  suspended: "destructive",
};

export function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { reduced } = useAuthMotion();

  if (!user) return null;

  const handleLogout = () => {
    logout();
    toast.success("Signed out");
    navigate("/", { replace: true });
  };

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <LazyMotion features={domAnimation} strict>
        <m.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
          className="mx-auto flex max-w-3xl flex-col gap-6"
        >
          {/* Branded Account Hub Header */}
          <div className="relative overflow-hidden rounded-3xl border border-[#B9E4D5]/20 bg-gradient-to-br from-[#071E1A] via-[#092C25] to-[#0B4035] p-6 text-[#F5F0E5] shadow-lg sm:p-8">
            <div
              aria-hidden="true"
              className="seva-dot-grid-dark pointer-events-none absolute inset-0 opacity-35"
            />
            <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F1B84B]">
                  {ROLE_LABELS[user.role]} account hub
                </p>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#F5F0E5] sm:text-3xl">
                  Hello, {user.full_name}
                </h1>
                <p className="mt-1.5 text-sm text-[#D2D8D2]">
                  Your account is active and signed in. Jump directly into your
                  SEVA-AI workspace below.
                </p>
              </div>
              <Button
                variant="outline"
                onClick={handleLogout}
                className="min-h-[44px] border-[#B9E4D5]/30 bg-[#102D27]/85 text-[#F5F0E5] hover:border-[#B9E4D5]/60 hover:bg-[#102D27] hover:text-[#F5F0E5]"
              >
                <LogOut aria-hidden="true" /> Log out
              </Button>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-12">
            {/* Account Details */}
            <Card className="border-[#0B4035]/15 bg-white md:col-span-5">
              <CardHeader>
                <CardTitle className="text-base text-[#071E1A]">
                  Account details
                </CardTitle>
                <CardDescription>
                  Details of your SEVA-AI account.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3.5 text-sm">
                <div className="flex items-center justify-between gap-4 border-b border-[#0B4035]/10 pb-2.5">
                  <span className="text-muted-foreground">Email</span>
                  <span className="truncate font-medium text-[#071E1A]">
                    {user.email}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-[#0B4035]/10 pb-2.5">
                  <span className="text-muted-foreground">Role</span>
                  <Badge variant="secondary">{ROLE_LABELS[user.role]}</Badge>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">Status</span>
                  <Badge variant={STATUS_VARIANTS[user.status]}>
                    {user.status}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            {/* Role-Aware Workspace Hub */}
            <Card className="border-[#0B4035]/15 bg-white md:col-span-7">
              <CardHeader>
                <CardTitle className="text-base text-[#071E1A]">
                  Your workspace
                </CardTitle>
                <CardDescription>
                  {user.role === "donor" &&
                    "Create donations, review explainable organization matches, and track pickups."}
                  {user.role === "organization" &&
                    "Manage your verification application, publish needs, and respond to donation offers."}
                  {user.role === "admin" &&
                    "Monitor platform analytics and review organization and payment verifications."}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {user.role === "donor" && (
                  <>
                    <Button
                      asChild
                      className="h-11 justify-between rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
                    >
                      <Link to="/dashboard">
                        <span className="flex items-center gap-2">
                          <HandHeart className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
                          Open Donor Dashboard
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                        <Link to="/donations/new">
                          <PackagePlus className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                          Create donation
                        </Link>
                      </Button>
                      <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                        <Link to="/donations">
                          <ClipboardCheck className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                          My donations
                        </Link>
                      </Button>
                    </div>
                  </>
                )}

                {user.role === "organization" && (
                  <>
                    <Button
                      asChild
                      className="h-11 justify-between rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
                    >
                      <Link to="/organization">
                        <span className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
                          Open Organization Workspace
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                        <Link to="/organization/apply">
                          <ShieldCheck className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                          Verification application
                        </Link>
                      </Button>
                      <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                        <Link to="/organization/offers">
                          <ClipboardCheck className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                          Incoming offers
                        </Link>
                      </Button>
                    </div>
                    <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                      <Link to="/organization/payments">
                        <CreditCard className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                        Payment setup (UPI)
                      </Link>
                    </Button>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Publishing needs and receiving matches require admin
                      verification first.
                    </p>
                  </>
                )}

                {user.role === "admin" && (
                  <>
                    <Button
                      asChild
                      className="h-11 justify-between rounded-xl bg-[#0B4035] text-[#F5F0E5] hover:bg-[#102D27]"
                    >
                      <Link to="/admin">
                        <span className="flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-[#F1B84B]" aria-hidden="true" />
                          Open Analytics Overview
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                        <Link to="/admin/organizations">
                          <ShieldCheck className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                          Organization queue
                        </Link>
                      </Button>
                      <Button asChild variant="outline" className="h-11 justify-start rounded-xl">
                        <Link to="/admin/payments">
                          <CreditCard className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                          Payment verification
                        </Link>
                      </Button>
                    </div>
                  </>
                )}

                <Button
                  asChild
                  variant="ghost"
                  className="mt-1 h-11 justify-start rounded-xl text-[#0B4035]"
                >
                  <Link to="/notifications">
                    <Bell className="h-4 w-4 text-[#16A085]" aria-hidden="true" />
                    View notifications
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </m.div>
      </LazyMotion>
    </MotionConfig>
  );
}
