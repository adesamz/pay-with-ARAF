import type { TrackerStage } from '@/lib/types';

/** Same order and labels as TRACKER_STAGES in @araf/business-rules (the API decides the current stage). */
const STAGES: ReadonlyArray<{ stage: TrackerStage; label: string }> = [
  { stage: 'SUBMITTED', label: 'Submitted' },
  { stage: 'PENDING_APPROVAL', label: 'Yet to be approved' },
  { stage: 'APPROVED', label: 'Approved' },
  { stage: 'REJECTED', label: 'Rejected' },
  { stage: 'FAILED', label: 'Failed' },
];

/**
 * Five-stage approval tracker. The stage the application is at is shown in green and bold; the others stay muted.
 * Approved, Rejected and Failed are alternative outcomes, so only one of them is ever current.
 */
export function ApprovalTracker({ current }: { current: TrackerStage | null }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-5" aria-label="Application status">
      {STAGES.map(({ stage, label }) => {
        const active = stage === current;
        return (
          <li
            key={stage}
            aria-current={active ? 'step' : undefined}
            className={
              active
                ? 'flex items-center gap-2 rounded-md border-2 border-success bg-success-soft px-3 py-2.5 text-sm font-bold text-success'
                : 'flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2.5 text-sm font-normal text-muted'
            }
          >
            <span
              aria-hidden="true"
              className={active ? 'inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-success text-xs text-white' : 'inline-block h-2.5 w-2.5 flex-none rounded-full border border-border-strong'}
            >
              {active ? '✓' : null}
            </span>
            <span>{label}</span>
            {active && <span className="sr-only">(current stage)</span>}
          </li>
        );
      })}
    </ol>
  );
}
