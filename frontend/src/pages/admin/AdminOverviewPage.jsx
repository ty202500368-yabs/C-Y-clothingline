import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, apiUpload } from '../../api/client';
import { useStore } from '../../context/StoreContext';
import { formatPeso } from '../../utils/currency';
import { resolveImageSrc, validateImageFile } from '../../utils/media';

export function AdminOverviewPage() {
  const { showToast, confirm } = useStore();
  const [data, setData] = useState(null);
  const [heroBannerUrl, setHeroBannerUrl] = useState('');
  const [heroFile, setHeroFile] = useState(null);
  const [heroPreview, setHeroPreview] = useState('');
  const [heroSaving, setHeroSaving] = useState(false);
  const heroInputRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if (heroPreview) {
        URL.revokeObjectURL(heroPreview);
      }
    };
  }, [heroPreview]);

  const clearHeroSelection = () => {
    if (heroPreview) {
      URL.revokeObjectURL(heroPreview);
    }
    setHeroFile(null);
    setHeroPreview('');
    if (heroInputRef.current) {
      heroInputRef.current.value = '';
    }
  };

  const loadDashboard = useCallback(() => {
    setLoading(true);
    setError('');
    Promise.all([
      apiRequest('/api/admin/dashboard'),
      apiRequest('/api/admin/hero-banner').catch(() => ({ hero_banner_url: '' })),
    ])
      .then(([dashRes, heroRes]) => {
        setData(dashRes);
        setHeroBannerUrl(heroRes?.hero_banner_url || '');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleHeroFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      clearHeroSelection();
      return;
    }
    if (!validateImageFile(file, showToast)) {
      e.target.value = '';
      clearHeroSelection();
      return;
    }
    if (heroPreview) {
      URL.revokeObjectURL(heroPreview);
    }
    setHeroFile(file);
    setHeroPreview(URL.createObjectURL(file));
  };

  const handleUploadHeroBanner = async (e) => {
    e.preventDefault();
    if (!heroFile) {
      showToast('Select a JPG, PNG, or WebP image first');
      return;
    }
    setHeroSaving(true);
    try {
      const fd = new FormData();
      fd.append('image', heroFile);
      const res = await apiUpload('/api/admin/hero-banner', fd);
      setHeroBannerUrl(res?.hero_banner_url || '');
      clearHeroSelection();
      showToast('Hero banner updated');
    } catch (err) {
      showToast(err.message);
    } finally {
      setHeroSaving(false);
    }
  };

  const handleResetHeroBanner = async () => {
    const ok = await confirm({
      eyebrow: 'Storefront Visual',
      title: 'Reset hero banner to default?',
      message: 'This removes the custom hero image and restores the default C&Y studio monogram.',
      confirmLabel: 'Reset to Default',
      tone: 'danger',
    });
    if (!ok) return;

    setHeroSaving(true);
    try {
      await apiRequest('/api/admin/hero-banner', { method: 'DELETE' });
      setHeroBannerUrl('');
      clearHeroSelection();
      showToast('Hero banner reset to default');
    } catch (err) {
      showToast(err.message);
    } finally {
      setHeroSaving(false);
    }
  };

  const handleQuickRestock = async (variant) => {
    const currentQty = Number(variant.stock_qty);
    const ok = await confirm({
      eyebrow: 'Inventory Restock',
      title: `Restock ${variant.sku}?`,
      message: 'This will add 10 units to inventory and record a restock audit movement.',
      details: [
        { label: 'Garment', value: variant.product_name },
        { label: 'Variant', value: `${variant.color_name} · ${variant.size}` },
        { label: 'Stock Change', value: `${currentQty} → ${currentQty + 10}`, mono: true },
      ],
      confirmLabel: 'Confirm +10 Restock',
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/admin/variants/${variant.id}`, {
        method: 'PATCH',
        body: {
          stock_delta: 10,
          adjustment_notes: 'Quick +10 restock from dashboard',
        },
      });
      showToast(`Restocked ${variant.sku} (+10)`);
      loadDashboard();
    } catch (err) {
      showToast(err.message);
    }
  };

  if (loading) {
    return <p className="eyebrow">Loading dashboard metrics...</p>;
  }

  if (error || !data) {
    return <div className="alert alert-error">{error || 'Unable to load dashboard.'}</div>;
  }

  const { summary, low_stock_variants: lowStock, recent_orders: recentOrders } = data;
  const activeHeroSrc = heroPreview || resolveImageSrc(heroBannerUrl);

  return (
    <div style={{ display: 'grid', gap: 28 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="eyebrow">Gross Revenue</div>
          <div className="kpi-value mono">{formatPeso(summary.gross_revenue)}</div>
        </div>
        <div className="kpi-card">
          <div className="eyebrow">Total Orders</div>
          <div className="kpi-value mono">{summary.total_orders}</div>
        </div>
        <div className="kpi-card">
          <div className="eyebrow">Active Fulfillment Queue</div>
          <div className="kpi-value mono">{summary.active_orders}</div>
        </div>
      </div>

      <div className="panel" style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="eyebrow">Storefront Appearance</div>
            <h2 style={{ margin: '4px 0 0', fontSize: 18 }}>Hero Banner Image</h2>
          </div>
          <span className={`status-tag ${heroBannerUrl ? 'ok' : ''}`}>
            {heroBannerUrl ? 'Custom Banner Active' : 'Default Studio Monogram'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20, alignItems: 'center' }}>
          <div
            style={{
              position: 'relative',
              aspectRatio: '4 / 3',
              maxHeight: 220,
              width: '100%',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              overflow: 'hidden',
              background: 'linear-gradient(160deg, #ede7dd 0%, #e0d6c8 56%, #cbbba7 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {activeHeroSrc ? (
              <img
                src={activeHeroSrc}
                alt="Homepage hero banner preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 44,
                  fontWeight: 600,
                  letterSpacing: '-0.05em',
                  color: 'rgba(24, 22, 20, 0.16)',
                }}
              >
                C&amp;Y
              </span>
            )}
          </div>

          <form onSubmit={handleUploadHeroBanner} style={{ display: 'grid', gap: 12 }}>
            <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
              Upload a JPG, PNG, or WebP photo (max 5 MB) to replace the homepage <span className="mono">.hero-visual</span> backdrop.
            </div>
            <input
              ref={heroInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleHeroFileChange}
              disabled={heroSaving}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="submit" className="btn btn-sm" disabled={heroSaving || !heroFile}>
                {heroSaving ? 'Saving...' : 'Save Hero Banner'}
              </button>
              {heroFile && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={clearHeroSelection}
                  disabled={heroSaving}
                >
                  Cancel Selection
                </button>
              )}
              {heroBannerUrl && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handleResetHeroBanner}
                  disabled={heroSaving}
                >
                  Reset to Default
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="eyebrow">Low-Stock SKU Alerts ({lowStock.length})</div>
          <Link to="/admin/products" className="eyebrow" style={{ textDecoration: 'underline' }}>
            Manage All SKUs
          </Link>
        </div>

        {lowStock.length === 0 ? (
          <div className="panel" style={{ color: 'var(--ink-muted)' }}>
            All active SKUs are above their low-stock thresholds.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Garment</th>
                  <th>Variant</th>
                  <th>Stock</th>
                  <th>Threshold</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {lowStock.map((v) => (
                  <tr key={v.id}>
                    <td className="mono">{v.sku}</td>
                    <td>{v.product_name}</td>
                    <td>
                      {v.color_name} · {v.size}
                    </td>
                    <td>
                      <span className={`status-tag ${Number(v.stock_qty) === 0 ? 'danger' : 'warn'}`}>
                        {v.stock_qty} left
                      </span>
                    </td>
                    <td className="mono">{v.low_stock_threshold}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleQuickRestock(v)}
                      >
                        +10 Restock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="eyebrow">Recent Orders</div>
          <Link to="/admin/orders" className="eyebrow" style={{ textDecoration: 'underline' }}>
            View All Orders
          </Link>
        </div>

        {recentOrders.length === 0 ? (
          <div className="panel" style={{ color: 'var(--ink-muted)' }}>
            No orders have been placed yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="mono">
                      <Link to={`/admin/orders?selected=${ord.id}`} style={{ textDecoration: 'underline' }}>
                        {ord.order_number}
                      </Link>
                    </td>
                    <td>{ord.shipping_name}</td>
                    <td>
                      <span className="status-tag">{ord.status}</span>
                    </td>
                    <td>
                      <span className={`status-tag ${ord.payment_status === 'paid' ? 'ok' : ''}`}>
                        {ord.payment_status}
                      </span>
                    </td>
                    <td className="mono">{formatPeso(ord.total_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
