import { Button } from './Button';
import { Icon } from './Icon';

export function Pager({ page, limit, total, onChange }: { page: number; limit: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <nav className="cluster-between" aria-label="Pagination">
      <Button icon="chevronLeft" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</Button>
      <span className="muted num" aria-live="polite">Page {page} of {pages} · {total} total</span>
      <Button disabled={page >= pages} onClick={() => onChange(page + 1)}>Next<span className="visually-hidden"> page</span><Icon name="chevronRight" /></Button>
    </nav>
  );
}
