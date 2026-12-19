import React from "react";
import { MainLayout } from "@/layouts/MainLayout";
import { AccountsPage } from "@/pages/AccountsPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { GamesPage } from "@/pages/GamesPage";
import { LogsPage } from "@/pages/LogsPage";
import { OpenRobloxPage } from "@/pages/OpenRobloxPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { PerformancePage } from "@/pages/PerformancePage";
import { PrivateServersPage } from "@/pages/PrivateServersPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { WorkspacePage } from "@/pages/WorkspacePage";
import { AppStoreProvider } from "@/stores/AppStore";
import { useAppShell } from "@/hooks/useAppStore";

const ActiveSectionView: React.FC = () => {
  const { activeSection } = useAppShell();

  switch (activeSection) {
    case "dashboard":
      return <DashboardPage />;
    case "overview":
      return <OverviewPage />;
    case "open-roblox":
      return <OpenRobloxPage />;
    case "accounts":
      return <AccountsPage />;
    case "games":
      return <GamesPage />;
    case "private-servers":
      return <PrivateServersPage />;
    case "workspace":
      return <WorkspacePage />;
    case "performance":
      return <PerformancePage />;
    case "logs":
      return <LogsPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
};

export const App: React.FC = () => {
  return (
    <AppStoreProvider>
      <MainLayout>
        <ActiveSectionView />
      </MainLayout>
    </AppStoreProvider>
  );
};

export default App;
