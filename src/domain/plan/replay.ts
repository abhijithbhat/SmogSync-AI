import type { SavedPlanRecord } from '../../../shared/schemas/domain';
import { coordinateKey } from '../../../shared/forecastTime';
import { getEnvironmentalContext } from '../exposure/environment';
import { buildImpactLedger } from '../impact/impactLedger';
import { buildEffectivePlan } from './effectivePlan';
import { PLAN_METHODOLOGY } from './revision';

export function replaySavedPlan(record: SavedPlanRecord) {
  if (!record.forecast || record.plannedAt === undefined || record.methodology !== PLAN_METHODOLOGY) return null;
  const context = getEnvironmentalContext(record.forecast, record.plannedAt);
  const effective = buildEffectivePlan(record.households, context.planning, record.routineDecisions,
    record.proposalConfirmations, JSON.stringify([coordinateKey(record.forecast.location), context.planningDate]),
    context.minimumStart);
  return effective.forecastRevision === record.forecastRevision ? buildImpactLedger(effective) : null;
}
