import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';

const SIZE_FILTERS = ['S', 'M', 'L', 'XL', 'One Size'];

export function ShopPage() {
  const { categories } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeCategory = searchParams.get('category') || '';
  const activeSize = searchParams.get('size') || '';
  const activeSort = searchParams.get('sort') || 'newest';
  const searchQuery = searchParams.get('q') || '';
  const activePage = Math.max(1, Number(searchParams.get('page') || 1));

  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setSearchDraft(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const params = new URLSearchParams();
    if (activeCategory) params.set('category', activeCategory);
    if (activeSize) params.set('size', activeSize);
    if (activeSort) params.set('sort', activeSort);
    if (searchQuery) params.set('q', searchQuery);
    if (activePage > 1) params.set('page', String(activePage));

    apiRequest(`/api/products?${params.toString()}`)
      .then((data) => {
        if (!cancelled) {
          setProducts(data.products || []);
          setPagination(data.pagination || { page: 1, total: 0, total_pages: 1 });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCategory, activeSize, activeSort, searchQuery, activePage]);

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key !== 'page') {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateParam('q', searchDraft.trim());
  };

  return (
    <div className="container section">
      <div className="section-header">
        <div>
          <div className="eyebrow">C&amp;Y ClothingLine Catalog</div>
          <h1 className="section-title">All Garments ({pagination.total})</h1>
        </div>

        <form onSubmit={handleSearchSubmit} className="shop-search-form">
          <input
            type="search"
            className="input"
            aria-label="Search garments"
            placeholder="Search hoodie, boxy tee..."
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
          />
          <button type="submit" className="btn btn-sm">
            Search
          </button>
        </form>
      </div>

      <div className="shop-toolbar">
        <div className="pill-group" role="group" aria-label="Category filter">
          <button
            type="button"
            className={`pill ${activeCategory === '' ? 'active' : ''}`}
            onClick={() => updateParam('category', '')}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`pill ${activeCategory === cat.slug ? 'active' : ''}`}
              onClick={() => updateParam('category', cat.slug)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="shop-toolbar-right">
          <div className="pill-group" role="group" aria-label="Size filter">
            {SIZE_FILTERS.map((sz) => (
              <button
                key={sz}
                type="button"
                className={`pill ${activeSize === sz ? 'active' : ''}`}
                onClick={() => updateParam('size', activeSize === sz ? '' : sz)}
              >
                {sz}
              </button>
            ))}
          </div>

          <select
            className="select shop-sort-select"
            value={activeSort}
            onChange={(e) => updateParam('sort', e.target.value)}
            aria-label="Sort products"
          >
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="product-grid" role="status" aria-busy="true" aria-label="Loading garments">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="product-card">
              <div className="product-media skeleton-block" />
              <div className="product-meta">
                <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                  <div className="skeleton-block" style={{ height: 16, width: '74%' }} />
                  <div className="skeleton-block" style={{ height: 11, width: '42%' }} />
                </div>
                <div className="skeleton-block" style={{ height: 15, width: 56 }} />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="alert alert-error">{error}</div>
      ) : products.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', padding: 48 }}>
          <p style={{ margin: '0 0 14px', color: 'var(--ink-muted)' }}>
            No garments matched your current filters.
          </p>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSearchParams({})}>
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="product-grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>

          {pagination.total_pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, marginTop: 32 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={activePage <= 1}
                onClick={() => updateParam('page', activePage > 2 ? String(activePage - 1) : '')}
              >
                Previous
              </button>
              <span className="eyebrow">
                Page {pagination.page} of {pagination.total_pages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={activePage >= pagination.total_pages}
                onClick={() => updateParam('page', String(activePage + 1))}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
