import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { FieldError, integer, money as moneyField, required } from '../../shared/form';
import { api } from '../../shared/api';
import { date, money, moneyInput } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';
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
    onSuccess: () => { if (!promocode) form.reset(initial()); onDone(); },
  });

  return (
    <form className="form" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
      <label>Code<input {...form.register('code')} /><FieldError error={errors.code} /></label>
      <label>Type
        <select {...form.register('type')}>
          <option value="PERCENT">Percent</option>
          <option value="FIXED">Fixed amount</option>
        </select>
      </label>
      <label>{type === 'FIXED' ? 'Value, UAH' : 'Value, %'}<input {...form.register('value')} /><FieldError error={errors.value} /></label>
      <label>Minimum order amount, UAH<input {...form.register('minOrderAmount')} /><FieldError error={errors.minOrderAmount} /></label>
      <label>Starts<input type="datetime-local" {...form.register('startsAt')} /><FieldError error={errors.startsAt} /></label>
      <label>Ends<input type="datetime-local" {...form.register('endsAt')} /><FieldError error={errors.endsAt} /></label>
      <label>Total uses allowed<input type="number" min={0} {...form.register('totalLimit')} /><FieldError error={errors.totalLimit} /></label>
      <label>Uses per buyer<input type="number" min={1} {...form.register('perCustomerLimit')} /><FieldError error={errors.perCustomerLimit} /></label>
      <label>Categories (none selected = all)
        <select multiple key={categories.data ? 'loaded' : 'loading'} {...form.register('categories')}>
          {categories.data?.map((c) => <option key={c.id}>{c.name}</option>)}
        </select>
      </label>
      {selected.length > 0 && <div><button type="button" onClick={() => form.setValue('categories', [])}>Clear categories</button></div>}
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
