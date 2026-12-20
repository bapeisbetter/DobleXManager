import React from "react";
import { MainLayout } from "@/layouts/MainLayout";
import { NewInstanceQuickTagBanner } from "@/components/NewInstanceQuickTagBanner";
import { AccountsPage } from "@/pages/AccountsPage";
import { ActivityPage } from "@/pages/ActivityPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { DiagnosticsPage } from "@/pages/DiagnosticsPage";
import { GamesPage } from "@/pages/GamesPage";
import { GroupsPage } from "@/pages/GroupsPage";
import { LogsPage } from "@/pages/LogsPage";
import { NotificationsPage } from "@/pages/NotificationsPage";
import { OpenRobloxPage } from "@/pages/OpenRobloxPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { PerformancePage } from "@/pages/PerformancePage";
import { PresetsPage } from "@/pages/PresetsPage";
import { PrivateServersPage } from "@/pages/PrivateServersPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { UpdatesPage } from "@/pages/UpdatesPage";
import { WorkspacePage } from "@/pages/WorkspacePage";
import { AppStoreProvider } from "@/stores/AppStore";
import { useAppShell } from "@/hooks/useAppStore";

const ActiveSectionView: React.FC = () => {
  const { activeSection } = useAppShell();

  switch (activeSection) {
    case "dashboard":
      return <DashboardPage />;
    case "accounts":
      return <AccountsPage />;
    case "overview":
      return <OverviewPage />;
    case "open-roblox":
      return <OpenRobloxPage />;
    case "groups":
      return <GroupsPage />;
    case "games":
      return <GamesPage />;
    case "private-servers":
      return <PrivateServersPage />;
    case "workspace":
      return <WorkspacePage />;
    case "presets":
      return <PresetsPage />;
    case "performance":
      return <PerformancePage />;
    case "diagnostics":
      return <DiagnosticsPage />;
    case "activity":
      return <ActivityPage />;
    case "notifications":
      return <NotificationsPage />;
    case "logs":
      return <LogsPage />;
    case "updates":
      return <UpdatesPage />;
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
        <NewInstanceQuickTagBanner />
      </MainLayout>
    </AppStoreProvider>
  );
};

export default App;
