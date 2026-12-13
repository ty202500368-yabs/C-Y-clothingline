import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useStore } from '../context/StoreContext';
import { formatPeso } from '../utils/currency';

export function OrderLookupPage() {
  const { orderNumber } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, showToast, confirm } = useStore();

  const initialEmail = searchParams.get('email') || '';
  const [lookupNumber, setLookupNumber] = useState(orderNumber && orderNumber !== 'lookup' ? orderNumber : '');
  const [lookupEmail, setLookupEmail] = useState(initialEmail);

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const fetchOrder = useCallback(async (num, email) => {
    if (!num) return;
    setLoading(true);
    setError('');
    try {
      const qs = email ? `?email=${encodeURIComponent(email)}` : '';
      const data = await apiRequest(`/api/orders/${encodeURIComponent(num)}${qs}`);
      setOrder(data.order);
    } catch (err) {
      setOrder(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (orderNumber && orderNumber !== 'lookup') {
      if (user || initialEmail) {
        fetchOrder(orderNumber, initialEmail);
      }
    } else {
      setOrder(null);
    }
  }, [orderNumber, user, initialEmail, fetchOrder]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    const num = lookupNumber.trim();
    const em = lookupEmail.trim();
    if (!num) return;
    const qs = em ? `?email=${encodeURIComponent(em)}` : '';
    navigate(`/orders/${encodeURIComponent(num)}${qs}`);
    fetchOrder(num, em);
  };

  const handleCancel = async () => {
    if (!order) return;
    const ok = await confirm({
      eyebrow: 'Order Cancellation',
      title: `Cancel order ${order.order_number}?`,
      message: 'This will cancel your order and automatically restore all reserved items back to inventory.',
      details: [
        { label: 'Order #', value: order.order_number, mono: true },
        { label: 'Total', value: formatPeso(order.total_amount), mono: true },
      ],
      confirmLabel: 'Cancel Order',
      cancelLabel: 'Keep Order',
      tone: 'danger',
    });
    if (!ok) return;

    setCancelling(true);
    try {
      const qs = lookupEmail ? `?email=${encodeURIComponent(lookupEmail)}` : '';
      const data = await apiRequest(`/api/orders/${encodeURIComponent(order.order_number)}/cancel${qs}`, {
        method: 'POST',
        body: lookupEmail ? { email: lookupEmail } : {},
      });
      setOrder(data.order);
      showToast('Order cancelled & stock restored');
    } catch (err) {
      showToast(err.message);
    } finally {
      setCancelling(false);
    }
  };

  const canCancel = order && ['pending', 'paid', 'processing'].includes(order.status);

  return (
    <div className="container section" style={{ maxWidth: 1060, display: 'grid', gap: 28 }}>
      <div>
        <div className="eyebrow">C&amp;Y Order Tracking</div>
        <h1 className="section-title">Track Your Order</h1>
      </div>

      <form className="panel" onSubmit={handleLookupSubmit} style={{ display: 'grid', gap: 14 }}>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="order_num">Order Number</label>
            <input
              id="order_num"
              className="input mono"
              required
              placeholder="ORD-20261130-XXXXXX"
              value={lookupNumber}
              onChange={(e) => setLookupNumber(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="lookup_email">Guest Email {user ? '(Optional if signed in)' : ''}</label>
            <input
              id="lookup_email"
              type="email"
              className="input"
              required={!user}
              placeholder="you@example.com"
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
            />
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-sm" disabled={loading}>
            {loading ? 'Looking up...' : 'Find Order'}
          </button>
        </div>
      </form>

      {orderNumber && orderNumber !== 'lookup' && !user && !initialEmail && !order && !loading && !error && (
        <div className="alert">
          Enter the guest email address used when placing <strong>{orderNumber}</strong> above to view its status and items.
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {order && (
        <div className="panel" style={{ display: 'grid', gap: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, paddingBottom: 16, borderBottom: '1px solid var(--border)' }}>
            <div>
              <div className="eyebrow">Order Number</div>
              <strong className="mono" style={{ fontSize: 20 }}>
                {order.order_number}
              </strong>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span
                className={`status-tag ${
                  order.status === 'cancelled' || order.status === 'refunded'
                    ? 'danger'
                    : order.status === 'delivered'
                      ? 'ok'
                      : ''
                }`}
              >
                {order.status}
              </span>
              {canCancel && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={cancelling}
                  onClick={handleCancel}
                >
                  {cancelling ? 'Cancelling...' : 'Cancel Order'}
                </button>
              )}
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Shipping To
              </div>
              <div style={{ fontSize: 14 }}>
                <strong>{order.shipping_name}</strong> ({order.shipping_phone})
                <div style={{ color: 'var(--ink-muted)' }}>
                  {order.shipping_line1}
                  {order.shipping_line2 ? `, ${order.shipping_line2}` : ''}
                  <br />
                  {order.shipping_city}, {order.shipping_state} {order.shipping_postal_code}
                  <br />
                  {order.shipping_country}
                </div>
              </div>
            </div>

            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Payment &amp; Fulfillment
              </div>
              <div style={{ fontSize: 14, display: 'grid', gap: 4 }}>
                <div>Method: {order.payment_method.toUpperCase()}</div>
                <div>Payment Status: {order.payment_status}</div>
                {order.tracking_number && (
                  <div>
                    Tracking: <span className="mono">{order.tracking_number}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16, display: 'grid', gap: 10 }}>
            <div className="eyebrow">Items</div>
            {(order.items || []).map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 14,
                  paddingBottom: 8,
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div>
                  <strong>{item.product_name_snapshot}</strong>
                  <div className="eyebrow">
                    SKU {item.sku_snapshot} · {item.color_snapshot} · SIZE {item.size_snapshot} × {item.quantity}
                  </div>
                </div>
                <span className="mono">{formatPeso(item.line_total)}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 6, maxWidth: 280, marginLeft: 'auto', width: '100%', fontSize: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Subtotal</span>
              <span className="mono">{formatPeso(order.subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Shipping</span>
              <span className="mono">{formatPeso(order.shipping_fee)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 16, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
              <span>Total</span>
              <span className="mono">{formatPeso(order.total_amount)}</span>
            </div>
          </div>

          <div>
            <Link to="/shop" className="btn btn-outline btn-sm">
              Continue Shopping
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
