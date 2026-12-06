import { Dialog } from './Dialog';
import type { SharePayload } from '@shared/share';

interface Props {
  payload: SharePayload;
  /** Human-readable major label, or null when the major is unknown to this build. */
  majorLabel: string | null;
  onConfirm: () => void;
  onReview: () => void;
  onCancel: () => void;
}

export const ImportModal = ({ payload, majorLabel, onConfirm, onReview, onCancel }: Props) => {
  const moduleCount = payload.plan.semesters.reduce((sum, s) => sum + s.modules.length, 0);
  const waivedCount = payload.plan.waivedModules.length;
  const name = payload.profile.name?.trim() || 'A student';
  const unknownMajor = majorLabel === null;

  return (
    <Dialog size="md" title="Import shared plan" onClose={onCancel}
      actions={unknownMajor ? [{ label: 'Close', onClick: onCancel }] : [
        { label: 'Cancel', onClick: onCancel },
        { label: 'Open in review', onClick: onReview },
        { label: 'Import plan', onClick: onConfirm, variant: 'primary' },
      ]}>
      {unknownMajor ? (
        <p className="text-sm text-muted">
          This link is for a major that isn&apos;t available in this app, so it can&apos;t be imported.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">
            Import <span className="font-medium text-ink">{name}</span>&apos;s plan for{' '}
            <span className="font-medium text-ink">{majorLabel}</span>?
          </p>
          <ul className="mt-4 flex flex-col gap-1 text-sm text-muted">
            <li>{moduleCount} planned {moduleCount === 1 ? 'module' : 'modules'}</li>
            <li>{waivedCount} waived {waivedCount === 1 ? 'module' : 'modules'}</li>
            {payload.profile.matricNumber?.trim() && <li>Matric number {payload.profile.matricNumber.trim()}</li>}
          </ul>
          <p className="mt-4 text-xs text-muted">
            Importing replaces your current {majorLabel} plan and profile. Review mode opens a temporary editable copy instead.
          </p>
        </>
      )}
    </Dialog>
  );
};
