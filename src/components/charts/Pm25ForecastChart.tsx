import React, { useState } from 'react';
import type { HourlyForecastPoint } from '../../../shared/schemas/domain';
import type { LowerPollutionWindow } from '../../domain/exposure/exposureProxy';

interface Pm25ForecastChartProps {
  hourly: readonly HourlyForecastPoint[];
  lowerWindows: readonly LowerPollutionWindow[];
  locationName: string;
}

function barColor(pm25: number): string {
  if (pm25 >= 250) return '#991B1B'; // Accessible deep red (severe)
  if (pm25 >= 150) return '#B91C1C'; // Very unhealthy
  if (pm25 >= 100) return '#B45309'; // Accessible amber
  if (pm25 >= 55) return '#0F766E';  // Petrol green
  return '#15803D';                  // Deep forest green
}

export const Pm25ForecastChart: React.FC<Pm25ForecastChartProps> = ({
  hourly,
  lowerWindows,
  locationName,
}) => {
  const today = hourly.filter((point) => point.dayOffset === 0);
  const dayHours = today.length ? Array.from({ length: 24 }, (_, hourOfDay) => {
    const points = today.filter((point) => point.hourOfDay === hourOfDay);
    return points.length === 1 ? points[0] : {
      dayOffset: 0, hourOfDay, timestamp: `unavailable-${hourOfDay}`, pm25: null, pm10: null, usAqi: null,
    };
  }) : [];
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  if (dayHours.length === 0) {
    return (
      <div className="border border-slate-200 rounded-lg bg-slate-50 p-6 text-sm text-[#52625F]">
        Hourly PM2.5 forecast data is currently unavailable. Switch to the Synthetic Demo Fixture or
        refresh AirPulse once connectivity is restored.
      </div>
    );
  }

  const validValues = dayHours
    .map((p) => p.pm25)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const peakVal = validValues.length > 0 ? Math.max(...validValues) : 0;
  const lowVal = validValues.length > 0 ? Math.min(...validValues) : 0;
  const maxVal = Math.max(100, ...validValues, 50);
  const yCeiling = Math.ceil(maxVal / 50) * 50;

  const lowerHourSet = new Set<number>();
  for (const w of lowerWindows.slice(0, 1)) {
    lowerHourSet.add(w.startHour);
    lowerHourSet.add((w.startHour + 1) % 24);
  }

  const selectedPoint = selectedIndex !== null ? dayHours[selectedIndex] : null;
  const chartWidth = 720;
  const chartHeight = 220;
  const padLeft = 44;
  const padRight = 12;
  const padTop = 18;
  const padBottom = 30;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const stepX = plotW / dayHours.length;
  const barW = Math.max(12, stepX - 6);

  const ticks = [0, Math.round(yCeiling * 0.5), yCeiling];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-[#103B36]">
            24-Hour Modelled Outdoor PM2.5 Profile
          </h3>
          <p className="text-xs text-[#52625F]">
            {locationName} · Units: µg/m³ · Dashed column indicates missing forecast hour (never
            substituted with zero)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowTable((prev) => !prev)}
          aria-expanded={showTable}
          className="self-start px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-[#172B28] bg-white hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          {showTable ? 'Hide Data Table' : 'Show Accessible Table'}
        </button>
      </div>

      <label className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        Inspect forecast hour
        <select className="rounded border border-slate-300 bg-white px-2 py-1" value={selectedIndex ?? ''}
          onChange={(event) => setSelectedIndex(event.target.value === '' ? null : Number(event.target.value))}>
          <option value="">Select an hour</option>
          {dayHours.map((point) => <option key={point.timestamp} value={point.hourOfDay}>
            {String(point.hourOfDay).padStart(2, '0')}:00 {point.pm25 === null ? '· unavailable' : ''}
          </option>)}
        </select>
      </label>
      <div
        aria-live="polite"
        className="mb-3 min-h-[24px] text-xs text-[#52625F] flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums"
      >
        {selectedPoint ? (
          <>
            <span className="font-semibold text-[#103B36]">
              Hour {String(selectedPoint.hourOfDay).padStart(2, '0')}:00
            </span>
            <span>
              PM2.5: {selectedPoint.pm25 !== null ? `${selectedPoint.pm25} µg/m³` : 'Missing'}
            </span>
            <span>
              PM10: {selectedPoint.pm10 !== null ? `${selectedPoint.pm10} µg/m³` : 'Missing'}
            </span>
            <span>
              US AQI: {selectedPoint.usAqi !== null ? `${selectedPoint.usAqi}` : 'Missing'}
            </span>
          </>
        ) : (
          <span>
            Choose an hour to inspect modelled PM2.5, PM10 and US AQI.
            {lowerWindows[0]
              ? ` Lowest modelled 2-hour window: ${lowerWindows[0].label} (mean ${lowerWindows[0].meanPm25} µg/m³ — relatively lower, not guaranteed safe).`
              : ''}
          </span>
        )}
      </div>

      <div tabIndex={0} role="region" aria-label="PM2.5 chart" className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full min-w-[540px] h-auto"
          role="img"
          aria-label={`24-hour modelled outdoor PM2.5 chart for ${locationName}. Peak ${peakVal} micrograms per cubic meter; lowest ${lowVal} micrograms per cubic meter.`}
        >
          <title>24-Hour Modelled Outdoor PM2.5 Chart for {locationName}</title>
          <desc>
            Hourly bar chart showing modelled PM2.5 concentration in micrograms per cubic meter.
            Missing values are rendered as outlined gaps rather than zero.
          </desc>

          {/* Horizontal gridlines */}
          {ticks.map((tick) => {
            const y = padTop + plotH - (tick / yCeiling) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#52625F] text-[10px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Hourly bars */}
          {dayHours.map((point, idx) => {
            const x = padLeft + idx * stepX + (stepX - barW) / 2;
            const isLower = lowerHourSet.has(point.hourOfDay);
            const isSelected = selectedIndex === idx;

            if (point.pm25 === null) {
              return (
                <g
                  key={point.timestamp}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => setSelectedIndex(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={padTop + plotH - 28}
                    width={barW}
                    height={28}
                    rx={2}
                    fill="#F8FAFC"
                    stroke="#64748B"
                    strokeDasharray="3 2"
                    strokeWidth={1.25}
                  />
                  <text
                    x={x + barW / 2}
                    y={padTop + plotH - 11}
                    textAnchor="middle"
                    className="fill-[#475569] text-[9px] font-mono"
                  >
                    ?
                  </text>
                </g>
              );
            }

            const barH = Math.max(3, (point.pm25 / yCeiling) * plotH);
            const y = padTop + plotH - barH;

            return (
              <g
                key={point.timestamp}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => setSelectedIndex(idx)}
                className="cursor-pointer"
              >
                {isLower && (
                  <rect
                    x={x - 2}
                    y={padTop}
                    width={barW + 4}
                    height={plotH}
                    fill="#0F766E"
                    fillOpacity={0.09}
                    rx={2}
                  />
                )}
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={2}
                  fill={barColor(point.pm25)}
                  opacity={isSelected ? 1 : 0.88}
                  stroke={isSelected ? '#103B36' : 'none'}
                  strokeWidth={isSelected ? 2 : 0}
                />
              </g>
            );
          })}

          {/* X-axis labels every 3 hours */}
          {dayHours.map((point, idx) => {
            if (idx % 3 !== 0) return null;
            const x = padLeft + idx * stepX + stepX / 2;
            return (
              <text
                key={`lbl-${point.timestamp}`}
                x={x}
                y={chartHeight - 8}
                textAnchor="middle"
                className="fill-[#52625F] text-[10px] font-mono"
              >
                {String(point.hourOfDay).padStart(2, '0')}h
              </text>
            );
          })}
        </svg>
      </div>

      {/* Legend (non-color-only textual descriptors) */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52625F]">
        <span>Scale (µg/m³):</span>
        <span>&lt;55 Moderate-Low</span>
        <span aria-hidden="true">·</span>
        <span>55–99 Elevated</span>
        <span aria-hidden="true">·</span>
        <span>100–149 High</span>
        <span aria-hidden="true">·</span>
        <span>150–249 Very High</span>
        <span aria-hidden="true">·</span>
        <span>≥250 Severe</span>
        <span aria-hidden="true">·</span>
        <span>[?] Missing Hour</span>
      </div>

      {showTable && (
        <div tabIndex={0} role="region" aria-label="Hourly air-quality data" className="mt-4 overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <caption className="sr-only">Hourly modelled air quality values for {locationName}</caption>
            <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2 px-3 font-medium">Hour</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">PM2.5 (µg/m³)</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">PM10 (µg/m³)</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">US AQI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dayHours.map((p) => (
                <tr key={p.timestamp} className="hover:bg-slate-50">
                  <td className="py-1.5 px-3 font-mono">{String(p.hourOfDay).padStart(2, '0')}:00</td>
                  <td className="py-1.5 px-3 text-right font-mono">
                    {p.pm25 !== null ? p.pm25 : 'Missing'}
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono">
                    {p.pm10 !== null ? p.pm10 : 'Missing'}
                  </td>
                  <td className="py-1.5 px-3 text-right font-mono">
                    {p.usAqi !== null ? p.usAqi : 'Missing'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
