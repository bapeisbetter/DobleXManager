import React, { useMemo } from "react";

export interface ChartSeriesPoint {
  label: string;
  value: number;
}

export interface MetricsChartProps {
  title: string;
  subtitle?: string;
  unit: string;
  color?: string;
  points: ChartSeriesPoint[];
  height?: number;
  maxDomain?: number;
}

export const MetricsChart: React.FC<MetricsChartProps> = React.memo(
  ({ title, subtitle, unit, color = "#8B35E8", points, height = 136, maxDomain }) => {
    const width = 420;
    const padX = 8;
    const padY = 12;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const { linePath, areaPath, currentValue, peakValue, avgValue, minValue } = useMemo(() => {
      if (points.length === 0) {
        return {
          linePath: "",
          areaPath: "",
          currentValue: 0,
          peakValue: 0,
          avgValue: 0,
          minValue: 0,
        };
      }

      const values = points.map((p) => (Number.isFinite(p.value) ? p.value : 0));
      const peak = Math.max(...values);
      const min = Math.min(...values);
      const avg = values.reduce((a, b) => a + b, 0) / values.length;
      const top = Math.max(maxDomain ?? 0, peak * 1.15, 1);

      const coords = values.map((v, idx) => {
        const x =
          values.length === 1
            ? padX + innerW
            : padX + (idx / (values.length - 1)) * innerW;
        const y = padY + innerH - Math.min(1, Math.max(0, v / top)) * innerH;
        return { x, y };
      });

      const line = coords
        .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(" ");
      const first = coords[0];
      const last = coords[coords.length - 1];
      const area = `${line} L ${last.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${first.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`;

      return {
        linePath: line,
        areaPath: area,
        currentValue: values[values.length - 1],
        peakValue: peak,
        avgValue: avg,
        minValue: min,
      };
    }, [points, innerW, innerH, maxDomain]);

    const gradId = useMemo(
      () => `dx-grad-${title.replace(/[^a-zA-Z0-9]/g, "").toLowerCase()}-${color.replace("#", "")}`,
      [title, color],
    );

    return (
      <div className="dx-chart-card">
        <div className="dx-chart-card__head">
          <div>
            <div className="dx-chart-card__title">{title}</div>
            {subtitle && <div className="dx-chart-card__sub">{subtitle}</div>}
          </div>
          <div className="dx-chart-card__value" style={{ color }}>
            {currentValue.toFixed(unit === "" ? 0 : 1)}
            {unit}
          </div>
        </div>

        <svg
          className="dx-chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${title}: actual ${currentValue.toFixed(1)}${unit}, pico ${peakValue.toFixed(1)}${unit}`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.34" />
              <stop offset="100%" stopColor={color} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={padY + innerH * 0.25}
            x2={width - padX}
            y2={padY + innerH * 0.25}
            stroke="rgba(255,255,255,0.05)"
            strokeDasharray="3 3"
          />
          <line
            x1={padX}
            y1={padY + innerH * 0.65}
            x2={width - padX}
            y2={padY + innerH * 0.65}
            stroke="rgba(255,255,255,0.05)"
            strokeDasharray="3 3"
          />
          {points.length > 0 ? (
            <>
              <path d={areaPath} fill={`url(#${gradId})`} />
              <path
                d={linePath}
                fill="none"
                stroke={color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : (
            <text
              x={width / 2}
              y={height / 2}
              textAnchor="middle"
              fill="#7A768C"
              fontSize="12"
            >
              Sin muestras registradas aún
            </text>
          )}
        </svg>

        <div className="dx-chart-card__stats">
          <span>
            Mín: <strong>{minValue.toFixed(unit === "" ? 0 : 1)}{unit}</strong>
          </span>
          <span>
            Prom: <strong>{avgValue.toFixed(unit === "" ? 0 : 1)}{unit}</strong>
          </span>
          <span>
            Pico: <strong>{peakValue.toFixed(unit === "" ? 0 : 1)}{unit}</strong>
          </span>
          <span>{points.length} muestras</span>
        </div>
      </div>
    );
  },
);

MetricsChart.displayName = "MetricsChart";
