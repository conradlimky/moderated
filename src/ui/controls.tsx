/** The shared controls every tab uses. The look of each lives in src/styles/controls.css; a tab picks
 * a look (`look=`), and adds only layout classes (width, margin) of its own. */
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export { Icon, type IconName };

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export type ButtonLook = 'line' | 'pin' | 'ghost' | 'ink' | 'soft' | 'danger' | 'tape' | 'tape-pin';
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: ButtonLook; icon?: IconName; lift?: boolean };

/** A button. `type` is "button" unless given, so a button inside a form never submits by accident. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ look = 'line', icon, lift, className, children, type = 'button', ...rest }, ref) => (
  <button ref={ref} type={type} className={cx('ui-btn', `ui-btn--${look}`, lift && 'ui-btn--lift', className)} {...rest}>
    {icon && <Icon name={icon} />}{children}
  </button>
));
Button.displayName = 'Button';

/** A view switch under a tab's main button ("Commitment View", "Exam View"): pressed while that view
 * shows; pressing again goes back. */
export const ViewButton = ({ on, onChange, children, className }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode; className?: string }) => (
  <button type="button" aria-pressed={on} className={cx('ui-view', on && 'on', className)} onClick={() => onChange(!on)}>
    <Icon name="eye" />{children}
  </button>
);

/** An orange Generate block (Generate Plan, Generate Timetable): the big button, and inside it at the
 * bottom Undo (while there is something to undo) and Add criteria (or "Criteria (n)"). */
export const GenerateBlock = ({ label, onGenerate, disabled, title, onUndo, criteria, onCriteria }: {
  label: string; onGenerate: () => void; disabled?: boolean; title?: string; onUndo?: () => void; criteria: number; onCriteria: () => void;
}) => (
  <div className="ui-gen" role="group" aria-label={label}>
    <button type="button" className="ui-gen-main" onClick={onGenerate} disabled={disabled} title={title}><Icon name="wand" />{label}</button>
    <div className="ui-gen-foot">
      {onUndo && <button type="button" onClick={onUndo}>Undo</button>}
      <button type="button" aria-haspopup="dialog" onClick={onCriteria}><Icon name="plus" />{criteria ? `Criteria (${criteria})` : 'Add criteria'}</button>
    </div>
  </div>
);

const ICON_OF = { remove: 'x', close: 'x', edit: 'edit', lock: 'lock', unlock: 'unlock', show: 'eye', hide: 'eye-off' } as const satisfies Record<string, IconName>;

/** A small button that is only an icon: remove (×), edit (pencil), close, lock / unlock, show /
 * hide. `label` names it for screen readers and shows as its tooltip; `pressed` makes it a toggle. */
export const IconButton = ({ kind, label, quiet, pressed, className, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  kind: keyof typeof ICON_OF; label: string; quiet?: boolean; pressed?: boolean;
}) => (
  <button type="button" aria-label={label} title={label} aria-pressed={pressed}
    className={cx('ui-icon', `ui-icon--${kind}`, quiet && 'ui-icon--quiet', pressed && 'on', className)} {...rest}>
    <Icon name={ICON_OF[kind]} />
  </button>
);

/** An on/off switch with its label. `tone="dark"` for light backgrounds. */
export const Toggle = ({ checked, onChange, children, tone = 'light', className, inputProps }: {
  checked: boolean; onChange: (on: boolean) => void; children?: ReactNode; tone?: 'light' | 'dark'; className?: string;
  inputProps?: InputHTMLAttributes<HTMLInputElement>;
}) => (
  <label className={cx('ui-switch', tone === 'dark' && 'ui-switch--dark', className)}>
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} {...inputProps} />
    {children}
  </label>
);

export interface SegmentOption<T extends string> { id: T; label: ReactNode; title?: string }

/** Classes for a segmented choice, for a tab whose cells are its own buttons (drop targets). */
export const segClass = (look: 'box' | 'pills' | 'open' = 'box') => (look === 'box' ? 'ui-seg' : look === 'pills' ? 'ui-pills' : 'ui-pills ui-pills--open');

/** One of a few options, side by side; the chosen one is filled. */
export const Segmented = <T extends string>({ options, value, onChange, look = 'box', label, className }: {
  options: readonly SegmentOption<T>[]; value: T; onChange: (v: T) => void; look?: 'box' | 'pills' | 'open'; label: string; className?: string;
}) => (
  <div role="group" aria-label={label} className={cx(segClass(look), className)}>
    {options.map((o) => (
      <button key={o.id} type="button" aria-pressed={o.id === value} title={o.title} className={o.id === value ? 'on' : undefined}
        onClick={() => onChange(o.id)}>{o.label}</button>
    ))}
  </div>
);

/** A chosen value shown as a tag, with a remove button when `onRemove` is given. */
export const Chip = ({ children, onRemove, removeLabel = 'Remove', className }: {
  children: ReactNode; onRemove?: () => void; removeLabel?: string; className?: string;
}) => (
  <span className={cx('ui-chip', className)}>{children}
    {onRemove && <IconButton kind="remove" quiet label={removeLabel} onClick={onRemove} />}
  </span>
);

/** A chip that turns on and off (a filter, a pathway). */
export const PickChip = ({ on, done, square, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  on: boolean; done?: boolean; square?: boolean;
}) => (
  <button type="button" aria-pressed={on} className={cx('ui-pick', square && 'ui-pick--square', on && 'on', done && 'done', className)} {...rest}>{children}</button>
);

/** Classes for a text input or select (labels above fields use `ui-label`): `fieldClass()`, `fieldClass('num')` (right-aligned numbers),
 * `fieldClass('lg')` (the planner's dialogs). */
export const fieldClass = (...kinds: ('num' | 'lg')[]) => cx('ui-field', ...kinds.map((k) => `ui-field--${k}`));




/** What a list shows when it has nothing in it. `box` has a dashed border; `quiet` is plain text;
 * `row` is a dashed strip. */
export const EmptyState = ({ look = 'box', children, className }: { look?: 'box' | 'quiet' | 'row'; children: ReactNode; className?: string }) => (
  <div className={cx('ui-empty', look !== 'box' && `ui-empty--${look}`, className)}>{children}</div>
);
