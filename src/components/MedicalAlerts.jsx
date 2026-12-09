import { AlertTriangle } from 'lucide-react';
import styles from './MedicalAlerts.module.css';

// Medical risks (allergies, anticoagulant, cardiac…) as chips.
//  - variant 'banner': full-width block in the patient file / tooth modal
//  - variant 'inline': small chips next to a name in lists
//  - variant 'icon':   just a ⚠ with the list in the tooltip (tight grids)
export default function MedicalAlerts({ alerts = [], variant = 'inline' }) {
  if (!alerts.length) return null;
  const danger = alerts.some((a) => a.level === 'danger');
  const summary = alerts.map((a) => a.label).join(' · ');

  if (variant === 'icon') {
    return (
      <span className={`${styles.icon} ${danger ? styles.dangerIcon : styles.warningIcon}`} title={summary} aria-label={`Atenție: ${summary}`}>
        <AlertTriangle size={14} />
      </span>
    );
  }

  return (
    <div className={variant === 'banner' ? `${styles.banner} ${danger ? styles.bannerDanger : styles.bannerWarning}` : styles.inline} role={variant === 'banner' ? 'alert' : undefined}>
      {variant === 'banner' && <AlertTriangle size={20} className={styles.bannerIcon} />}
      <ul className={styles.list}>
        {alerts.map((a) => (
          <li key={a.key} className={a.level === 'danger' ? styles.danger : styles.warning}>{a.label}</li>
        ))}
      </ul>
    </div>
  );
}
