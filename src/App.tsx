import React from "react";
import { MainLayout } from "@/layouts/MainLayout";
import { AccountsPage } from "@/pages/AccountsPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { GamesPage } from "@/pages/GamesPage";
import { LogsPage } from "@/pages/LogsPage";
import { ModulePlaceholderPage } from "@/pages/ModulePlaceholderPage";
import { OpenRobloxPage } from "@/pages/OpenRobloxPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { PrivateServersPage } from "@/pages/PrivateServersPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { AppStoreProvider } from "@/stores/AppStore";
import { useAppStore } from "@/hooks/useAppStore";

const ActiveSectionView: React.FC = () => {
  const { activeSection } = useAppStore();

  switch (activeSection) {
    case "dashboard":
      return <DashboardPage />;
    case "open-roblox":
      return <OpenRobloxPage />;
    case "accounts":
      return <AccountsPage />;
    case "overview":
      return <OverviewPage />;
    case "games":
      return <GamesPage />;
    case "private-servers":
      return <PrivateServersPage />;
    case "logs":
      return <LogsPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <ModulePlaceholderPage sectionId={activeSection} />;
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
