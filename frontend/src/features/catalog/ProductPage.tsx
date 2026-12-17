import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../shared/api';
import { attributes, money } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';
import type { Product } from '../../shared/types';
import { addToCart } from '../cart/cart.api';

export function ProductPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const product = useQuery({ queryKey: ['product', id], queryFn: () => api<Product>(`/products/${id}`) });
  const [selected, setSelected] = useState<string>();
  const [quantity, setQuantity] = useState(1);
  const add = useMutation({
    mutationFn: (variantId: string) => addToCart(variantId, quantity),
    onSuccess: () => client.invalidateQueries({ queryKey: ['cart'] }),
  });

  if (product.isLoading) return <p>Loading...</p>;
  if (!product.data) return <ErrorMessage error={product.error} />;
  const { data } = product;
  const variant = data.variants.find((v) => v.id === selected) ?? data.variants.find((v) => v.stock > 0);

  return (
    <div className="column">
      <h1>{data.name}</h1>
      {data.photoUrl && <div><img src={data.photoUrl} alt={data.name} width={240} /></div>}
      <div>Category: {data.category.name}</div>
      <div>{data.description}</div>
      <fieldset className="form">
        <legend>Variants</legend>
        {data.variants.map((v) => (
          <div className="row" key={v.id}>
            <input type="radio" name="variant" disabled={v.stock === 0} checked={variant?.id === v.id} onChange={() => { setSelected(v.id); add.reset(); }} />
            <span>
              {v.sku} {attributes(v.attributes)} | {money(v.price)}
              {v.oldPrice !== null && <> <s>{money(v.oldPrice)}</s></>} | {v.stock > 0 ? `${v.stock} left` : 'out of stock'}
            </span>
          </div>
        ))}
        {data.variants.length === 0 && <p>This product has no variants.</p>}
      </fieldset>
      {variant && variant.stock > 0 ? (
        <form className="row" onSubmit={(e) => { e.preventDefault(); add.mutate(variant.id); }}>
          <input type="number" min={1} max={variant.stock} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
          <button className="prominent" disabled={add.isPending}>Add to cart</button>
        </form>
      ) : (
        <p>Not available right now.</p>
      )}
      {add.isSuccess && <p>Added. <Link to="/cart">Go to the cart</Link></p>}
      <ErrorMessage error={add.error} />
    </div>
  );
}
