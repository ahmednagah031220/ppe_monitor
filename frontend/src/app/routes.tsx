import { createBrowserRouter } from "react-router";
import { RootLayout } from "./components/layouts/RootLayout";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ViolationsPage } from "./pages/ViolationsPage";
import { WorkerDetailsPage } from "./pages/WorkerDetailsPage";
import { SettingsPage } from "./pages/SettingsPage";

export const router = createBrowserRouter([
  {
    path: "/login",
    Component: LoginPage,
  },
  {
    path: "/",
    Component: RootLayout,
    children: [
      { index: true, Component: DashboardPage },
      { path: "violations", Component: ViolationsPage },
      { path: "workers/:id", Component: WorkerDetailsPage },
      { path: "settings", Component: SettingsPage },
    ],
  },
]);
  