import React from "react";
import { Badge } from "./Badge";

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  badgeText?: string;
  actions?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  badgeText,
  actions,
}) => {
  return (
    <div className="dx-empty-state">
      <div className="dx-empty-state__icon" aria-hidden="true">
        {icon}
      </div>
      {badgeText && <Badge variant="accent">{badgeText}</Badge>}
      <h3 className="dx-empty-state__title">{title}</h3>
      <p className="dx-empty-state__description">{description}</p>
      {actions && <div className="dx-empty-state__actions">{actions}</div>}
    </div>
  );
};
