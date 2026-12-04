import { Link } from 'react-router-dom';
import { ProductImage } from './ProductImage';
import { formatPeso } from '../utils/currency';

export function ProductCard({ product }) {
  const totalStock = Number(product.total_stock ?? 0);
  const colors = product.available_colors || [];

  return (
    <Link to={`/products/${product.slug}`} className="product-card">
      <div className="product-media">
        <ProductImage
          src={product.primary_image}
          alt={product.name}
          label={product.category_name || 'C&Y GARMENT'}
        />
        {totalStock <= 0 ? (
          <span className="product-badge sold-out">Sold Out</span>
        ) : product.fit_type ? (
          <span className="product-badge">{product.fit_type}</span>
        ) : null}
      </div>

      <div className="product-meta">
        <div>
          <h3 className="product-title">{product.name}</h3>
          <div className="eyebrow product-category">
            {product.category_name || 'Apparel'}
          </div>
        </div>
        <span className="product-price">{formatPeso(product.base_price)}</span>
      </div>

      {colors.length > 0 && (
        <div className="swatch-row">
          {colors.map((c) => (
            <span
              key={c.name}
              className="swatch-dot"
              title={c.name}
              style={{ backgroundColor: c.hex || '#1c1c1c' }}
            />
          ))}
          {product.available_sizes?.length > 0 && (
            <span className="eyebrow swatch-sizes">
              {product.available_sizes.join(' / ')}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}
