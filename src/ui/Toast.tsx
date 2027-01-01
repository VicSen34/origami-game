import { useEffect } from 'preact/hooks';
import { FOLD_INPUT } from '../data/interaction';
import { t } from '../i18n';
import { toast } from './store';

/** Feedback line above the toolbar; fades after a moment. Announced to screen readers. */
export function Toast() {
  const current = toast.value;
  useEffect(() => {
    if (!current) return;
    const id = current.id;
    const timer = setTimeout(() => {
      if (toast.value?.id === id) toast.value = null;
    }, FOLD_INPUT.toastMs);
    return () => clearTimeout(timer);
  }, [current?.id]);
  return (
    <div class="toast" role="status" aria-live="polite">
      {current && <span key={current.id}>{t(current.key)}</span>}
    </div>
  );
}
