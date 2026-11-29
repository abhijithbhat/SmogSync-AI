import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ActivityCategorySchema, TransportModeSchema } from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';
import { formatMinuteOfDay } from '../../domain/exposure/exposureProxy';
import { JourneyDetailsEditor } from './JourneyDetailsEditor';
import { buildActivity, defaultActivityDraft, parseClockTime, type ActivityDraft } from '../../domain/household/activityDraft';

export function HouseholdRoutines({ onStatus }: { onStatus: (message: string) => void }) {
  const { activeHousehold, addHouseholdActivity, updateHouseholdActivity, deleteHouseholdActivity } = useAppContext();
  const [showAddForm, setShowAddForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ActivityDraft>(defaultActivityDraft);

  function change<K extends keyof ActivityDraft>(field: K, value: ActivityDraft[K]) {
    setDraft((current) => ({ ...current, handoffVerified: false, [field]: value }));
    setFormError(null);
  }

  function handleAddActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = buildActivity(draft, crypto.randomUUID(), activeHousehold.id);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    if (!addHouseholdActivity(activeHousehold.id, result.activity)) return;
    setDraft(defaultActivityDraft);
    setFormError(null);
    setShowAddForm(false);
    onStatus(`Added "${result.activity.title}" to ${activeHousehold.anonymousLabel}.`);
  }

  return (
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
                maxLength={100}
                value={draft.title}
                onChange={(e) => change('title', e.target.value)}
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
                value={draft.category}
                onChange={(event) => {
                  const category = ActivityCategorySchema.safeParse(event.target.value);
                  if (category.success) change('category', category.data);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="grocery">Grocery</option>
                <option value="office_commute">Office Commute</option>
                <option value="pharmacy">Pharmacy</option>
                <option value="exercise">Exercise / Walk</option>
                <option value="local_errand">Local Errand</option>
                <option value="medical">Medical</option>
                  <option value="school_drop">School Drop-off</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-act-env" className="block text-xs font-medium text-[#103B36] mb-1">
                Environment
              </label>
              <select
                id="new-act-env"
                value={draft.environment}
                onChange={(e) => change('environment', e.target.value === 'indoor' ? 'indoor' : 'outdoor')}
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
                value={draft.start}
                onChange={(e) => change('start', e.target.value)}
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
                value={draft.duration}
                onChange={(e) => change('duration', e.target.value)}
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
                disabled={draft.isFixed}
                value={draft.windowStart}
                onChange={(e) => change('windowStart', e.target.value)}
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
                disabled={draft.isFixed}
                value={draft.windowEnd}
                onChange={(e) => change('windowEnd', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono disabled:opacity-50"
              />
            </div>
          </div>

          {draft.environment === 'outdoor' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="new-act-mode" className="block text-xs font-medium text-[#103B36] mb-1">
                  Transport mode
                </label>
                <select
                  id="new-act-mode"
                  value={draft.mode}
                  onChange={(event) => {
                    const mode = TransportModeSchema.safeParse(event.target.value);
                    if (mode.success) change('mode', mode.data);
                  }}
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
                  step="0.01"
                  min={0}
                  max={200}
                  value={draft.distance}
                  onChange={(e) => change('distance', e.target.value)}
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
                  value={draft.destinationLabel}
                  onChange={(e) => change('destinationLabel', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label htmlFor="new-venue-id" className="block text-xs font-medium text-[#103B36] mb-1">Shared venue identifier</label>
                <input id="new-venue-id" maxLength={64} value={draft.venueId} onChange={(event) => change('venueId', event.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                <p className="mt-1 text-xs text-[#52625F]">Use the exact same code only for the same venue in your local workspace.</p>
              </div>
              <div>
                <label htmlFor="new-journey-id" className="block text-xs font-medium text-[#103B36] mb-1">Existing physical journey identifier (optional)</label>
                <input id="new-journey-id" maxLength={64} value={draft.journeyId} onChange={(event) => change('journeyId', event.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                <p className="mt-1 text-xs text-[#52625F]">Give stops already on one journey the same code, mode and round-trip distance.</p>
              </div>
              <div>
                <label htmlFor="new-act-load" className="block text-xs font-medium text-[#103B36] mb-1">
                  Load Units (0–10)
                </label>
                <input
                  id="new-act-load"
                  type="number"
                  min={0}
                  max={10}
                  value={draft.loadUnits}
                  onChange={(e) => change('loadUnits', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.isFixed}
                onChange={(e) => change('isFixed', e.target.checked)}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>Fixed commitment (never reschedule)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.isEssential}
                onChange={(e) => change('isEssential', e.target.checked)}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>Essential commitment</span>
            </label>
            {draft.environment === 'outdoor' && <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.errandCompatible}
                onChange={(e) => change('errandCompatible', e.target.checked)}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>Allow this errand to be considered for journey combining</span>
            </label>}
          </div>

          {draft.environment === 'outdoor' && draft.errandCompatible && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={draft.handoffVerified} onChange={(event) => change('handoffVerified', event.target.checked)} />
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
                      value={formatMinuteOfDay(act.startMinute)}
                      onChange={(event) => {
                        const start = parseClockTime(event.target.value);
                        if (start === null) return;
                        updateHouseholdActivity(activeHousehold.id, {
                          ...act,
                          startMinute: start,
                          ...(act.isFixed ? { windowStartMinute: start, windowEndMinute: start + act.durationMinutes } : {}),
                          handoffVerified: false,
                        });
                      }}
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
                      <JourneyDetailsEditor
                        key={JSON.stringify([
                          act.startMinute, act.windowStartMinute, act.windowEndMinute, act.isFixed,
                          act.transportMode, act.roundTripKm, act.journeyId, act.destinationId,
                          act.errandCompatible, act.handoffVerified,
                        ])}
                        activity={act}
                        onSave={(updated) => {
                          if (!updateHouseholdActivity(activeHousehold.id, updated)) return false;
                          onStatus('Saved the edited journey details.');
                          return true;
                        }}
                      />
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
                            handoffVerified: false,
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
  );
}
