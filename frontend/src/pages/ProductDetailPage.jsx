import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useStore } from '../context/StoreContext';
import { ProductImage } from '../components/ProductImage';
import { formatPeso } from '../utils/currency';

export function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, addToCart, showToast, confirm } = useStore();

  const [product, setProduct] = useState(null);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setQuantity(1);
    setActiveImageIdx(0);

    apiRequest(`/api/products/${slug}`)
      .then((data) => {
        if (cancelled) return;
        const prod = data.product;
        setProduct(prod);
        const variants = prod?.variants || [];
        if (variants.length > 0) {
          const firstInStock = variants.find((v) => Number(v.stock_qty) > 0) || variants[0];
          setSelectedColor(firstInStock.color_name);
          setSelectedSize(firstInStock.size);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const colors = useMemo(() => {
    if (!product?.variants) return [];
    const seen = new Map();
    for (const v of product.variants) {
      if (!seen.has(v.color_name)) {
        seen.set(v.color_name, v.color_hex || '#1c1c1c');
      }
    }
    return Array.from(seen.entries()).map(([name, hex]) => ({ name, hex }));
  }, [product]);

  const sizesForColor = useMemo(() => {
    if (!product?.variants) return [];
    return product.variants.filter((v) => v.color_name === selectedColor);
  }, [product, selectedColor]);

  const selectedVariant = useMemo(() => {
    return sizesForColor.find((v) => v.size === selectedSize) || sizesForColor[0] || null;
  }, [sizesForColor, selectedSize]);

  useEffect(() => {
    if (!product?.images || !selectedVariant) return;
    const matchIdx = product.images.findIndex((img) => Number(img.variant_id) === Number(selectedVariant.id));
    if (matchIdx >= 0) {
      setActiveImageIdx(matchIdx);
    }
  }, [product, selectedVariant]);

  const handleColorSelect = (colorName) => {
    setSelectedColor(colorName);
    const matches = (product?.variants || []).filter((v) => v.color_name === colorName);
    const keepCurrent = matches.find((v) => v.size === selectedSize);
    if (!keepCurrent && matches.length > 0) {
      const firstAvail = matches.find((v) => Number(v.stock_qty) > 0) || matches[0];
      setSelectedSize(firstAvail.size);
    }
    setQuantity(1);
  };

  const handleAdd = async () => {
    if (!selectedVariant) return;
    if (!user) {
      const goSignIn = await confirm({
        eyebrow: 'Account Required',
        title: 'Sign in to add to your bag',
        message: 'Please sign in or create an account before adding garments to your bag or checking out.',
        confirmLabel: 'Sign In / Register',
        cancelLabel: 'Keep Browsing',
      });
      if (goSignIn) {
        navigate(`/account?redirect=${encodeURIComponent(`/products/${slug}`)}`);
      }
      return;
    }

    setSubmitting(true);
    try {
      await addToCart(selectedVariant.id, quantity);
    } catch (err) {
      showToast(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="container section">
        <div className="skeleton-block" style={{ height: 14, width: 220, marginBottom: 24 }} />
        <div className="pdp-grid" role="status" aria-busy="true" aria-label="Loading garment details">
          <div className="pdp-main-img skeleton-block" />
          <div className="pdp-info">
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="skeleton-block" style={{ height: 12, width: 140 }} />
              <div className="skeleton-block" style={{ height: 34, width: '80%' }} />
              <div className="skeleton-block" style={{ height: 24, width: 110 }} />
            </div>
            <div className="skeleton-block" style={{ height: 64, width: '100%' }} />
            <div className="skeleton-block" style={{ height: 46, width: '100%' }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container section">
        <div className="alert alert-error">{error || 'Product not found.'}</div>
      </div>
    );
  }

  const images = product.images || [];
  const mainImage = images[activeImageIdx] || images[0] || null;
  const stockQty = Number(selectedVariant?.stock_qty ?? 0);
  const lowThreshold = Number(selectedVariant?.low_stock_threshold ?? 5);
  const effectivePrice = Number(selectedVariant?.effective_price ?? product.base_price);

  return (
    <div className="container section">
      <nav className="eyebrow pdp-breadcrumb" aria-label="Breadcrumb">
        <Link to="/shop">Shop</Link>
        <span>/</span>
        <span>{product.category_name || 'Apparel'}</span>
        <span>/</span>
        <span style={{ color: 'var(--ink)' }}>{product.name}</span>
      </nav>

      <div className="pdp-grid">
        <div className="pdp-gallery">
          <div className="pdp-main-img">
            <ProductImage
              src={mainImage?.image_url}
              alt={mainImage?.alt_text || product.name}
              label={selectedVariant?.sku || 'C&Y ARCHIVE'}
            />
          </div>

          {images.length > 1 && (
            <div className="pdp-thumbs">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  aria-label={`View image ${idx + 1} of ${product.name}`}
                  className={`pdp-thumb ${idx === activeImageIdx ? 'active' : ''}`}
                  onClick={() => setActiveImageIdx(idx)}
                >
                  <ProductImage src={img.image_url} alt={img.alt_text || product.name} label="IMG" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pdp-info">
          <div>
            <div className="eyebrow">
              {product.category_name} {product.fit_type ? `· ${product.fit_type} Fit` : ''}
            </div>
            <h1 className="pdp-title">
              {product.name}
            </h1>
            <div className="mono pdp-price">
              {formatPeso(effectivePrice)}
            </div>
          </div>

          {product.description && (
            <p className="pdp-description">{product.description}</p>
          )}

          {colors.length === 0 ? (
            <div className="alert">No sizes or colors are currently available for this garment.</div>
          ) : (
            <>
              {/* Color Selector */}
              <div>
                <div className="eyebrow" style={{ marginBottom: 10 }}>
                  Color: <strong style={{ color: 'var(--ink)' }}>{selectedColor}</strong>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {colors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      className={`color-btn ${selectedColor === c.name ? 'active' : ''}`}
                      onClick={() => handleColorSelect(c.name)}
                    >
                      <span className="swatch-dot" style={{ backgroundColor: c.hex }} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Size Selector */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span className="eyebrow">
                    Size: <strong style={{ color: 'var(--ink)' }}>{selectedVariant?.size || '—'}</strong>
                  </span>
                  {selectedVariant && (
                    <span className="eyebrow">SKU: {selectedVariant.sku}</span>
                  )}
                </div>
                <div className="size-grid">
                  {sizesForColor.map((v) => {
                    const oos = Number(v.stock_qty) <= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className={`size-btn ${selectedVariant?.id === v.id ? 'active' : ''} ${oos ? 'oos' : ''}`}
                        onClick={() => {
                          setSelectedSize(v.size);
                          setQuantity(1);
                        }}
                      >
                        {v.size}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Stock Indicator */}
          {selectedVariant && (
            <div className="pdp-stock-line">
              {stockQty <= 0 ? (
                <span style={{ color: 'var(--danger)', fontWeight: 600 }}>Out of Stock</span>
              ) : stockQty <= lowThreshold ? (
                <span style={{ color: 'var(--warning)', fontWeight: 600 }}>
                  Low stock — only {stockQty} remaining
                </span>
              ) : (
                <span style={{ color: 'var(--success)', fontWeight: 500 }}>
                  In Stock · {stockQty} available
                </span>
              )}
            </div>
          )}

          {/* Quantity + Add to Bag */}
          <div className="pdp-actions-row">
            <div className="qty-stepper" style={{ height: 46 }}>
              <button
                type="button"
                aria-label="Decrease quantity"
                style={{ width: 38, height: '100%' }}
                disabled={quantity <= 1 || stockQty <= 0}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                <Minus size={14} />
              </button>
              <span style={{ minWidth: 36 }}>{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                style={{ width: 38, height: '100%' }}
                disabled={quantity >= stockQty || stockQty <= 0}
                onClick={() => setQuantity((q) => Math.min(stockQty, q + 1))}
              >
                <Plus size={14} />
              </button>
            </div>

            <button
              type="button"
              className="btn"
              style={{ flex: 1, height: 46 }}
              disabled={!selectedVariant || stockQty <= 0 || submitting}
              onClick={handleAdd}
            >
              {stockQty <= 0 ? 'Sold Out' : submitting ? 'Adding...' : 'Add to Bag'}
            </button>
          </div>

          {product.material_care && (
            <div className="pdp-care-card">
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                Fabric &amp; Care
              </div>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                {product.material_care}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
