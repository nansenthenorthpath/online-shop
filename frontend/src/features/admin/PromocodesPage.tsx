import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../shared/api';
import { date, money, moneyInput, parseMoney } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';
import type { Category, Promocode } from '../../shared/types';

function localInput(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function initial(p?: Promocode) {
  return {
    code: p?.code ?? '',
    type: p?.type ?? ('PERCENT' as Promocode['type']),
    value: p ? (p.type === 'FIXED' ? moneyInput(p.value) : String(p.value)) : '10',
    minOrderAmount: moneyInput(p?.minOrderAmount ?? 0),
    startsAt: localInput(p ? new Date(p.startsAt) : new Date(Date.now() - 3_600_000)),
    endsAt: localInput(p ? new Date(p.endsAt) : new Date(Date.now() + 30 * 86_400_000)),
    totalLimit: String(p?.totalLimit ?? 100),
    perCustomerLimit: String(p?.perCustomerLimit ?? 1),
    categories: p?.categories.map((c) => c.category.name) ?? [],
  };
}

function PromocodeForm({ promocode, onDone }: { promocode?: Promocode; onDone: () => void }) {
  const [form, setForm] = useState(() => initial(promocode));
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const save = useMutation({
    mutationFn: () => api(promocode ? `/admin/promocodes/${promocode.id}` : '/admin/promocodes', {
      method: promocode ? 'PATCH' : 'POST',
      body: {
        ...form,
        value: form.type === 'FIXED' ? parseMoney(form.value) : Number(form.value),
        minOrderAmount: parseMoney(form.minOrderAmount),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        totalLimit: Number(form.totalLimit),
        perCustomerLimit: Number(form.perCustomerLimit),
      },
    }),
    onSuccess: () => { if (!promocode) setForm(initial()); onDone(); },
  });

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <label>Code<input required value={form.code} onChange={(e) => set({ code: e.target.value })} /></label>
      <label>Type
        <select value={form.type} onChange={(e) => set({ type: e.target.value as Promocode['type'] })}>
          <option value="PERCENT">Percent</option>
          <option value="FIXED">Fixed amount</option>
        </select>
      </label>
      <label>{form.type === 'FIXED' ? 'Value, UAH' : 'Value, %'}<input required value={form.value} onChange={(e) => set({ value: e.target.value })} /></label>
      <label>Minimum order amount, UAH<input required value={form.minOrderAmount} onChange={(e) => set({ minOrderAmount: e.target.value })} /></label>
      <label>Starts<input required type="datetime-local" value={form.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></label>
      <label>Ends<input required type="datetime-local" value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></label>
      <label>Total uses allowed<input required type="number" min={0} value={form.totalLimit} onChange={(e) => set({ totalLimit: e.target.value })} /></label>
      <label>Uses per buyer<input required type="number" min={1} value={form.perCustomerLimit} onChange={(e) => set({ perCustomerLimit: e.target.value })} /></label>
      <label>Categories (none selected = all)
        <select multiple value={form.categories} onChange={(e) => set({ categories: [...e.target.selectedOptions].map((o) => o.value) })}>
          {categories.data?.map((c) => <option key={c.id}>{c.name}</option>)}
        </select>
      </label>
      {form.categories.length > 0 && <div><button type="button" onClick={() => set({ categories: [] })}>Clear categories</button></div>}
      <div className="row"><button className="prominent" disabled={save.isPending}>{promocode ? 'Save promocode' : 'Create promocode'}</button>{save.isSuccess && <span>Saved</span>}</div>
      <ErrorMessage error={save.error} />
    </form>
  );
}

export function PromocodesPage() {
  const client = useQueryClient();
  const promocodes = useQuery({ queryKey: ['promocodes'], queryFn: () => api<Promocode[]>('/admin/promocodes') });
  const refresh = () => void client.invalidateQueries({ queryKey: ['promocodes'] });

  return (
    <div className="column">
      <h1>Promocodes</h1>
      <details>
        <summary>Create a promocode</summary>
        <PromocodeForm onDone={refresh} />
      </details>
      {promocodes.isLoading && <p>Loading...</p>}
      <ErrorMessage error={promocodes.error} />
      {promocodes.data?.length === 0 && <p>No promocodes.</p>}
      {promocodes.data?.map((p) => (
        <details key={p.id}>
          <summary>
            {p.code}: {p.type === 'FIXED' ? money(p.value) : `${p.value}%`}, used {p.usedCount} of {p.totalLimit}, until {date(p.endsAt)}
          </summary>
          <PromocodeForm promocode={p} onDone={refresh} />
        </details>
      ))}
    </div>
  );
}
