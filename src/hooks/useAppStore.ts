import { useContext } from "react";
import { AppStoreContext, type AppStoreContextValue } from "@/stores/AppStore";

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore debe utilizarse dentro de AppStoreProvider");
  }
  return ctx;
}
