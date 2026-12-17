import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../shared/api';
import { ErrorMessage } from '../../shared/ui';
import type { Address } from '../../shared/types';

export function AddressesPage() {
  const client = useQueryClient();
  const [city, setCity] = useState('');
  const [street, setStreet] = useState('');
  const addresses = useQuery({ queryKey: ['addresses'], queryFn: () => api<Address[]>('/me/addresses') });
  const refresh = () => client.invalidateQueries({ queryKey: ['addresses'] });
  const add = useMutation({
    mutationFn: () => api('/me/addresses', { method: 'POST', body: { city, street } }),
    onSuccess: () => { setCity(''); setStreet(''); return refresh(); },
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
      <form className="form" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <label>City<input required value={city} onChange={(e) => setCity(e.target.value)} /></label>
        <label>Street<input required value={street} onChange={(e) => setStreet(e.target.value)} /></label>
        <button className="prominent" disabled={add.isPending}>Add address</button>
      </form>
      <ErrorMessage error={addresses.error ?? add.error ?? remove.error} />
    </div>
  );
}
