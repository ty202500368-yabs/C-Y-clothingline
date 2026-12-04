import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { resolveImageSrc } from '../utils/media';

function ProductGridSkeleton({ count = 4 }) {
  return (
    <div className="product-grid" role="status" aria-busy="true" aria-label="Loading garments">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="product-card">
          <div className="product-media skeleton-block" />
          <div className="product-meta">
            <div style={{ flex: 1, display: 'grid', gap: 6 }}>
              <div className="skeleton-block" style={{ height: 16, width: '72%' }} />
              <div className="skeleton-block" style={{ height: 11, width: '40%' }} />
            </div>
            <div className="skeleton-block" style={{ height: 15, width: 56 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HomePage() {
  const { categories } = useStore();
  const [featured, setFeatured] = useState([]);
  const [heroBannerUrl, setHeroBannerUrl] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    apiRequest('/api/products?per_page=8&sort=newest')
      .then((data) => {
        if (!cancelled) {
          setFeatured(data.products || []);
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

    apiRequest('/api/storefront/hero')
      .then((data) => {
        if (!cancelled) {
          setHeroBannerUrl(data?.hero_banner_url || '');
          setHeroImgFailed(false);
        }
      })
      .catch(() => {
        // Fallback silently to default hero monogram if storefront settings fail to load.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedHeroImage = !heroImgFailed ? resolveImageSrc(heroBannerUrl) : '';

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">C&amp;Y ClothingLine · Studio Collection 01</span>
            <h1 className="hero-title">
              Minimalist
              <br />
              Streetwear
              <br />
              Essentials
            </h1>
            <p className="hero-sub">
              420gsm French terry hoodies, boxy heavyweight tees, and structured workwear silhouettes tailored in warm bone and monochrome tones.
            </p>
            <div className="hero-cta">
              <Link to="/shop" className="btn">
                Shop Drop 01 <ArrowRight size={15} />
              </Link>
              <Link to="/shop?category=hoodies-sweatshirts" className="btn btn-outline">
                Heavyweight Fleece
              </Link>
            </div>

            <div className="hero-specs">
              <div className="hero-spec-item">
                <span className="eyebrow">Weight</span>
                <strong>420gsm French Terry</strong>
              </div>
              <div className="hero-spec-item">
                <span className="eyebrow">Edition</span>
                <strong>Small-Batch Studio</strong>
              </div>
              <div className="hero-spec-item">
                <span className="eyebrow">Palette</span>
                <strong>Warm Bone &amp; Ink</strong>
              </div>
            </div>
          </div>

          <div className={`hero-visual ${resolvedHeroImage ? 'has-image' : ''}`}>
            {resolvedHeroImage && (
              <img
                src={resolvedHeroImage}
                alt="C&Y ClothingLine Featured Look"
                className="hero-visual-image"
                onError={() => setHeroImgFailed(true)}
              />
            )}

            <div className="hero-visual-top">
              <span className="eyebrow">Look 01 · Archive Edition</span>
              <span className="eyebrow">CY—01</span>
            </div>

            {!resolvedHeroImage && (
              <div className="hero-monogram" aria-hidden="true">
                C&amp;Y
              </div>
            )}

            <div className="hero-visual-card">
              <div>
                <div className="eyebrow">Featured Silhouette</div>
                <strong className="hero-visual-title">
                  420gsm French Terry Hoodie
                </strong>
                <div className="hero-visual-meta">
                  Washed Black &amp; Forest · Oversized Fit
                </div>
              </div>
              <Link to="/products/420gsm-french-terry-hoodie" className="btn btn-sm">
                View
              </Link>
            </div>
          </div>
        </div>
      </section>

      {categories.length > 0 && (
        <section className="section">
          <div className="container">
            <div className="section-header">
              <div>
                <div className="eyebrow">Browse by Category</div>
                <h2 className="section-title">Core Wardrobe</h2>
              </div>
              <Link to="/shop" className="link-subtle">
                View All <ArrowUpRight size={13} />
              </Link>
            </div>

            <div className="category-strip">
              {categories.map((cat) => (
                <Link key={cat.id} to={`/shop?category=${cat.slug}`} className="category-tile">
                  <div className="category-tile-top">
                    <span className="eyebrow">0{cat.sort_order}</span>
                    <ArrowUpRight size={15} />
                  </div>
                  <div>
                    <h3>{cat.name}</h3>
                    <div className="category-tile-sub">
                      Shop {cat.name.toLowerCase()}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="section section-tight-top">
        <div className="container">
          <div className="section-header">
            <div>
              <div className="eyebrow">Latest Arrivals</div>
              <h2 className="section-title">Drop 01 Lineup</h2>
            </div>
            <Link to="/shop" className="btn btn-outline btn-sm">
              Explore Full Catalog
            </Link>
          </div>

          {loading ? (
            <ProductGridSkeleton count={4} />
          ) : error ? (
            <div className="alert alert-error">
              Could not reach the PHP API ({error}). Make sure MySQL is imported and `php -S 127.0.0.1:8000 -t backend/public` is running.
            </div>
          ) : (
            <div className="product-grid">
              {featured.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
