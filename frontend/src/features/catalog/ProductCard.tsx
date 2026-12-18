import { Link } from 'react-router';
import { money } from '../../shared/format';
import type { Product } from '../../shared/types';
import { Badge, Button, Icon, ProductImage } from '../../ui';
import { useAddToCart } from '../cart/cart.api';
import { useCompare } from './compare';

export function ProductCard({ product }: { product: Product }) {
  const add = useAddToCart();
  const compare = useCompare();
  const prices = product.variants.map((v) => v.price);
  const inStock = product.variants.some((v) => v.stock > 0);
  const single = product.variants.length === 1 && inStock ? product.variants[0] : undefined;
  const onSale = product.variants.some((v) => v.oldPrice !== null && v.oldPrice > v.price);
  const label = `Compare ${product.name}`;

  return (
    <li className="card card-interactive product-card">
      <div className="badges">
        {onSale && <Badge tone="danger" plain>Sale</Badge>}
        {!inStock && <Badge tone="neutral" plain>Out of stock</Badge>}
      </div>
      <button type="button" className="compare-btn" aria-pressed={compare.has(product.id)} aria-label={label} title={compare.has(product.id) ? 'Remove from comparison' : 'Compare'} onClick={() => compare.toggle(product.id)}>
        <Icon name={compare.has(product.id) ? 'check' : 'compare'} />
      </button>
      <ProductImage src={product.photoUrl} name={product.name} />
      <div className="product-card-body">
        <span className="category">{product.category.name}</span>
        <h3><Link className="product-card-link" to={`/products/${product.id}`}>{product.name}</Link></h3>
        <span className="price">{prices.length === 0 ? 'Not available' : prices.length > 1 && Math.min(...prices) !== Math.max(...prices) ? `from ${money(Math.min(...prices))}` : money(prices[0])}</span>
      </div>
      <div className="product-card-foot">
        {single ? (
          <Button size="sm" variant="tinted" icon="plus" loading={add.isPending && add.variables?.variantId === single.id} onClick={() => add.mutate({ variantId: single.id, quantity: 1 })}>
            Add<span className="visually-hidden"> {product.name} to cart</span>
          </Button>
        ) : (
          <Link className="btn btn-sm btn-tinted" to={`/products/${product.id}`}>{inStock ? 'Choose options' : 'Details'}</Link>
        )}
      </div>
    </li>
  );
}
