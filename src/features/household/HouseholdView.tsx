import React, { useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Save, Sparkles, Trash2, Upload } from 'lucide-react';
import type {
  ActivityCategory,
  ActivityItem,
  BudgetCategory,
  CookingFuel,
  TransportMode,
} from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';
import { formatMinuteOfDay } from '../../domain/exposure/exposureProxy';
import {
  parseImportedWorkspaceJson,
  serializeWorkspaceJson,
} from '../../domain/export/reportExport';
import { canApplyReview, previewConstraintPatch, type ConstraintReview } from '../../domain/household/constraintReview';
import { replaySavedPlan } from '../../domain/plan/replay';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { SYNCMIND_LIMITS, TransportModeSchema } from '../../../shared/schemas/domain';
import { extractConstraintsDeterministically } from '../../../shared/syncMindFallback';

function minuteToTimeInput(minute: number): string {
  return formatMinuteOfDay(minute);
}

function timeInputToMinute(value: string): number {
  const [hStr, mStr] = value.split(':');
  const h = Number.parseInt(hStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export const HouseholdView: React.FC = () => {
  const {
    workspace,
    workspaceError,
    addHousehold,
    deleteHousehold,
    activeHousehold,
    setActiveHouseholdId,
    updateHousehold,
    addHouseholdActivity,
    updateHouseholdActivity,
    deleteHouseholdActivity,
    applyConstraintReview,
    saveCurrentPlanSnapshot,
    loadSavedPlanSnapshot,
    deleteSavedPlanSnapshot,
    importWorkspaceState,
    resetAllLocalData,
  } = useAppContext();

  // Natural-language extraction state
  const [nlInput, setNlInput] = useState(
    'My office timings are fixed, I cannot afford an air purifier, and my grocery trip can happen anytime between 2 PM and 7 PM.',
  );
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [pendingPatch, setPendingPatch] = useState<{ review: ConstraintReview; mode: string; notice: string | null } | null>(null);
  const [approveSensitive, setApproveSensitive] = useState(false);

  // New activity form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<ActivityCategory>('grocery');
  const [newEnv, setNewEnv] = useState<'indoor' | 'outdoor'>('outdoor');
  const [newIsFixed, setNewIsFixed] = useState(false);
  const [newIsEssential, setNewIsEssential] = useState(true);
  const [newStart, setNewStart] = useState('17:00');
  const [newDuration, setNewDuration] = useState(30);
  const [newWinStart, setNewWinStart] = useState('13:00');
  const [newWinEnd, setNewWinEnd] = useState('20:00');
  const [newMode, setNewMode] = useState<TransportMode>('none');
  const [newDistance, setNewDistance] = useState<string>('');
  const [newDestLabel, setNewDestLabel] = useState('');
  const [newVenueId, setNewVenueId] = useState('');
  const [newJourneyId, setNewJourneyId] = useState('');
  const [handoffVerified, setHandoffVerified] = useState(false);
  const [newErrandCompat, setNewErrandCompat] = useState(false);
  const [newLoadUnits, setNewLoadUnits] = useState(2);

  // Saved plan & import/export feedback
  const [planName, setPlanName] = useState('');
  const [workspaceMsg, setWorkspaceMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExtractNl = async () => {
    setExtractError(null);
    setPendingPatch(null);
    setApproveSensitive(false);
    if (nlInput.trim().length < 5) {
      setExtractError('Please enter at least 5 characters describing your household constraints.');
      return;
    }
    setExtractLoading(true);
    try {
      const requestedHousehold = activeHousehold;
      const extracted = await Promise.resolve().then(() => extractConstraintsDeterministically(nlInput.trim().slice(0, SYNCMIND_LIMITS.note)));
      setPendingPatch({ review: previewConstraintPatch(requestedHousehold, extracted),
        mode: 'deterministic_fallback', notice: 'This note was processed in your browser.' });
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Constraint extraction failed.');
    } finally {
      setExtractLoading(false);
    }
  };

  const handleConfirmPatch = () => {
    if (!pendingPatch) return;
    if (!applyConstraintReview(pendingPatch.review, approveSensitive)) return;
    setWorkspaceMsg(`Applied confirmed constraints to ${activeHousehold.anonymousLabel}.`);
    setPendingPatch(null);
  };

  const handleAddActivity = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = newTitle.trim();
    if (trimmedTitle.length < 2) {
      setFormError('Activity title is required (minimum 2 characters).');
      return;
    }
    const startMinute = timeInputToMinute(newStart);
    const windowStartMinute = timeInputToMinute(newWinStart);
    const endOnClock = timeInputToMinute(newWinEnd);
    const windowEndMinute = endOnClock < windowStartMinute ? endOnClock + 1440 : endOnClock;
    if (!newIsFixed && windowEndMinute < windowStartMinute + newDuration) {
      setFormError('Permitted window must be at least as long as the activity duration.');
      return;
    }

    const parsedKm =
      newDistance.trim() === '' ? null : Number.parseFloat(newDistance);
    if (parsedKm !== null && (!Number.isFinite(parsedKm) || parsedKm < 0 || parsedKm > 200)) {
      setFormError('Round-trip distance must be empty (unknown) or between 0 and 200 km.');
      return;
    }

    const venueId = newVenueId.trim();
    if (newErrandCompat && (!venueId || !newDestLabel.trim())) {
      setFormError('Enter an agreed venue identifier and a display name for matching.');
      return;
    }

    const item: ActivityItem = {
      id: crypto.randomUUID(),
      householdId: activeHousehold.id,
      title: trimmedTitle,
      category: newCategory,
      environment: newEnv,
      isFixed: newIsFixed,
      isEssential: newIsEssential,
      startMinute,
      durationMinutes: Math.max(5, Math.min(480, newDuration)),
      windowStartMinute: newIsFixed ? startMinute : windowStartMinute,
      windowEndMinute: newIsFixed ? startMinute + newDuration : windowEndMinute,
      travelBufferMinutes: newEnv === 'outdoor' ? 10 : 0,
      transportMode: newEnv === 'indoor' ? 'none' : newMode,
      roundTripKm: newEnv === 'indoor' ? 0 : parsedKm,
      destinationId: newEnv === 'outdoor' && newErrandCompat ? venueId : null,
      journeyId: newEnv === 'outdoor' && newJourneyId.trim() ? newJourneyId.trim() : undefined,
      handoffVerified: newEnv === 'outdoor' && newErrandCompat && handoffVerified,
      destinationLabel: newDestLabel.trim() || 'Local Destination',
      errandCompatible: newEnv === 'outdoor' && newErrandCompat,
      loadUnits: Math.max(0, Math.min(10, newLoadUnits)),
      isExertionOutdoor: newEnv === 'outdoor' && newCategory === 'exercise',
    };

    if (!addHouseholdActivity(activeHousehold.id, item)) return;
    setNewTitle('');
    setShowAddForm(false);
    setWorkspaceMsg(`Added "${item.title}" to ${activeHousehold.anonymousLabel}.`);
  };

  const handleExportJson = () => {
    if (!window.confirm('This file can include household schedules, saved plans, and location data. Export it to your device?')) return;
    const json = serializeWorkspaceJson(workspace);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smogsync-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setWorkspaceMsg('Exported validated workspace JSON.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 512_000) {
        setImportError('Imported file exceeds 512,000 bytes.');
        return;
      }
      const text = await file.text();
      const parsed = parseImportedWorkspaceJson(text);
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }
      if (!importWorkspaceState(parsed.data)) return;
      setWorkspaceMsg(`Imported workspace (${parsed.data.households.length} household profiles).`);
    } catch {
      setImportError('Could not read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-8">
      <p role="status" aria-live="polite" className={workspaceError ? 'rounded-lg bg-amber-50 p-3 text-sm text-amber-900' : 'sr-only'}>{workspaceError}</p>
      {/* Household Selector & Privacy Notice */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs text-[#52625F]">
              Anonymous FamilyTwin Profiles · No Names, Home Addresses, or Medical Diagnoses Required
            </p>
            <h2 className="mt-1 text-xl font-semibold text-[#103B36]">
              {activeHousehold.anonymousLabel}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspace.households.map((hh) => (
              <button
                key={hh.id}
                type="button"
                onClick={() => setActiveHouseholdId(hh.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  hh.id === activeHousehold.id
                    ? 'bg-[#103B36] text-white border-[#103B36]'
                    : 'bg-white text-[#172B28] border-slate-300 hover:bg-slate-50'
                }`}
              >
                {hh.id}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <button type="button" onClick={addHousehold} disabled={workspace.households.length >= 20} className="text-[#0F766E] underline disabled:opacity-50">Add household</button>
          <button type="button" disabled={workspace.households.length <= 1} onClick={() => {
            if (window.confirm('Remove this household from the current local workspace?')) deleteHousehold(activeHousehold.id);
          }} className="text-red-800 underline disabled:opacity-50">Remove selected household</button>
        </div>

        {workspaceMsg && (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 text-xs text-[#0F766E] bg-[#0F766E]/5 border border-[#0F766E]/25 rounded-lg px-3 py-2"
          >
            {workspaceMsg}
          </p>
        )}
      </section>

      {/* Structured Preferences & FairAir Limits */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="text-base font-semibold text-[#103B36]">
            Household Context, Budget &amp; Indoor Equipment
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="hh-label" className="block text-xs font-medium text-[#103B36] mb-1">
                Anonymous Label
              </label>
              <input
                id="hh-label"
                type="text"
                maxLength={64}
                value={activeHousehold.anonymousLabel}
                onChange={(e) =>
                  updateHousehold({ ...activeHousehold, anonymousLabel: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="hh-members" className="block text-xs font-medium text-[#103B36] mb-1">
                Household Members
              </label>
              <input
                id="hh-members"
                type="number"
                min={1}
                max={15}
                value={activeHousehold.memberCount}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    memberCount: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="hh-budget" className="block text-xs font-medium text-[#103B36] mb-1">
                Indoor Action Budget
              </label>
              <select
                id="hh-budget"
                value={activeHousehold.budgetCategory}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    budgetCategory: e.target.value as BudgetCategory,
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="zero_budget">Zero Upfront Budget</option>
                <option value="low_budget">Low Budget</option>
                <option value="moderate_budget">Moderate Budget</option>
                <option value="flexible_budget">Flexible Budget</option>
              </select>
            </div>

            <div>
              <label htmlFor="hh-fuel" className="block text-xs font-medium text-[#103B36] mb-1">
                Primary Cooking Fuel
              </label>
              <select
                id="hh-fuel"
                value={activeHousehold.equipment.cookingFuel}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    equipment: {
                      ...activeHousehold.equipment,
                      cookingFuel: e.target.value as CookingFuel,
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="lpg_png">LPG / Piped Natural Gas</option>
                <option value="electric_induction">Electric / Induction</option>
                <option value="unspecified">Not specified</option>
                <option value="biomass_other">Other / Mixed Fuel</option>
              </select>
            </div>
          </div>

          <fieldset className="border-t border-slate-100 pt-4">
            <legend className="text-xs font-semibold text-[#103B36] mb-3">
              Available Household Equipment &amp; Indoor Sources
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
              {(
                [
                  ['hasHepaPurifier', 'Portable HEPA Air Purifier'],
                  ['hasKitchenExhaust', 'Outdoor-Vented Kitchen Exhaust'],
                  ['hasCrossVentilation', 'Cross-Ventilation Windows'],
                  ['hasDampMop', 'Damp Mop / Wet Microfiber'],
                  ['hasN95Masks', 'Fitted N95 / FFP2 Masks'],
                  ['usesIncenseOrDhoop', 'Burns Incense / Dhoop Indoors'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="flex items-center gap-2.5 text-xs text-[#172B28] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeHousehold.equipment[field]}
                    onChange={(e) =>
                      updateHousehold({
                        ...activeHousehold,
                        equipment: {
                          ...activeHousehold.equipment,
                          [field]: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-[#0F766E] rounded"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {/* FairAir Hard-Constraint Personal Limits */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-[#103B36]">
              Community Participation &amp; FairAir Personal Limits
            </h3>
            <p className="mt-1 text-xs text-[#52625F]">
              FairAir enforces these limits strictly. Emission savings can never override any limit
              set below.
            </p>
          </div>

          <div className="space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-[#172B28] cursor-pointer">
              <input
                type="checkbox"
                checked={activeHousehold.communityPrefs.voluntaryParticipation}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    communityPrefs: {
                      ...activeHousehold.communityPrefs,
                      voluntaryParticipation: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 mt-0.5 accent-[#0F766E] rounded"
              />
              <span>
                <strong className="font-semibold">Opt into voluntary community errand sharing</strong>{' '}
                (if unchecked, FairAir rejects assigning or combining errands with this household)
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#172B28] cursor-pointer">
              <input
                type="checkbox"
                checked={activeHousehold.communityPrefs.adultManagedConfirmed}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    communityPrefs: {
                      ...activeHousehold.communityPrefs,
                      adultManagedConfirmed: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 mt-0.5 accent-[#0F766E] rounded"
              />
              <span>
                <strong className="font-semibold">Adult-managed coordination confirmed</strong>{' '}
                (no unaccompanied minor travel or public stranger matching)
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
            <div>
              <label htmlFor="limit-time" className="block text-xs font-medium text-[#103B36] mb-1">
                Max Extra Time (min)
              </label>
              <input
                id="limit-time"
                type="number"
                min={0}
                max={120}
                value={activeHousehold.communityPrefs.maxAdditionalTimeMinutes}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    communityPrefs: {
                      ...activeHousehold.communityPrefs,
                      maxAdditionalTimeMinutes: Math.max(0, Math.min(120, Number(e.target.value) || 0)),
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="limit-exposure" className="block text-xs font-medium text-[#103B36] mb-1">
                Max Extra Exposure (µg·h/m³)
              </label>
              <input
                id="limit-exposure"
                type="number"
                min={0}
                max={500}
                value={activeHousehold.communityPrefs.maxAdditionalExposureUgH}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    communityPrefs: {
                      ...activeHousehold.communityPrefs,
                      maxAdditionalExposureUgH: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="limit-capacity" className="block text-xs font-medium text-[#103B36] mb-1">
                Carrying Capacity (units)
              </label>
              <input
                id="limit-capacity"
                type="number"
                min={1}
                max={15}
                value={activeHousehold.communityPrefs.carryingCapacityUnits}
                onChange={(e) =>
                  updateHousehold({
                    ...activeHousehold,
                    communityPrefs: {
                      ...activeHousehold.communityPrefs,
                      carryingCapacityUnits: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                    },
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Natural-Language Constraint Extraction with Explicit Review & Confirm */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#103B36]">
            Optional Natural-Language Constraint Extraction (SyncMind)
          </h3>
          <p className="mt-1 text-xs text-[#52625F]">
            Describe your schedule or budget constraints in plain language. Extracted changes are
            always shown for your explicit review before modifying your household profile. Do not
            enter names, addresses, or phone numbers. The browser processes this note with local rules.
          </p>
        </div>

        <div className="space-y-3">
          <label htmlFor="nl-constraint-input" className="sr-only">
            Describe household routine constraints
          </label>
          <textarea
            id="nl-constraint-input"
            rows={2}
            maxLength={SYNCMIND_LIMITS.note}
            value={nlInput}
            onChange={(e) => setNlInput(e.target.value)}
            className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-[#172B28]"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={extractLoading}
              onClick={() => void handleExtractNl()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              {extractLoading ? 'Extracting Constraints...' : 'Extract Structured Constraints'}
            </button>
            <span className="text-xs text-[#52625F]">
              Rule-based processing in your browser
            </span>
          </div>
        </div>

        {extractError && (
          <p role="alert" className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {extractError}
          </p>
        )}

        {pendingPatch && (
          <div
            role="region"
            aria-label="Review extracted constraints"
            className="border border-[#0F766E]/40 bg-[#F0FDFA] rounded-lg p-4 space-y-3"
          >
            <p className="text-sm font-semibold">Review changes for {pendingPatch.review.householdId}</p>
            <p className="text-xs text-[#52625F]">{pendingPatch.notice ?? pendingPatch.mode}</p>
            {pendingPatch.review.updates.length === 0 && <p className="text-sm">No changes matched this household.</p>}
            <ul className="space-y-1 text-sm">
              {pendingPatch.review.updates.map(({ label, before, after }) => (
                <li key={label}>{label}: <strong>{String(before)}</strong> → <strong>{String(after)}</strong></li>
              ))}
            </ul>
            {pendingPatch.review.warnings.map((warning, index) => <p className="text-sm text-amber-900" key={index}>{warning}</p>)}
            {pendingPatch.review.updates.some(({ sensitive }) => sensitive) && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={approveSensitive} onChange={(event) => setApproveSensitive(event.target.checked)} />
                I approve the listed changes to schedule protections or participation limits.
              </label>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmPatch}
                disabled={!canApplyReview(activeHousehold, pendingPatch.review, approveSensitive)}
                className="px-3.5 py-2 text-xs font-medium bg-[#103B36] text-white rounded-lg hover:bg-[#0A2623] transition-colors"
              >
                Confirm &amp; Apply to {activeHousehold.id}
              </button>
              <button
                type="button"
                onClick={() => setPendingPatch(null)}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors"
              >
                Discard
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Daily Routine Activity Editor */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#103B36]">
              Daily Routines &amp; Errands ({activeHousehold.activities.length})
            </h3>
            <p className="text-xs text-[#52625F]">
              Toggle Fixed status, adjust start times, or add flexible errands with declared
              round-trip distances.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {showAddForm ? 'Close Form' : 'Add Routine / Errand'}
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddActivity}
            className="border border-slate-200 rounded-lg bg-slate-50 p-4 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="new-act-title" className="block text-xs font-medium text-[#103B36] mb-1">
                  Activity Title *
                </label>
                <input
                  id="new-act-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Evening Milk & Vegetables"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label htmlFor="new-act-cat" className="block text-xs font-medium text-[#103B36] mb-1">
                  Category
                </label>
                <select
                  id="new-act-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ActivityCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="grocery">Grocery</option>
                  <option value="office_commute">Office Commute</option>
                  <option value="pharmacy">Pharmacy</option>
                  <option value="exercise">Exercise / Walk</option>
                  <option value="local_errand">Local Errand</option>
                  <option value="medical">Medical</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="new-act-env" className="block text-xs font-medium text-[#103B36] mb-1">
                  Environment
                </label>
                <select
                  id="new-act-env"
                  value={newEnv}
                  onChange={(e) => setNewEnv(e.target.value as 'indoor' | 'outdoor')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="outdoor">Outdoor</option>
                  <option value="indoor">Indoor</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="new-act-start" className="block text-xs font-medium text-[#103B36] mb-1">
                  Start Time
                </label>
                <input
                  id="new-act-start"
                  type="time"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="new-act-dur" className="block text-xs font-medium text-[#103B36] mb-1">
                  Duration (min)
                </label>
                <input
                  id="new-act-dur"
                  type="number"
                  min={5}
                  max={480}
                  value={newDuration}
                  onChange={(e) => setNewDuration(Number(e.target.value) || 30)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label htmlFor="new-act-wstart" className="block text-xs font-medium text-[#103B36] mb-1">
                  Window Start
                </label>
                <input
                  id="new-act-wstart"
                  type="time"
                  disabled={newIsFixed}
                  value={newWinStart}
                  onChange={(e) => setNewWinStart(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono disabled:opacity-50"
                />
              </div>
              <div>
                <label htmlFor="new-act-wend" className="block text-xs font-medium text-[#103B36] mb-1">
                  Window End
                </label>
                <input
                  id="new-act-wend"
                  type="time"
                  disabled={newIsFixed}
                  value={newWinEnd}
                  onChange={(e) => setNewWinEnd(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono disabled:opacity-50"
                />
              </div>
            </div>

            {newEnv === 'outdoor' && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="new-act-mode" className="block text-xs font-medium text-[#103B36] mb-1">
                    Transport mode
                  </label>
                  <select
                    id="new-act-mode"
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as TransportMode)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="none">No vehicle declared</option>
                    <option value="petrol_car">Petrol Car</option>
                    <option value="cng_car">CNG Car</option>
                    <option value="two_wheeler">Two-Wheeler</option>
                    <option value="electric_vehicle">Electric Vehicle</option>
                    <option value="public_transit">Public Transit</option>
                    <option value="walk">Walk</option>
                    <option value="cycle">Cycle</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="new-act-km" className="block text-xs font-medium text-[#103B36] mb-1">
                    Round-Trip km (blank=unknown)
                  </label>
                  <input
                    id="new-act-km"
                    type="number"
                    step="0.1"
                    min={0}
                    max={200}
                    value={newDistance}
                    onChange={(e) => setNewDistance(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="new-act-dest" className="block text-xs font-medium text-[#103B36] mb-1">
                    Venue display name
                  </label>
                  <input
                    id="new-act-dest"
                    type="text"
                    maxLength={100}
                    value={newDestLabel}
                    onChange={(e) => setNewDestLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="new-venue-id" className="block text-xs font-medium text-[#103B36] mb-1">Shared venue identifier</label>
                  <input id="new-venue-id" maxLength={64} value={newVenueId} onChange={(event) => setNewVenueId(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                  <p className="mt-1 text-xs text-[#52625F]">Use the exact same code only for the same venue in your local workspace.</p>
                </div>
                <div>
                  <label htmlFor="new-journey-id" className="block text-xs font-medium text-[#103B36] mb-1">Existing physical journey identifier (optional)</label>
                  <input id="new-journey-id" maxLength={64} value={newJourneyId} onChange={(event) => setNewJourneyId(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                  <p className="mt-1 text-xs text-[#52625F]">Give stops already on one journey the same code, mode and round-trip distance.</p>
                </div>
                <div>
                  <label htmlFor="new-act-load" className="block text-xs font-medium text-[#103B36] mb-1">
                    Load Units (1–10)
                  </label>
                  <input
                    id="new-act-load"
                    type="number"
                    min={0}
                    max={10}
                    value={newLoadUnits}
                    onChange={(e) => setNewLoadUnits(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newIsFixed}
                  onChange={(e) => setNewIsFixed(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>Fixed commitment (never reschedule)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newIsEssential}
                  onChange={(e) => setNewIsEssential(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>Essential commitment</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newErrandCompat}
                  onChange={(e) => setNewErrandCompat(e.target.checked)}
                  className="w-4 h-4 accent-[#0F766E]"
                />
                <span>Allow this errand to be considered for journey combining</span>
              </label>
            </div>

            {newEnv === 'outdoor' && newErrandCompat && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={handoffVerified} onChange={(event) => setHandoffVerified(event.target.checked)} />
                I checked the pickup or hand-off can happen at this venue within the allowed window without extra vehicle travel.
              </label>
            )}

            {formError && (
              <p role="alert" className="text-xs text-red-800">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#103B36] text-white rounded-lg hover:bg-[#0A2623] transition-colors"
            >
              Save Activity to {activeHousehold.id}
            </button>
          </form>
        )}

        {activeHousehold.activities.length === 0 ? (
          <p className="text-sm text-[#52625F] py-4">
            No routines configured for this household yet. Click "Add Routine / Errand" above to
            begin.
          </p>
        ) : (
          <div tabIndex={0} role="region" aria-label="Household activities" className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
                <tr>
                  <th scope="col" className="py-2.5 px-3 font-medium">Activity</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Start / Window</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Mode &amp; Distance</th>
                  <th scope="col" className="py-2.5 px-3 font-medium">Constraint</th>
                  <th scope="col" className="py-2.5 px-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeHousehold.activities.map((act) => (
                  <tr key={act.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-[#172B28]">{act.title}</p>
                      <p className="text-[11px] text-[#52625F]">
                        {act.environment} · {act.destinationLabel}
                        {act.errandCompatible ? ` · Load ${act.loadUnits}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <input
                        type="time"
                        aria-label={`Start time for ${act.title}`}
                        value={minuteToTimeInput(act.startMinute)}
                        onChange={(e) =>
                          updateHouseholdActivity(activeHousehold.id, {
                            ...act,
                            startMinute: timeInputToMinute(e.target.value),
                            ...(act.isFixed ? {
                              windowStartMinute: timeInputToMinute(e.target.value),
                              windowEndMinute: timeInputToMinute(e.target.value) + act.durationMinutes,
                            } : {}),
                          })
                        }
                        className="border border-slate-200 rounded px-1.5 py-1 text-xs bg-white"
                      />
                      <span className="block mt-1 text-[11px] text-[#52625F]">
                        {act.durationMinutes} min · Window {formatMinuteOfDay(act.windowStartMinute)}–
                        {formatMinuteOfDay(act.windowEndMinute)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#52625F]">
                      <span>{act.transportMode.replace('_', ' ')}</span>
                      <span className="block font-mono">
                        {act.roundTripKm !== null ? `${act.roundTripKm} km` : 'Unknown km'}
                      </span>
                      {act.environment === 'outdoor' && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[#0F766E]">Edit journey details</summary>
                          <form className="mt-2 grid min-w-40 gap-1" onSubmit={(event) => {
                            event.preventDefault();
                            const data = new FormData(event.currentTarget);
                            const transport = TransportModeSchema.safeParse(data.get('transport'));
                            if (!transport.success) return;
                            const text = (field: string) => String(data.get(field) ?? '').trim();
                            const venue = text('venue');
                            const compatible = Boolean(venue && data.has('compatible'));
                            const verified = compatible && data.has('verified');
                            if (updateHouseholdActivity(activeHousehold.id, {
                              ...act, transportMode: transport.data, roundTripKm: text('km') ? Number(text('km')) : null,
                              journeyId: text('journey') || undefined, destinationId: venue || null,
                              errandCompatible: compatible, handoffVerified: verified,
                            })) setWorkspaceMsg('Saved the edited journey details.');
                          }}>
                            <label className="grid gap-1">Mode
                              <select name="transport" defaultValue={act.transportMode} className="rounded border px-1 py-1">
                                {Object.values(EMISSION_FACTORS).map(({ mode, label }) => <option key={mode} value={mode}>{label}</option>)}
                              </select>
                            </label>
                            <label className="grid gap-1">Round-trip km
                              <input name="km" type="number" min={0} max={200} step="any" defaultValue={act.roundTripKm ?? ''} className="rounded border px-1 py-1" />
                            </label>
                            <label className="grid gap-1">Shared venue identifier
                              <input name="venue" maxLength={64} defaultValue={act.destinationId ?? ''} className="rounded border px-1 py-1" />
                            </label>
                            <label className="grid gap-1">Existing journey identifier
                              <input name="journey" maxLength={64} defaultValue={act.journeyId ?? ''} className="rounded border px-1 py-1" />
                            </label>
                            <label><input name="compatible" type="checkbox" defaultChecked={act.errandCompatible} /> Allow matching</label>
                            <label><input name="verified" type="checkbox" defaultChecked={act.handoffVerified} /> Verified pickup without extra vehicle travel</label>
                            <button type="submit" className="rounded bg-[#103B36] px-2 py-1 text-white">Save journey</button>
                          </form>
                        </details>
                      )}

                    </td>
                    <td className="py-2.5 px-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#172B28]">
                        <input
                          type="checkbox"
                          checked={act.isFixed}
                          onChange={(e) =>
                            updateHouseholdActivity(activeHousehold.id, {
                              ...act,
                              isFixed: e.target.checked,
                              ...(e.target.checked ? { windowStartMinute: act.startMinute, windowEndMinute: act.startMinute + act.durationMinutes } : {}),
                            })
                          }
                          className="accent-[#0F766E]"
                        />
                        <span>{act.isFixed ? 'Fixed' : 'Flexible'}</span>
                      </label>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => deleteHouseholdActivity(activeHousehold.id, act.id)}
                        aria-label={`Delete ${act.title}`}
                        className="p-1.5 text-[#52625F] hover:text-red-700 rounded"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Saved Plans, JSON Import/Export & Local Deletion */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#103B36]">
            Saved Routine &amp; Community Plans
          </h3>
          <div className="flex items-center gap-2">
            <label htmlFor="save-plan-name" className="sr-only">
              Plan snapshot name
            </label>
            <input
              id="save-plan-name"
              type="text"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="e.g. Weekday Smog Plan — Block A"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={() => {
                if (!planName.trim()) return;
                if (!saveCurrentPlanSnapshot(planName)) return;
                setPlanName('');
                setWorkspaceMsg('Saved plan snapshot locally for offline access.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              Save Plan
            </button>
          </div>

          {workspace.savedPlans.length === 0 ? (
            <p className="text-xs text-[#52625F]">
              Save the household, forecast and decisions for offline review. Restoring inputs rechecks forecast freshness. Replay uses the archived planning time.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {workspace.savedPlans.map((plan) => (
                <li key={plan.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-medium text-[#172B28]">{plan.name}</p>
                    <p className="text-[#52625F] font-mono">
                      {new Date(plan.createdAt).toLocaleString()} · {plan.city}
                    </p>
                    <button type="button" className="mt-1 text-[#0F766E] underline" onClick={() => {
                      const archive = replaySavedPlan(plan);
                      setWorkspaceMsg(archive ? `Archive replay for “${plan.name}”: ${archive.potential.distanceDifferenceKm} potential vehicle km avoided, ${archive.confirmed.distanceDifferenceKm} locally confirmed vehicle km avoided. These figures use the saved forecast and planning time.` :
                        'This older snapshot lacks matching replay provenance. You can restore its saved inputs.');
                    }}>Replay estimates</button>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadSavedPlanSnapshot(plan.id)}
                      className="text-[#0F766E] font-semibold hover:underline"
                    >
                      Restore inputs
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedPlanSnapshot(plan.id)}
                      aria-label={`Delete saved plan ${plan.name}`}
                      className="text-[#52625F] hover:text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#103B36]">
            Workspace Data Portability &amp; Local Privacy Controls
          </h3>
          <p className="text-xs text-[#52625F] leading-relaxed">
            All household data is stored strictly in your browser&apos;s versioned localStorage.
            Export your workspace as validated JSON, import a previously exported file (strictly
            schema-checked), or erase all local browser data.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Workspace JSON
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
              aria-label="Import workspace JSON file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Import Validated JSON
            </button>

            <button
              type="button"
              onClick={() => {
                resetAllLocalData();
                setWorkspaceMsg('Cleared local browser storage and restored default demo.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-red-200 bg-red-50 text-red-900 rounded-lg hover:bg-red-100 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Delete Local Data &amp; Reset
            </button>
          </div>

          {importError && (
            <p role="alert" className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {importError}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};
