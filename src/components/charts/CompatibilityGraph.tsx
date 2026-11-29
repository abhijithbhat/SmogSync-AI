import React from 'react';
import type { ConsolidationProposal, HouseholdProfile } from '../../../shared/schemas/domain';

interface CompatibilityGraphProps {
  households: readonly HouseholdProfile[];
  proposals: readonly ConsolidationProposal[];
}

/**
 * Structured bipartite compatibility visualization connecting anonymous households (left)
 * to shared community destinations (right), distinguishing FairAir-approved consolidations
 * from rejected groups, accompanied by an accessible textual summary table.
 */
export const CompatibilityGraph: React.FC<CompatibilityGraphProps> = ({
  households,
  proposals,
}) => {
  if (proposals.length === 0) {
    return (
      <div className="border border-slate-200 rounded-lg bg-slate-50 p-5 text-sm text-[#52625F]">
        No shared destination groups with 2 or more households were detected in the current workspace.
      </div>
    );
  }

  const width = 700;
  const rowGap = 54;
  const hhCount = Math.min(households.length, 8);
  const visibleHouseholds = households.slice(0, hhCount);
  const propCount = proposals.length;
  const height = Math.max(220, Math.max(hhCount, propCount) * rowGap + 48);

  const hhY = (idx: number) => 36 + idx * ((height - 72) / Math.max(1, hhCount - 1 || 1));
  const destY = (idx: number) => 36 + idx * ((height - 72) / Math.max(1, propCount - 1 || 1));

  const hhPos = new Map<string, { x: number; y: number }>();
  visibleHouseholds.forEach((h, i) => {
    hhPos.set(h.id, { x: 180, y: hhCount === 1 ? height / 2 : hhY(i) });
  });

  return (
    <div>
      <div className="mb-3">
        <h3 className="text-base font-semibold text-[#103B36]">
          Errand Compatibility &amp; FairAir Validation Graph
        </h3>
        <p className="text-xs text-[#52625F]">
          Solid petrol line: FairAir-approved consolidation · Dashed amber/slate line: Rejected by
          hard fairness, distance, or data guard
        </p>
      </div>

      <div tabIndex={0} role="region" aria-label="Compatibility diagram" className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[540px] h-auto"
          role="img"
          aria-label={`Compatibility graph showing ${visibleHouseholds.length} anonymous households mapped across ${proposals.length} shared errand destinations.`}
        >
          <title>Community Errand Compatibility Graph</title>
          <desc>
            Left column displays anonymous households; right column displays shared destinations.
            Connecting edges indicate whether FairAir approved or rejected the consolidation.
          </desc>

          {/* Edges */}
          {proposals.map((prop, pIdx) => {
            const targetY = propCount === 1 ? height / 2 : destY(pIdx);
            const targetX = 470;
            const approved = prop.status === 'accepted_eligible';

            return prop.includedErrands.map((err) => {
              const source = hhPos.get(err.householdId);
              if (!source) return null;
              const isCarrier = err.householdId === prop.carrierHouseholdId;
              const midX = (source.x + targetX) / 2;
              return (
                <path
                  key={`${prop.id}-${err.activityId}`}
                  d={`M ${source.x} ${source.y} C ${midX} ${source.y}, ${midX} ${targetY}, ${targetX} ${targetY}`}
                  fill="none"
                  stroke={approved ? '#0F766E' : '#B45309'}
                  strokeWidth={isCarrier ? 2.5 : 1.75}
                  strokeDasharray={approved ? undefined : '5 4'}
                  opacity={approved ? 0.9 : 0.72}
                />
              );
            });
          })}

          {/* Household nodes */}
          {visibleHouseholds.map((hh) => {
            const pos = hhPos.get(hh.id)!;
            return (
              <g key={hh.id}>
                <rect
                  x={12}
                  y={pos.y - 16}
                  width={168}
                  height={32}
                  rx={6}
                  fill="#FFFFFF"
                  stroke="#CBD5E1"
                />
                <text
                  x={22}
                  y={pos.y + 4}
                  className="fill-[#172B28] text-[11px] font-medium"
                >
                  {hh.id} {hh.communityPrefs.voluntaryParticipation ? '(Opt-in)' : '(Opt-out)'}
                </text>
              </g>
            );
          })}

          {/* Destination nodes */}
          {proposals.map((prop, idx) => {
            const y = propCount === 1 ? height / 2 : destY(idx);
            const approved = prop.status === 'accepted_eligible';
            return (
              <g key={prop.id}>
                <rect
                  x={470}
                  y={y - 19}
                  width={218}
                  height={38}
                  rx={6}
                  fill={approved ? '#F0FDFA' : '#FFFBEB'}
                  stroke={approved ? '#0F766E' : '#D97706'}
                />
                <text x={480} y={y - 2} className="fill-[#103B36] text-[11px] font-semibold">
                  {prop.destinationLabel.slice(0, 26)}
                </text>
                <text x={480} y={y + 12} className="fill-[#52625F] text-[10px] font-mono">
                  {approved
                    ? `Eligible · -${prop.kmSaved ?? 0} km`
                    : `Rejected · ${prop.fairness.violations[0]?.code ?? 'FAIRAIR'}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Accessible textual equivalent */}
      <details className="mt-3">
        <summary className="text-xs font-medium text-[#0F766E] cursor-pointer hover:underline">
          View text-only compatibility matrix ({proposals.length} shared destination groups)
        </summary>
        <div tabIndex={0} role="region" aria-label="Compatibility matrix" className="mt-2 overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2 px-3 font-medium">Destination</th>
                <th scope="col" className="py-2 px-3 font-medium">Participating Households</th>
                <th scope="col" className="py-2 px-3 font-medium">Carrier</th>
                <th scope="col" className="py-2 px-3 font-medium">FairAir Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {proposals.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 px-3 font-medium text-[#172B28]">{p.destinationLabel}</td>
                  <td className="py-2 px-3 text-[#52625F]">
                    {p.includedErrands.map((e) => e.householdId).join(', ')}
                  </td>
                  <td className="py-2 px-3 text-[#52625F]">{p.carrierHouseholdId}</td>
                  <td className="py-2 px-3 font-mono">
                    {p.status === 'accepted_eligible'
                      ? `PASSED (-${p.kmSaved ?? 0} km)`
                      : `REJECTED (${p.fairness.violations.map((v) => v.code).join(', ')})`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
};
