import React from "react";
import {
  Activity,
  Clock,
  Gamepad2,
  Play,
  Server,
  Users,
  Zap,
} from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState } from "@/components";
import { useAppStore } from "@/hooks/useAppStore";
import type { NavSectionId } from "@/types/navigation";

interface ModuleSpec {
  icon: React.ReactNode;
  title: string;
  phase: string;
  description: string;
  metricLabel?: string;
}

const MODULE_SPECS: Record<Exclude<NavSectionId, "dashboard" | "logs" | "settings">, ModuleSpec> = {
  "open-roblox": {
    icon: <Play size={22} />,
    title: "Lanzador de Roblox pendiente de Fase 2",
    phase: "Planificado para Fase 2",
    description:
      "Este módulo permitirá lanzar instancias controladas de Roblox asociadas a cuentas seleccionadas y verificar el estado del cliente local.",
  },
  accounts: {
    icon: <Users size={22} />,
    title: "Sin cuentas registradas",
    phase: "Planificado para Fase 2",
    description:
      "La tabla SQLite de cuentas y grupos ya está preparada en Fase 1 sin almacenamiento en texto plano. En Fase 2 se integrará la gestión completa junto con almacenamiento protegido de Windows.",
    metricLabel: "accounts",
  },
  overview: {
    icon: <Activity size={22} />,
    title: "Supervisión detallada en preparación",
    phase: "Planificado para Fase 2",
    description:
      "El monitor base en Rust ya detecta procesos activos de RobloxPlayerBeta.exe. En Fase 2 este módulo mostrará métricas por instancia y controles de ciclo de vida.",
    metricLabel: "instances",
  },
  games: {
    icon: <Gamepad2 size={22} />,
    title: "Sin juegos guardados",
    phase: "Planificado para Fase 3",
    description:
      "El esquema SQLite para experiencias y Place IDs ya existe en la base local. En Fase 3 podrás registrar, etiquetar y lanzar juegos favoritos desde aquí.",
    metricLabel: "games",
  },
  "private-servers": {
    icon: <Server size={22} />,
    title: "Sin servidores privados registrados",
    phase: "Planificado para Fase 3",
    description:
      "Permitirá organizar enlaces de servidores privados vinculados a cada juego en SQLite sin exponer códigos en logs.",
    metricLabel: "privateServers",
  },
  macros: {
    icon: <Zap size={22} />,
    title: "Módulo de Macros fuera del alcance de Fase 1",
    phase: "Planificado para Fase 4",
    description:
      "Este espacio queda estructurado en la navegación para futuras rutinas configurables sin simular controles inactivos.",
  },
  "anti-afk": {
    icon: <Clock size={22} />,
    title: "Módulo Anti-AFK fuera del alcance de Fase 1",
    phase: "Planificado para Fase 4",
    description:
      "Se incorporará en fases posteriores sobre el motor de instancias supervisadas, respetando las políticas de estabilidad y seguridad del proyecto.",
  },
};

export interface ModulePlaceholderPageProps {
  sectionId: Exclude<NavSectionId, "dashboard" | "logs" | "settings">;
}

export const ModulePlaceholderPage: React.FC<ModulePlaceholderPageProps> = ({ sectionId }) => {
  const { dashboardSummary, setActiveSection } = useAppStore();
  const spec = MODULE_SPECS[sectionId];

  let realMetricText: string | null = null;
  if (spec.metricLabel === "accounts") {
    realMetricText = `${dashboardSummary?.counts.accounts ?? 0} cuenta(s) en SQLite`;
  } else if (spec.metricLabel === "games") {
    realMetricText = `${dashboardSummary?.counts.games ?? 0} juego(s) en SQLite`;
  } else if (spec.metricLabel === "privateServers") {
    realMetricText = `${dashboardSummary?.counts.privateServers ?? 0} servidor(es) en SQLite`;
  } else if (spec.metricLabel === "instances") {
    realMetricText = `${dashboardSummary?.processSnapshot.totalInstances ?? 0} instancia(s) detectada(s)`;
  }

  return (
    <Card>
      <CardHeader
        title="Estado del módulo"
        subtitle="Sección reservada dentro de la arquitectura modular de Doble X Manager"
        action={
          <div style={{ display: "flex", gap: 8 }}>
            {realMetricText && <Badge variant="neutral">{realMetricText}</Badge>}
            <Badge variant="accent">{spec.phase}</Badge>
          </div>
        }
      />
      <CardBody>
        <EmptyState
          icon={spec.icon}
          title={spec.title}
          description={spec.description}
          badgeText="Fase 1 — Base arquitectónica lista"
          actions={
            <>
              <Button variant="primary" size="sm" onClick={() => setActiveSection("dashboard")}>
                Volver al Dashboard
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setActiveSection("logs")}>
                Ver registros
              </Button>
            </>
          }
        />
      </CardBody>
    </Card>
  );
};
