import { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';

import { api } from '../../../../convex/_generated/api.js';
import type { Doc } from '../../../../convex/_generated/dataModel.js';
import { formatRunLabel } from '../lib/formatSourceCriteria.js';
import { formatHumanizedTime } from '../lib/time.js';
import { WorkerRunDialog, type WorkerRunDialogTarget } from './WorkerRunDialog.js';

type PresetRow = Doc<'run_presets'>;

/**
 * Displays saved quick run presets as clickable chips. Clicking a chip queues
 * a one-time run immediately (same as schedules.create with kind 'once').
 */
export function QuickRunPanel() {
  const presets = useQuery(api.runPresets.list, {}) as PresetRow[] | undefined;
  const sources = useQuery(api.sources.list, {}) ?? [];
  const evaluators = useQuery(api.evaluators.list, { limit: 100 }) ?? [];

  const runNow = useMutation(api.runPresets.runNow);
  const removePreset = useMutation(api.runPresets.remove);

  const [message, setMessage] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogTarget, setDialogTarget] = useState<WorkerRunDialogTarget>(null);

  const displayNameBySource = useMemo(
    () => new Map(sources.map((row) => [row.source, row.displayName])),
    [sources]
  );
  const evaluatorNameById = useMemo(
    () => new Map(evaluators.map((row) => [row._id, row.name])),
    [evaluators]
  );

  const onRun = async (preset: PresetRow) => {
    setBusyKey(preset._id);
    setMessage('');
    try {
      await runNow({ id: preset._id });
      setMessage(`Quick run "${preset.name}" queued.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Quick run failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const onEdit = (preset: PresetRow) => {
    setDialogTarget({ type: 'preset', row: preset });
    setDialogOpen(true);
  };

  const onDelete = async (preset: PresetRow) => {
    if (!window.confirm(`Delete quick run "${preset.name}"?`)) {
      return;
    }
    setBusyKey(preset._id);
    try {
      await removePreset({ id: preset._id });
      setMessage('Quick run deleted.');
    } finally {
      setBusyKey(null);
    }
  };

  // Don't render the panel at all while loading
  if (presets === undefined) {
    return null;
  }

  return (
    <section className='panel'>
      <div className='panel-heading'>
        <h2>Quick runs</h2>
      </div>
      <p className='panel-subtitle tight'>
        One-click run presets. Save from &quot;Add run&quot; below using &quot;Save as quick run&quot;.
      </p>
      {message ? <p className='status-text'>{message}</p> : null}

      <WorkerRunDialog
        open={dialogOpen}
        target={dialogTarget}
        onClose={() => setDialogOpen(false)}
        onSaved={(text) => setMessage(text)}
      />

      {presets.length === 0 ? (
        <p className='field-hint'>
          No quick runs yet — use &quot;Add run&quot; below and choose &quot;Save as quick run&quot;.
        </p>
      ) : (
        <div className='quick-run-list'>
          {presets.map((preset) => {
            const label = formatRunLabel({
              source: preset.source,
              displayName: displayNameBySource.get(preset.source),
              sourceCriteria: preset.sourceCriteria,
              schedule: { kind: 'once' },
            });
            const evaluatorName = preset.evaluatorId
              ? evaluatorNameById.get(preset.evaluatorId) ?? null
              : null;
            return (
              <div key={preset._id} className='quick-run-chip'>
                <button
                  type='button'
                  className='quick-run-chip-main'
                  onClick={() => void onRun(preset)}
                  disabled={busyKey !== null}
                  title='Click to queue this run'
                >
                  <span className='quick-run-chip-name'>{preset.name}</span>
                  <span className='quick-run-chip-summary'>{label}</span>
                  {evaluatorName ? (
                    <span className='quick-run-chip-meta'>Evaluator: {evaluatorName}</span>
                  ) : null}
                  {preset.lastRunAt ? (
                    <span className='quick-run-chip-meta'>
                      Last run: {formatHumanizedTime(preset.lastRunAt)}
                    </span>
                  ) : null}
                </button>
                <div className='quick-run-chip-actions'>
                  <button
                    type='button'
                    onClick={() => onEdit(preset)}
                    disabled={busyKey !== null}
                  >
                    Edit
                  </button>
                  <button
                    type='button'
                    className='btn-danger'
                    onClick={() => void onDelete(preset)}
                    disabled={busyKey !== null}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
