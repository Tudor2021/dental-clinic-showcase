import {
  ADULT_UPPER, ADULT_LOWER, CHILD_UPPER, CHILD_LOWER, TOOTH_STATUSES, toothName,
} from '../shared/fdi';
import styles from './Odontogram.module.css';

function Tooth({ n, status, isSelected, onSelect }) {
  const s = TOOTH_STATUSES[status] || TOOTH_STATUSES.HEALTHY;
  return (
    <button
      type="button"
      className={`${styles.tooth} ${isSelected ? styles.selected : ''}`}
      style={{ background: s.bg, color: s.fg, borderColor: s.border }}
      onClick={() => onSelect?.(n)}
      title={`${n} · ${toothName(n)} · ${s.label}`}
      aria-label={`Dinte ${n}, ${toothName(n)}, ${s.label}`}
      aria-pressed={isSelected}
      data-tooth={n}
      data-status={status}
    >
      {n}
    </button>
  );
}

function Row({ row, isChild, statusByTooth, selected, onSelect }) {
  const render = (n) => (
    <Tooth key={n} n={n} status={statusByTooth[n] || 'HEALTHY'} isSelected={selected === n} onSelect={onSelect} />
  );
  return (
    <div className={`${styles.row} ${isChild ? styles.childRow : ''}`}>
      <div className={styles.halfLeft}>{row.left.map(render)}</div>
      <div className={styles.halfRight}>{row.right.map(render)}</div>
    </div>
  );
}

// Classic exam-sheet dental chart (FDI). `mode` is 'adult' | 'child' | 'both'.
// `statusByTooth` maps FDI number → status key (missing entries = HEALTHY).
export default function Odontogram({ mode = 'adult', statusByTooth = {}, selected = null, onSelect }) {
  const showAdult = mode === 'adult' || mode === 'both';
  const showChild = mode === 'child' || mode === 'both';
  const rowProps = { statusByTooth, selected, onSelect };

  return (
    <div className={styles.wrapper}>
      <div className={styles.chart} role="group" aria-label="Odontogramă">
        <div className={styles.inner}>
        <div className={styles.sideLabels}>
          <span>Dreapta pacientului</span>
          <span>Stânga pacientului</span>
        </div>
        <div className={styles.arch}>
          {showAdult && <Row row={ADULT_UPPER} {...rowProps} />}
          {showChild && <Row row={CHILD_UPPER} isChild {...rowProps} />}
        </div>
        <div className={styles.horizontal} aria-hidden="true" />
        <div className={styles.arch}>
          {showChild && <Row row={CHILD_LOWER} isChild {...rowProps} />}
          {showAdult && <Row row={ADULT_LOWER} {...rowProps} />}
        </div>
        </div>
      </div>

      <ul className={styles.legend}>
        {Object.entries(TOOTH_STATUSES).map(([key, s]) => (
          <li key={key}>
            <span className={styles.swatch} style={{ background: s.bg, borderColor: s.border }} />
            {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
