import { DISCIPLINES, DISCIPLINE_ORDER } from './competencyData';
import type { DisciplineId } from './competencyTypes';

/** Academic Units accumulated per discipline, as a radar ("spider") chart with the figures beside it. */
export const SpiderChart = ({ totals }: { totals: Record<DisciplineId, number> }) => {
  const ids = DISCIPLINE_ORDER;
  const values = ids.map((id) => totals[id] ?? 0);
  const peak = Math.max(...values, 0);
  const step = peak > 60 ? 20 : peak > 24 ? 10 : 4;
  const max = Math.max(step, Math.ceil(peak / step) * step);
  const rings = [0.25, 0.5, 0.75, 1];
  const sum = values.reduce((a, b) => a + b, 0);

  const size = 320;
  const c = size / 2;
  const r = 112;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / ids.length;
  const at = (i: number, frac: number) => [c + Math.cos(angle(i)) * r * frac, c + Math.sin(angle(i)) * r * frac];
  const shape = values.map((v, i) => at(i, v / max).join(',')).join(' ');

  return (
    <div className="spider">
      <svg viewBox={`0 0 ${size} ${size}`} className="spider__chart" role="img"
        aria-label={`Academic Units by discipline: ${ids.map((id, i) => `${DISCIPLINES[id].shortLabel} ${values[i]}`).join(', ')}`}>
        {rings.map((f) => (
          <polygon key={f} points={ids.map((_, i) => at(i, f).join(',')).join(' ')}
            fill={f === 1 ? '#ffffff' : 'none'} stroke="rgb(var(--line))" strokeWidth={f === 1 ? 1.4 : 1} strokeDasharray={f === 1 ? undefined : '3 3'} />
        ))}
        {ids.map((id, i) => {
          const [x, y] = at(i, 1);
          return <line key={id} x1={c} y1={c} x2={x} y2={y} stroke="rgb(var(--line))" strokeWidth={1} />;
        })}
        {rings.map((f) => (
          <text key={f} x={c + 4} y={c - r * f + 3} className="spider__tick">{Math.round(max * f)}</text>
        ))}
        <polygon points={shape} fill="rgb(var(--pin) / .2)" stroke="rgb(var(--pin))" strokeWidth={2.2} strokeLinejoin="round" />
        {values.map((v, i) => {
          const [x, y] = at(i, v / max);
          return <circle key={ids[i]} cx={x} cy={y} r={4.2} fill={DISCIPLINES[ids[i]].color} stroke="#fff" strokeWidth={1.6} />;
        })}
        {ids.map((id, i) => {
          const [x, y] = at(i, 1.17);
          const anchor = Math.abs(x - c) < 8 ? 'middle' : x > c ? 'start' : 'end';
          return <text key={id} x={x} y={y + 4} textAnchor={anchor} className="spider__axis">{DISCIPLINES[id].shortLabel}</text>;
        })}
      </svg>

      <ul className="spider__list">
        {ids.map((id, i) => (
          <li key={id}>
            <span className="spider__dot" style={{ backgroundColor: DISCIPLINES[id].color }} />
            <span className="spider__name"><span className="spider__long">{DISCIPLINES[id].label}</span><span className="spider__short">{DISCIPLINES[id].shortLabel}</span></span>
            <span className="spider__bar"><i style={{ width: `${max ? (values[i] / max) * 100 : 0}%`, backgroundColor: DISCIPLINES[id].color }} /></span>
            <b>{values[i]}</b><span className="spider__unit">AU</span>
          </li>
        ))}
        <li className="spider__sum"><span className="spider__name">Total</span><b>{sum}</b><span className="spider__unit">AU</span></li>
      </ul>
    </div>
  );
};
