import { useState } from 'react';
import { useAppContext } from '../../app/AppContext';
import { ConstraintNoteReview } from './ConstraintNoteReview';
import { HouseholdPreferences } from './HouseholdPreferences';
import { HouseholdRoutines } from './HouseholdRoutines';
import { WorkspaceArchive } from './WorkspaceArchive';

export function HouseholdView() {
  const { workspace, workspaceError, activeHousehold, addHousehold, deleteHousehold, setActiveHouseholdId } = useAppContext();
  const [workspaceMessage, setWorkspaceMessage] = useState<string | null>(null);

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
                aria-pressed={hh.id === activeHousehold.id}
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

        {workspaceMessage && (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 text-xs text-[#0F766E] bg-[#0F766E]/5 border border-[#0F766E]/25 rounded-lg px-3 py-2"
          >
            {workspaceMessage}
          </p>
        )}
      </section>

      <HouseholdPreferences />
      <ConstraintNoteReview key={`note-${activeHousehold.id}`} onStatus={setWorkspaceMessage} />
      <HouseholdRoutines key={`routines-${activeHousehold.id}`} onStatus={setWorkspaceMessage} />
      <WorkspaceArchive onStatus={setWorkspaceMessage} />
    </div>
  );
}
