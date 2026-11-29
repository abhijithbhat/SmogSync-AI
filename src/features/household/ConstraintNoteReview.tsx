import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { SYNCMIND_LIMITS } from '../../../shared/schemas/domain';
import { extractConstraintsDeterministically } from '../../../shared/syncMindFallback';
import { useAppContext } from '../../app/AppContext';
import { canApplyReview, previewConstraintPatch, type ConstraintReview } from '../../domain/household/constraintReview';

export function ConstraintNoteReview({ onStatus }: { onStatus: (message: string) => void }) {
  const { activeHousehold, applyConstraintReview } = useAppContext();
  const [note, setNote] = useState(
    'My office timings are fixed, I cannot afford an air purifier, and my grocery trip can happen anytime between 2 PM and 7 PM.',
  );
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<ConstraintReview | null>(null);
  const [approveSensitive, setApproveSensitive] = useState(false);

  function discardReview() {
    setReview(null);
    setApproveSensitive(false);
  }

  function extract() {
    const text = note.trim();
    discardReview();
    if (text.length < 5) {
      setError('Please enter at least 5 characters describing your household constraints.');
      return;
    }

    setError(null);
    setReview(previewConstraintPatch(activeHousehold, extractConstraintsDeterministically(text)));
  }

  function confirm() {
    if (!review || !applyConstraintReview(review, approveSensitive)) return;
    onStatus(`Applied confirmed constraints to ${activeHousehold.anonymousLabel}.`);
    discardReview();
  }

  return (
    <section aria-label={`Household note for ${activeHousehold.id}`} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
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
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setError(null);
            discardReview();
          }}
          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-[#172B28]"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={extract}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Extract Structured Constraints
          </button>
          <span className="text-xs text-[#52625F]">
            Rule-based processing in your browser
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {review && (
        <div
          role="region"
          aria-label="Review extracted constraints"
          className="border border-[#0F766E]/40 bg-[#F0FDFA] rounded-lg p-4 space-y-3"
        >
          <p className="text-sm font-semibold">Review changes for {review.householdId}</p>
          <p className="text-xs text-[#52625F]">This note was processed in your browser.</p>
          {review.updates.length === 0 && <p className="text-sm">No changes matched this household.</p>}
          <ul className="space-y-1 text-sm">
            {review.updates.map(({ label, before, after }) => (
              <li key={label}>{label}: <strong>{String(before)}</strong> → <strong>{String(after)}</strong></li>
            ))}
          </ul>
          {review.warnings.map((warning, index) => <p className="text-sm text-amber-900" key={index}>{warning}</p>)}
          {review.updates.some(({ sensitive }) => sensitive) && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={approveSensitive} onChange={(event) => setApproveSensitive(event.target.checked)} />
              I approve the listed changes to schedule protections or participation limits.
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={confirm}
              disabled={!canApplyReview(activeHousehold, review, approveSensitive)}
              className="px-3.5 py-2 text-xs font-medium bg-[#103B36] text-white rounded-lg hover:bg-[#0A2623] transition-colors"
            >
              Confirm &amp; Apply to {activeHousehold.id}
            </button>
            <button
              type="button"
              onClick={discardReview}
              className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors"
            >
              Discard
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
