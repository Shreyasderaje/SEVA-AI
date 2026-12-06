import { Suspense, lazy } from "react";
import { Outlet, Route, Routes } from "react-router-dom";

import { AppShell } from "@/app/AppShell";
import { LandingPage } from "@/features/home/LandingPage";
import { FullScreenSpinner, RequireAuth, RequireRole } from "@/routes/guards";

const DashboardShell = lazy(() =>
  import("@/components/layout/DashboardShell").then((m) => ({ default: m.DashboardShell })),
);
const AccountPage = lazy(() =>
  import("@/features/auth/AccountPage").then((m) => ({ default: m.AccountPage })),
);
const LoginPage = lazy(() =>
  import("@/features/auth/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import("@/features/auth/RegisterPage").then((m) => ({ default: m.RegisterPage })),
);
const AdminAnalyticsPage = lazy(() =>
  import("@/features/admin/AdminAnalyticsPage").then((m) => ({ default: m.AdminAnalyticsPage })),
);
const AdminOrgDetailPage = lazy(() =>
  import("@/features/admin/AdminOrgDetailPage").then((m) => ({ default: m.AdminOrgDetailPage })),
);
const AdminOrgListPage = lazy(() =>
  import("@/features/admin/AdminOrgListPage").then((m) => ({ default: m.AdminOrgListPage })),
);
const AdminPaymentsPage = lazy(() =>
  import("@/features/admin/AdminPaymentsPage").then((m) => ({ default: m.AdminPaymentsPage })),
);
const CreateDonationPage = lazy(() =>
  import("@/features/donations/CreateDonationPage").then((m) => ({ default: m.CreateDonationPage })),
);
const DonationDetailPage = lazy(() =>
  import("@/features/donations/DonationDetailPage").then((m) => ({ default: m.DonationDetailPage })),
);
const DonationsListPage = lazy(() =>
  import("@/features/donations/DonationsListPage").then((m) => ({ default: m.DonationsListPage })),
);
const DonorDashboardPage = lazy(() =>
  import("@/features/donor/DonorDashboardPage").then((m) => ({ default: m.DonorDashboardPage })),
);
const NotFoundPage = lazy(() =>
  import("@/features/home/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);
const OrganizationsDirectoryPage = lazy(() =>
  import("@/features/home/OrganizationsDirectoryPage").then((m) => ({
    default: m.OrganizationsDirectoryPage,
  })),
);
const NeedFormPage = lazy(() =>
  import("@/features/organizations/NeedFormPage").then((m) => ({ default: m.NeedFormPage })),
);
const OrgApplyPage = lazy(() =>
  import("@/features/organizations/OrgApplyPage").then((m) => ({ default: m.OrgApplyPage })),
);
const OrgDashboardPage = lazy(() =>
  import("@/features/organizations/OrgDashboardPage").then((m) => ({ default: m.OrgDashboardPage })),
);
const OrgOffersPage = lazy(() =>
  import("@/features/organizations/OrgOffersPage").then((m) => ({ default: m.OrgOffersPage })),
);
const OrgPaymentsPage = lazy(() =>
  import("@/features/organizations/OrgPaymentsPage").then((m) => ({ default: m.OrgPaymentsPage })),
);
const NotificationsPage = lazy(() =>
  import("@/features/notifications/NotificationsPage").then((m) => ({ default: m.NotificationsPage })),
);

export function AppRoutes() {
  return (
    <Suspense fallback={<FullScreenSpinner />}>
      <Routes>
      <Route element={<AppShell />}>
        <Route index element={<LandingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="organizations" element={<OrganizationsDirectoryPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<DashboardShell />}>
          <Route path="account" element={<AccountPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route
            element={
              <RequireRole roles={["donor"]}>
                <Outlet />
              </RequireRole>
            }
          >
            <Route path="dashboard" element={<DonorDashboardPage />} />
            <Route path="donations" element={<DonationsListPage />} />
            <Route path="donations/new" element={<CreateDonationPage />} />
            <Route path="donations/:id" element={<DonationDetailPage />} />
          </Route>
          <Route
            element={
              <RequireRole roles={["organization"]}>
                <Outlet />
              </RequireRole>
            }
          >
            <Route path="organization" element={<OrgDashboardPage />} />
            <Route path="organization/apply" element={<OrgApplyPage />} />
            <Route
              path="organization/needs/new"
              element={<NeedFormPage mode="create" />}
            />
            <Route
              path="organization/needs/:id/edit"
              element={<NeedFormPage mode="edit" />}
            />
            <Route path="organization/offers" element={<OrgOffersPage />} />
            <Route path="organization/payments" element={<OrgPaymentsPage />} />
          </Route>
          <Route
            element={
              <RequireRole roles={["admin"]}>
                <Outlet />
              </RequireRole>
            }
          >
            <Route path="admin" element={<AdminAnalyticsPage />} />
            <Route
              path="admin/organizations"
              element={<AdminOrgListPage />}
            />
            <Route
              path="admin/organizations/:id"
              element={<AdminOrgDetailPage />}
            />
            <Route path="admin/payments" element={<AdminPaymentsPage />} />
          </Route>
        </Route>
      </Route>
    </Routes>
    </Suspense>
  );
}
