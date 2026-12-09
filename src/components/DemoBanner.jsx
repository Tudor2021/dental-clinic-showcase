import { Link } from 'react-router-dom';
import { IS_DEMO } from '../config/demo';

export default function DemoBanner() {
  if (!IS_DEMO) return null;
  return (
    <div
      role="note"
      style={{
        background: '#fef3c7', color: '#78350f', borderBottom: '1px solid #fde68a',
        padding: '0.45rem 1rem', fontSize: '0.85rem', textAlign: 'center', lineHeight: 1.4,
      }}
    >
      <strong>Demo</strong> — toate datele sunt fictive și se resetează în fiecare noapte.{' '}
      <Link to="/login" style={{ color: '#78350f', fontWeight: 700 }}>Intră cu un cont de test →</Link>
    </div>
  );
}
