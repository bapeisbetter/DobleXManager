import React from "react";
import { Loader2 } from "lucide-react";

export interface LoadingStateProps {
  label?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = "Cargando información...",
}) => {
  return (
    <div className="dx-loading-state" role="status" aria-live="polite">
      <Loader2 size={22} className="dx-spin" color="var(--accent-primary)" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
};
