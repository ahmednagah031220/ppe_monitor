import { createBrowserRouter } from "react-router";
import { RootLayout } from "./components/layouts/RootLayout";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ViolationsPage } from "./pages/ViolationsPage";
import { WorkerDetailsPage } from "./pages/WorkerDetailsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { CamerasPage } from "./pages/CamerasPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { ZonesPage } from "./pages/ZonesPage";
import { VerifyEmailPage } from "./pages/VerifyEmailPage";
import { SetupAccountPage } from "./pages/SetupAccountPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";

export const router = createBrowserRouter([
  {
    path: "/login",
    Component: LoginPage,
  },
  {
    path: "/verify-email",
    Component: VerifyEmailPage,
  },
  {
    path: "/setup-account",
    Component: SetupAccountPage,
  },
  {
    path: "/reset-password",
    Component: ResetPasswordPage,
  },
  {
    path: "/",
    Component: RootLayout,
    children: [
      { index: true, Component: DashboardPage },
      { path: "violations", Component: ViolationsPage },
      { path: "cameras", Component: CamerasPage },
      { path: "zones", Component: ZonesPage },
      { path: "analytics", Component: AnalyticsPage },
      { path: "workers/:id", Component: WorkerDetailsPage },
      { path: "settings", Component: SettingsPage },
      { path: "settings/users", Component: SettingsPage },
    ],
  },
]);
  