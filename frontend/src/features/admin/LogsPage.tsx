import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, query } from '../../shared/api';
import { date } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';

type PaymentRequest = { id: string; type: string; body: unknown; result: string; createdAt: string };
type Webhook = { id: string; type: string; body: string; result: string; receivedAt: string };

export function LogsPage() {
  const [kind, setKind] = useState<'payment-log' | 'webhook-log'>('webhook-log');
  const [type, setType] = useState('');
  const [result, setResult] = useState('');
  const [page, setPage] = useState(1);
  const logs = useQuery({
    queryKey: ['logs', kind, type, result, page],
    queryFn: () => api<(PaymentRequest | Webhook)[]>(`/admin/${kind}${query({ type, page, ...(kind === 'webhook-log' && { result }) })}`),
    refetchInterval: 5000,
  });
  const types = kind === 'payment-log'
    ? ['payment.create', 'payment.status', 'refund.create']
    : ['payment.succeeded', 'payment.failed', 'refund.succeeded', 'refund.failed'];

  return (
    <div className="column">
      <h1>Logs</h1>
      <div className="row">
        <label>Log
          <select value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setType(''); setResult(''); setPage(1); }}>
            <option value="webhook-log">Received webhooks</option>
            <option value="payment-log">Requests to the payment service</option>
          </select>
        </label>
        <label>Type
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All</option>
            {types.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        {kind === 'webhook-log' && (
          <label>Result (exact)
            <input placeholder="paid, duplicate, ..." value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }} />
          </label>
        )}
      </div>
      <ErrorMessage error={logs.error} />
      {logs.isLoading && <p>Loading...</p>}
      {logs.data?.length === 0 && <p>No entries.</p>}
      {logs.data && logs.data.length > 0 && (
        <table>
          <thead><tr><th>Time</th><th>Type</th><th>Result</th><th>Request body</th></tr></thead>
          <tbody>
            {logs.data.map((row) => (
              <tr key={row.id}>
                <td>{date('receivedAt' in row ? row.receivedAt : row.createdAt)}</td>
                <td>{row.type}</td>
                <td>{row.result}</td>
                <td><details><summary>Show</summary><pre>{typeof row.body === 'string' ? row.body : JSON.stringify(row.body, null, 2)}</pre></details></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button disabled={(logs.data?.length ?? 0) < 20} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
