import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { integer, money as moneyField, required } from '../../shared/form';
import { api } from '../../shared/api';
import { date, money, moneyInput } from '../../shared/format';
import { Badge, Button, Drawer, EmptyState, ErrorMessage, ErrorState, Icon, LoadingBlock, PageHeader, Progress, SelectField, TextField, useToast } from '../../ui';
import type { Category, Promocode } from '../../shared/types';

const schema = z
  .object({
    code: required('Code').max(64),
    type: z.enum(['PERCENT', 'FIXED']),
    value: z.string(),
    minOrderAmount: moneyField,
    startsAt: required('Start'),
    endsAt: required('End'),
    totalLimit: integer('Total uses', 0),
    perCustomerLimit: integer('Uses per buyer', 1),
    categories: z.array(z.string()),
  })
  .transform((values, ctx) => {
    const parsed = (values.type === 'FIXED' ? moneyField : integer('Value', 1)).safeParse(values.value);
    if (!parsed.success || parsed.data < 1 || (values.type === 'PERCENT' && parsed.data > 100)) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: values.type === 'FIXED' ? 'Enter an amount above 0, like 123.45' : 'Enter a whole percent from 1 to 100',
      });
      return z.NEVER;
    }
    if (new Date(values.endsAt) <= new Date(values.startsAt)) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'End must be after the start' });
      return z.NEVER;
    }
    return {
      ...values,
      value: parsed.data,
      startsAt: new Date(values.startsAt).toISOString(),
      endsAt: new Date(values.endsAt).toISOString(),
    };
  });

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
  const toast = useToast();
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: initial(promocode),
  });
  const { errors } = form.formState;
  const [type, selected] = useWatch({ control: form.control, name: ['type', 'categories'] });
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const save = useMutation({
    mutationFn: (body: z.output<typeof schema>) => api(promocode ? `/admin/promocodes/${promocode.id}` : '/admin/promocodes', {
      method: promocode ? 'PATCH' : 'POST',
      body,
    }),
    onSuccess: () => {
      toast({ title: promocode ? 'Promocode saved' : 'Promocode created', tone: 'success' });
      if (!promocode) form.reset(initial());
      onDone();
    },
  });
  const toggle = (name: string) =>
    form.setValue('categories', selected.includes(name) ? selected.filter((c) => c !== name) : [...selected, name], { shouldDirty: true });

  return (
    <form className="stack" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
      <TextField label="Code" error={errors.code} {...form.register('code')} />
      <div className="form-grid">
        <SelectField label="Type" {...form.register('type')}>
          <option value="PERCENT">Percent</option>
          <option value="FIXED">Fixed amount</option>
        </SelectField>
        <TextField label={type === 'FIXED' ? 'Value, UAH' : 'Value, %'} inputMode="decimal" error={errors.value} {...form.register('value')} />
      </div>
      <TextField label="Minimum order amount, UAH" inputMode="decimal" error={errors.minOrderAmount} {...form.register('minOrderAmount')} />
      <div className="form-grid">
        <TextField label="Starts" type="datetime-local" error={errors.startsAt} {...form.register('startsAt')} />
        <TextField label="Ends" type="datetime-local" error={errors.endsAt} {...form.register('endsAt')} />
        <TextField label="Total uses allowed" type="number" min={0} error={errors.totalLimit} {...form.register('totalLimit')} />
        <TextField label="Uses per buyer" type="number" min={1} error={errors.perCustomerLimit} {...form.register('perCustomerLimit')} />
      </div>
      <fieldset className="fieldset-reset stack-sm">
        <legend className="field-label">Categories <span className="muted" style={{ fontWeight: 400 }}>(none selected = all)</span></legend>
        <div className="chip-select">
          {categories.data?.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={selected.includes(c.name)} onClick={() => toggle(c.name)}>{c.name}</button>
          ))}
          {selected.length > 0 && <Button size="sm" variant="plain" onClick={() => form.setValue('categories', [], { shouldDirty: true })}>Clear categories</Button>}
        </div>
      </fieldset>
      <div><Button type="submit" variant="primary" loading={save.isPending}>{promocode ? 'Save promocode' : 'Create promocode'}</Button></div>
      <ErrorMessage error={save.error} />
    </form>
  );
}

function state(p: Promocode) {
  const now = Date.now();
  if (new Date(p.startsAt).getTime() > now) return <Badge tone="info">Scheduled</Badge>;
  if (new Date(p.endsAt).getTime() < now) return <Badge tone="neutral">Ended</Badge>;
  if (p.usedCount >= p.totalLimit) return <Badge tone="warning">Used up</Badge>;
  return <Badge tone="success">Active</Badge>;
}

export function PromocodesPage() {
  const client = useQueryClient();
  const [editing, setEditing] = useState<string>();
  const [creating, setCreating] = useState(false);
  const promocodes = useQuery({ queryKey: ['promocodes'], queryFn: () => api<Promocode[]>('/admin/promocodes') });
  const refresh = () => void client.invalidateQueries({ queryKey: ['promocodes'] });
  const current = promocodes.data?.find((p) => p.id === editing);

  return (
    <div className="stack">
      <PageHeader title="Promocodes" actions={<Button variant="primary" icon="plus" onClick={() => setCreating(true)}>New promocode</Button>} />
      {promocodes.isLoading && <LoadingBlock label="Loading promocodes" />}
      {promocodes.error && <ErrorState error={promocodes.error} onRetry={() => void promocodes.refetch()} />}
      {promocodes.data?.length === 0 && <div className="card"><EmptyState icon="percent" title="No promocodes yet" actions={<Button variant="primary" onClick={() => setCreating(true)}>Create the first one</Button>} /></div>}
      {promocodes.data && promocodes.data.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="table table-hover">
              <thead><tr><th>Code</th><th>Discount</th><th>Usage</th><th>Valid until</th><th>Status</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {promocodes.data.map((p) => (
                  <tr key={p.id}>
                    <td><span className="cluster" style={{ flexWrap: 'nowrap' }}><Icon name="tag" /><span className="cell-title">{p.code}</span></span></td>
                    <td>{p.type === 'FIXED' ? money(p.value) : `${p.value}%`}</td>
                    <td>
                      <div className="small num">{p.usedCount} of {p.totalLimit}</div>
                      <Progress label={`${p.code} usage`} value={p.usedCount} max={Math.max(1, p.totalLimit)} tone={p.usedCount >= p.totalLimit ? 'warning' : undefined} />
                    </td>
                    <td>{date(p.endsAt)}</td>
                    <td>{state(p)}</td>
                    <td className="actions"><Button size="sm" icon="edit" onClick={() => setEditing(p.id)}>Edit<span className="visually-hidden"> {p.code}</span></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Drawer open={!!current} onClose={() => setEditing(undefined)} title={current ? `Edit ${current.code}` : 'Edit promocode'}>
        {current && <PromocodeForm key={current.id} promocode={current} onDone={refresh} />}
      </Drawer>
      <Drawer open={creating} onClose={() => setCreating(false)} title="New promocode">
        <PromocodeForm onDone={() => { setCreating(false); refresh(); }} />
      </Drawer>
    </div>
  );
}
