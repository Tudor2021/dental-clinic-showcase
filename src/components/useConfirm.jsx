import { useCallback, useRef, useState } from 'react';
import Modal from './Modal';

// Replaces window.confirm (tiny text, and on Romanian Android its "Anulați"
// button means "don't do it", which confuses people cancelling appointments).
//
//   const [confirm, confirmDialog] = useConfirm();
//   if (await confirm({ title, message, confirmLabel: 'Yes, cancel it', cancelLabel: 'No, keep it', danger: true })) …
//   return <>…{confirmDialog}</>;
export default function useConfirm() {
  const [options, setOptions] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setOptions(opts);
  }), []);

  const finish = (value) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const dialog = options ? (
    <Modal isOpen onClose={() => finish(false)} title={options.title || 'Please confirm'}>
      <p style={{ margin: '0 0 1.25rem', fontSize: '1.05rem', lineHeight: 1.5 }}>{options.message}</p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-outline" onClick={() => finish(false)}>
          {options.cancelLabel || 'No, go back'}
        </button>
        <button type="button" className={`btn ${options.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => finish(true)} autoFocus>
          {options.confirmLabel || 'Yes'}
        </button>
      </div>
    </Modal>
  ) : null;

  return [confirm, dialog];
}
