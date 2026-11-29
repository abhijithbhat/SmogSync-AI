import { useState, type FormEvent } from 'react';
import { TransportModeSchema, type ActivityItem } from '../../../shared/schemas/domain';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';

interface Props {
  activity: ActivityItem;
  onSave: (activity: ActivityItem) => boolean;
}

export function JourneyDetailsEditor({ activity, onSave }: Props) {
  const [verified, setVerified] = useState(activity.handoffVerified ?? false);
  const [error, setError] = useState<string | null>(null);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const transport = TransportModeSchema.safeParse(data.get('transport'));
    if (!transport.success) return;
    const text = (field: string) => String(data.get(field) ?? '').trim();
    const venue = text('venue');
    const compatible = data.has('compatible');
    if (compatible && !venue) {
      setError('Enter a shared venue identifier before enabling matching.');
      return;
    }

    setError(null);
    onSave({
      ...activity,
      transportMode: transport.data,
      roundTripKm: text('km') ? Number(text('km')) : null,
      journeyId: text('journey') || undefined,
      destinationId: venue || null,
      errandCompatible: compatible,
      handoffVerified: compatible && verified,
    });
  }

  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-[#0F766E]">Edit journey details</summary>
      <form
        className="mt-2 grid min-w-40 gap-1"
        onSubmit={save}
        onChange={(event: FormEvent<HTMLFormElement>) => {
          if (event.target instanceof HTMLInputElement && event.target.name === 'verified') return;
          setVerified(false);
          setError(null);
        }}
      >
        <label className="grid gap-1">Mode
          <select name="transport" defaultValue={activity.transportMode} className="rounded border px-1 py-1">
            {Object.values(EMISSION_FACTORS).map(({ mode, label }) => <option key={mode} value={mode}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Round-trip km
          <input
            name="km"
            type="number"
            min={0}
            max={200}
            step="0.01"
            defaultValue={activity.roundTripKm ?? ''}
            className="rounded border px-1 py-1"
          />
        </label>
        <label className="grid gap-1">Shared venue identifier
          <input name="venue" maxLength={64} defaultValue={activity.destinationId ?? ''} className="rounded border px-1 py-1" />
        </label>
        <label className="grid gap-1">Existing journey identifier
          <input name="journey" maxLength={64} defaultValue={activity.journeyId ?? ''} className="rounded border px-1 py-1" />
        </label>
        <label><input name="compatible" type="checkbox" defaultChecked={activity.errandCompatible} /> Allow matching</label>
        <label>
          <input name="verified" type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} />
          {' '}Verified pickup without extra vehicle travel
        </label>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button type="submit" className="rounded bg-[#103B36] px-2 py-1 text-white">Save journey</button>
      </form>
    </details>
  );
}
