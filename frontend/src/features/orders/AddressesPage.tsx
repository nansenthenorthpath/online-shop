import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '../../shared/api';
import { required } from '../../shared/form';
import type { Address } from '../../shared/types';
import { Button, ConfirmDialog, EmptyState, ErrorMessage, ErrorState, Icon, LoadingBlock, PageHeader, TextField, useToast } from '../../ui';

const schema = z.object({
  city: required('City').max(200),
  street: required('Street').max(300),
});
type Values = z.infer<typeof schema>;

export function AddressesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [removing, setRemoving] = useState<Address>();
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses') });
  const refresh = () => client.invalidateQueries({ queryKey: ['addresses'] });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { city: '', street: '' },
  });
  const { errors } = form.formState;
  const add = useMutation({
    mutationFn: (values: Values) => api('/me/addresses', { method: 'POST', body: values }),
    onSuccess: () => {
      form.reset();
      toast({ title: 'Address saved', tone: 'success' });
      return refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/me/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRemoving(undefined);
      toast({ title: 'Address deleted', tone: 'success' });
      return refresh();
    },
  });

  return (
    <div className="stack">
      <PageHeader title="Addresses" />
      <div className="split">
        <div className="stack">
          {addresses.isLoading && <LoadingBlock label="Loading addresses" rows={2} />}
          {addresses.error && <ErrorState error={addresses.error} onRetry={() => void addresses.refetch()} />}
          {addresses.data?.length === 0 && (
            <div className="card"><EmptyState icon="pin" title="No saved addresses" /></div>
          )}
          {addresses.data && addresses.data.length > 0 && (
            <ul className="card divided" aria-label="Saved addresses">
              {addresses.data.map((a) => (
                <li key={a.id} className="order-line">
                  <span className="cluster grow"><Icon name="pin" /><span><span className="cell-title">{a.city}</span><span className="cell-sub" style={{ display: 'block' }}>{a.street}</span></span></span>
                  <Button size="sm" variant="danger-soft" icon="trash" onClick={() => setRemoving(a)}>Delete<span className="visually-hidden"> {a.city}, {a.street}</span></Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <form className="card card-pad stack summary" noValidate onSubmit={form.handleSubmit((values) => add.mutate(values))}>
          <h2>New address</h2>
          <TextField label="City" autoComplete="address-level2" error={errors.city} {...form.register('city')} />
          <TextField label="Street and number" autoComplete="street-address" error={errors.street} {...form.register('street')} />
          <Button type="submit" variant="primary" loading={add.isPending}>Add address</Button>
          <ErrorMessage error={add.error} />
        </form>
      </div>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(undefined)}
        title="Delete this address?"
        confirmLabel="Delete address"
        destructive
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
      >
        <p>{removing?.city}, {removing?.street}</p>
        <ErrorMessage error={remove.error} />
      </ConfirmDialog>
    </div>
  );
}
