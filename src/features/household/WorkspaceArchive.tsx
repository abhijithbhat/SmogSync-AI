import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Download, RotateCcw, Save, Upload } from 'lucide-react';
import { useAppContext } from '../../app/AppContext';
import { parseImportedWorkspaceJson, serializeWorkspaceJson } from '../../domain/export/reportExport';
import { replaySavedPlan } from '../../domain/plan/replay';
import { createLatestRequestGate } from '../../services/api/latestRequest';

export function WorkspaceArchive({ onStatus }: { onStatus: (message: string) => void }) {
  const { workspace, saveCurrentPlanSnapshot, loadSavedPlanSnapshot, deleteSavedPlanSnapshot,
    importWorkspaceState, resetAllLocalData } = useAppContext();
  const [planName, setPlanName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imports = useMemo(createLatestRequestGate, []);

  useEffect(() => () => imports.cancel(), [imports]);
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
    onStatus('Exported validated workspace JSON.');
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    const request = imports.begin();
    try {
      if (file.size > 512_000) {
        setImportError('Imported file exceeds 512,000 bytes.');
        return;
      }
      const text = await file.text();
      if (!imports.isCurrent(request)) return;
      const parsed = parseImportedWorkspaceJson(text);
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }
      if (!importWorkspaceState(parsed.data)) return;
      onStatus(`Imported workspace (${parsed.data.households.length} household profiles).`);
    } catch {
      if (imports.isCurrent(request)) setImportError('Could not read the selected file.');
    }
  };

  return (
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
              onStatus('Saved plan snapshot locally for offline access.');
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
                    onStatus(archive ? `Archive replay for “${plan.name}”: ${archive.potential.distanceDifferenceKm} potential vehicle km avoided, ${archive.confirmed.distanceDifferenceKm} locally confirmed vehicle km avoided. These figures use the saved forecast and planning time.` :
                      'This older snapshot lacks matching replay provenance. You can restore its saved inputs.');
                  }}>Replay estimates</button>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      imports.cancel();
                      loadSavedPlanSnapshot(plan.id);
                    }}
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
              if (!window.confirm('Delete local household data and saved plans from this browser?')) return;
              imports.cancel();
              resetAllLocalData();
              onStatus('Cleared local browser storage and restored default demo.');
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
  );
}
