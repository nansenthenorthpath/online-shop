import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '../../shared/api';
import { FieldError, required } from '../../shared/form';
import { ErrorMessage } from '../../shared/ui';
import type { Address } from '../../shared/types';

const schema = z.object({
  city: required('City').max(200),
  street: required('Street').max(300),
});
type Values = z.infer<typeof schema>;

export function AddressesPage() {
  const client = useQueryClient();
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses') });
  const refresh = () => client.invalidateQueries({ queryKey: ['addresses'] });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { city: '', street: '' },
  });
  const { errors } = form.formState;
  const add = useMutation({
    mutationFn: (values: Values) => api('/me/addresses', { method: 'POST', body: values }),
    onSuccess: () => { form.reset(); return refresh(); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/me/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  return (
    <div className="column">
      <h1>My addresses</h1>
      {addresses.isLoading && <p>Loading...</p>}
      {addresses.data?.length === 0 && <p>No saved addresses.</p>}
      <ul>
        {addresses.data?.map((a) => (
          <li key={a.id}>{a.city}, {a.street} <button className="destructive" disabled={remove.isPending} onClick={() => remove.mutate(a.id)}>Delete</button></li>
        ))}
      </ul>
      <form className="form" noValidate onSubmit={form.handleSubmit((values) => add.mutate(values))}>
        <label>City<input {...form.register('city')} /><FieldError error={errors.city} /></label>
        <label>Street<input {...form.register('street')} /><FieldError error={errors.street} /></label>
        <button className="prominent" disabled={add.isPending}>Add address</button>
      </form>
      <ErrorMessage error={addresses.error ?? add.error ?? remove.error} />
    </div>
  );
}
