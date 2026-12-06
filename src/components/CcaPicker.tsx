/** Choosing an organisation from the CCA directory: the student's residence first, then NUS-wide
 * groups; search and a category filter. A custom organisation is typed in the field instead. */
import { useState } from 'react';
import { readHomeProfile } from '@shared/host';
import { BUSINESS, categoriesOf, DIRECTORY, pickList, residenceOf, TAG_LABELS, type Cca } from '../lib/ccas';
import { Button, fieldClass } from '../ui';

export const CcaPicker = ({ onPick, onClose, list = DIRECTORY }: { onPick: (c: Cca) => void; onClose: () => void; list?: Cca[] }) => {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const residence = residenceOf(readHomeProfile());
  const shown = pickList(list, { residence, query: q, category: category || null });
  return (
    <div className="cca-pick" role="group" aria-label="CCA directory">
      <div className="cca-pick-bar">
        <input className={fieldClass()} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search groups" aria-label="Search the CCA directory" autoFocus />
        <select className={fieldClass()} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          <option value={BUSINESS}>{BUSINESS}</option>
          {categoriesOf(list).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <Button look="ghost" onClick={onClose}>Close</Button>
      </div>
      {!list.length ? <p className="cm-note">The CCA directory is empty. Type the organisation instead.</p>
        : !shown.length ? <p className="cm-note">No group matches. Type the organisation instead.</p> : (
          <ul className="cca-pick-list" role="listbox" aria-label="Groups">
            {shown.slice(0, 60).map((c) => (
              <li key={c.id} role="option" aria-selected={false}>
                <button type="button" onClick={() => onPick(c)}>
                  <b>{c.name}</b>
                  <small>{[c.residence === residence && c.residenceName ? `Your residence: ${c.residenceName}` : c.residenceName, ...c.categories, ...c.tags.map((t) => TAG_LABELS[t])].filter(Boolean).join(' · ')}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      {shown.length > 60 && <p className="cm-note">Showing 60 of {shown.length}. Search to narrow it down.</p>}
    </div>
  );
};
