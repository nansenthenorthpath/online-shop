import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, query } from '../../shared/api';
import { date } from '../../shared/format';
import type { PaymentLog, WebhookLog } from '../../shared/types';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader, SelectField, Tabs, TextField } from '../../ui';

type Kind = 'payment-log' | 'webhook-log';

export function LogsPage() {
  const [kind, setKind] = useState<Kind>('webhook-log');
  const [type, setType] = useState('');
  const [result, setResult] = useState('');
  const [page, setPage] = useState(1);
  const logs = useQuery({
    queryKey: ['logs', kind, type, result, page],
    queryFn: () => api<(PaymentLog | WebhookLog)[]>(`/admin/${kind}${query({ type, page, ...(kind === 'webhook-log' && { result }) })}`),
    refetchInterval: 5000,
    placeholderData: (previous) => previous,
  });
  const types = kind === 'payment-log'
    ? ['payment.create', 'payment.status', 'refund.create']
    : ['payment.succeeded', 'payment.failed', 'refund.succeeded', 'refund.failed'];

  return (
    <div className="stack">
      <PageHeader title="Logs" />
      <Tabs
        label="Log"
        variant="segmented"
        value={kind}
        items={[{ value: 'webhook-log', label: 'Received webhooks' }, { value: 'payment-log', label: 'Requests to the payment service' }]}
        onChange={(next) => { setKind(next); setType(''); setResult(''); setPage(1); }}
      />
      <div className="card card-pad filter-grid">
        <SelectField label="Type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">All</option>
          {types.map((t) => <option key={t}>{t}</option>)}
        </SelectField>
        {kind === 'webhook-log' && (
          <TextField label="Result" hint="Exact match" placeholder="paid, duplicate, ..." value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }} />
        )}
      </div>
      {logs.isLoading && <LoadingBlock label="Loading logs" />}
      {logs.error && !logs.data && <ErrorState error={logs.error} onRetry={() => void logs.refetch()} />}
      {logs.data?.length === 0 && <div className="card"><EmptyState icon="logs" title="No entries" /></div>}
      {logs.data && logs.data.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="table table-hover">
              <thead><tr><th>Time</th><th>Type</th><th>Result</th><th>Request body</th></tr></thead>
              <tbody>
                {logs.data.map((row) => (
                  <tr key={row.id}>
                    <td>{date('receivedAt' in row ? row.receivedAt : row.createdAt)}</td>
                    <td><code>{row.type}</code></td>
                    <td>{row.result}</td>
                    <td>
                      <details>
                        <summary className="btn btn-sm btn-tinted">Show</summary>
                        <pre className="log-body">{typeof row.body === 'string' ? row.body : JSON.stringify(row.body, null, 2)}</pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <nav className="cluster-between" aria-label="Pagination">
        <Button icon="chevronLeft" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span className="muted">Page {page}</span>
        <Button disabled={(logs.data?.length ?? 0) < 20} onClick={() => setPage(page + 1)}>Next</Button>
      </nav>
    </div>
  );
}
