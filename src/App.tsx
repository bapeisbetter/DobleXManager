import React from "react";
import { MainLayout } from "@/layouts/MainLayout";
import { DashboardPage } from "@/pages/DashboardPage";
import { LogsPage } from "@/pages/LogsPage";
import { ModulePlaceholderPage } from "@/pages/ModulePlaceholderPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { AppStoreProvider } from "@/stores/AppStore";
import { useAppStore } from "@/hooks/useAppStore";

const ActiveSectionView: React.FC = () => {
  const { activeSection } = useAppStore();

  switch (activeSection) {
    case "dashboard":
      return <DashboardPage />;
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
