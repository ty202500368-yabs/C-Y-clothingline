import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useStore } from '../context/StoreContext';
import { formatPeso } from '../utils/currency';

const INITIAL_SHIPPING = {
  shipping_name: '',
  shipping_phone: '',
  shipping_line1: '',
  shipping_line2: '',
  shipping_city: '',
  shipping_state: '',
  shipping_postal_code: '',
  shipping_country: 'Philippines',
};

const PAYMENT_LABELS = {
  cod: 'Cash on Delivery (COD)',
  card: 'Credit / Debit Card',
  gcash: 'GCash',
  bank_transfer: 'Bank Transfer',
};

export function CheckoutPage() {
  const { user, authReady, cart, refreshCart, showToast, confirm, shippingConfig } = useStore();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [shipping, setShipping] = useState(INITIAL_SHIPPING);
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      setAddresses([]);
      setSelectedAddressId('');
      return;
    }

    apiRequest('/api/addresses')
      .then((data) => {
        const list = data.addresses || [];
        setAddresses(list);
        const def = list.find((a) => Number(a.is_default) === 1) || list[0];
        if (def) {
          setSelectedAddressId(String(def.id));
        }
      })
      .catch(() => setAddresses([]));
  }, [user]);

  const subtotal = parseFloat(cart?.subtotal || '0');
  const freeThreshold = Number(shippingConfig?.free_threshold ?? 3000);
  const flatRate = Number(shippingConfig?.flat_rate ?? 150);
  const shippingFee = subtotal >= freeThreshold || subtotal === 0 ? 0 : flatRate;
  const total = subtotal + shippingFee;

  const handleField = (field, value) => {
    setShipping((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const unavailableItem = cart.items.find((item) => !item.is_available);
    if (unavailableItem) {
      setError(
        `${unavailableItem.product_name} (${unavailableItem.color_name} / ${unavailableItem.size}) is no longer available in the requested quantity. Please adjust your bag.`
      );
      return;
    }

    const usingSaved = Boolean(user && selectedAddressId && selectedAddressId !== 'new');
    const savedAddr = usingSaved
      ? addresses.find((a) => String(a.id) === String(selectedAddressId))
      : null;

    const recipientLabel = savedAddr
      ? `${savedAddr.recipient_name} · ${savedAddr.city}`
      : `${shipping.shipping_name.trim()} · ${shipping.shipping_city.trim()}`;

    const confirmed = await confirm({
      eyebrow: 'Confirm Purchase',
      title: 'Place this order?',
      message: 'Please review your order total and shipping details before confirming.',
      details: [
        { label: 'Items', value: `${cart.total_items} item(s)`, mono: true },
        { label: 'Ship To', value: recipientLabel },
        { label: 'Payment', value: PAYMENT_LABELS[paymentMethod] || paymentMethod },
        { label: 'Total', value: formatPeso(total), mono: true },
      ],
      confirmLabel: `Place Order (${formatPeso(total)})`,
      cancelLabel: 'Review Bag',
    });

    if (!confirmed) {
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        payment_method: paymentMethod,
        notes,
      };

      if (!user) {
        payload.guest_email = guestEmail.trim();
      }

      if (usingSaved) {
        payload.address_id = Number(selectedAddressId);
      } else {
        Object.assign(payload, shipping);
      }

      const data = await apiRequest('/api/orders/checkout', {
        method: 'POST',
        body: payload,
      });

      await refreshCart();
      showToast('Order placed!');

      const orderNumber = data.order.order_number;
      const query = !user ? `?email=${encodeURIComponent(guestEmail.trim())}` : '';
      navigate(`/orders/${orderNumber}${query}`);
    } catch (err) {
      if (err.status === 409) {
        await refreshCart();
      }
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="container section">
        <p className="eyebrow">Loading checkout...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container section" style={{ maxWidth: 580 }}>
        <div className="panel" style={{ display: 'grid', gap: 14 }}>
          <div className="eyebrow">Account Required</div>
          <h1 className="section-title" style={{ marginTop: 0 }}>
            Sign in before checking out
          </h1>
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
            Please sign in or create a C&amp;Y ClothingLine account to place your order and track it in your Order History.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            <Link to="/account?redirect=/checkout" className="btn btn-sm">
              Sign In / Create Account
            </Link>
            <Link to="/shop" className="btn btn-outline btn-sm">
              Back to Shop
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container section">
        <div className="panel" style={{ textAlign: 'center', padding: 48 }}>
          <h1 className="section-title" style={{ marginBottom: 12 }}>
            Your bag is empty
          </h1>
          <p style={{ color: 'var(--ink-muted)', marginBottom: 20 }}>
            Add garments from the catalog before checking out.
          </p>
          <Link to="/shop" className="btn">
            Return to Shop
          </Link>
        </div>
      </div>
    );
  }

  const useNewAddressForm = !user || addresses.length === 0 || selectedAddressId === 'new';

  return (
    <div className="container section">
      <div className="section-header">
        <div>
          <div className="eyebrow">C&amp;Y ClothingLine</div>
          <h1 className="section-title">Checkout</h1>
        </div>
        {!user && (
          <Link to="/account" className="link-subtle">
            Have an account? Sign in
          </Link>
        )}
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      <form className="split-layout" onSubmit={handleSubmit}>
        <div style={{ display: 'grid', gap: 20 }}>
          {!user && (
            <div className="panel">
              <div className="eyebrow" style={{ marginBottom: 12 }}>
                Guest Contact
              </div>
              <div className="field">
                <label htmlFor="guest_email">Email for Order Updates</label>
                <input
                  id="guest_email"
                  type="email"
                  className="input"
                  required
                  placeholder="you@example.com"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="panel" style={{ display: 'grid', gap: 16 }}>
            <div className="eyebrow">Shipping Address</div>

            {user && addresses.length > 0 && (
              <div style={{ display: 'grid', gap: 10 }}>
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`studio-choice ${selectedAddressId === String(addr.id) ? 'selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="saved_address"
                      value={String(addr.id)}
                      checked={selectedAddressId === String(addr.id)}
                      onChange={(e) => setSelectedAddressId(e.target.value)}
                    />
                    <div style={{ fontSize: 14 }}>
                      <strong>{addr.label || 'Saved Address'}</strong> — {addr.recipient_name} ({addr.phone})
                      <div style={{ color: 'var(--ink-muted)' }}>
                        {addr.street_line1}
                        {addr.street_line2 ? `, ${addr.street_line2}` : ''}, {addr.city}, {addr.state_province}{' '}
                        {addr.postal_code}, {addr.country}
                      </div>
                    </div>
                  </label>
                ))}

                <label
                  className={`studio-choice ${selectedAddressId === 'new' ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="saved_address"
                    value="new"
                    checked={selectedAddressId === 'new'}
                    onChange={(e) => setSelectedAddressId(e.target.value)}
                  />
                  <span style={{ fontSize: 14, fontWeight: 500 }}>Use a different shipping address</span>
                </label>
              </div>
            )}

            {useNewAddressForm && (
              <div style={{ display: 'grid', gap: 14 }}>
                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="shipping_name">Full Name</label>
                    <input
                      id="shipping_name"
                      className="input"
                      required
                      value={shipping.shipping_name}
                      onChange={(e) => handleField('shipping_name', e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="shipping_phone">Phone</label>
                    <input
                      id="shipping_phone"
                      className="input"
                      required
                      value={shipping.shipping_phone}
                      onChange={(e) => handleField('shipping_phone', e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="shipping_line1">Street Address</label>
                  <input
                    id="shipping_line1"
                    className="input"
                    required
                    value={shipping.shipping_line1}
                    onChange={(e) => handleField('shipping_line1', e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="shipping_line2">Apartment / Suite (Optional)</label>
                  <input
                    id="shipping_line2"
                    className="input"
                    value={shipping.shipping_line2}
                    onChange={(e) => handleField('shipping_line2', e.target.value)}
                  />
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="shipping_city">City</label>
                    <input
                      id="shipping_city"
                      className="input"
                      required
                      value={shipping.shipping_city}
                      onChange={(e) => handleField('shipping_city', e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="shipping_state">State / Province</label>
                    <input
                      id="shipping_state"
                      className="input"
                      required
                      value={shipping.shipping_state}
                      onChange={(e) => handleField('shipping_state', e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-grid-2">
                  <div className="field">
                    <label htmlFor="shipping_postal_code">Postal Code</label>
                    <input
                      id="shipping_postal_code"
                      className="input"
                      required
                      value={shipping.shipping_postal_code}
                      onChange={(e) => handleField('shipping_postal_code', e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="shipping_country">Country</label>
                    <input
                      id="shipping_country"
                      className="input"
                      required
                      value={shipping.shipping_country}
                      onChange={(e) => handleField('shipping_country', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="panel" style={{ display: 'grid', gap: 14 }}>
            <div className="eyebrow">Payment &amp; Notes</div>
            <div className="field">
              <label htmlFor="payment_method">Payment Method</label>
              <select
                id="payment_method"
                className="select"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option value="cod">Cash on Delivery (COD)</option>
                <option value="card">Credit / Debit Card</option>
                <option value="gcash">GCash</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="order_notes">Delivery Notes (Optional)</label>
              <textarea
                id="order_notes"
                rows={2}
                className="textarea"
                placeholder="Gate code, drop-off instruction..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        </div>

        <aside className="panel" style={{ display: 'grid', gap: 16 }}>
          <div className="eyebrow">Order Summary</div>

          <div style={{ display: 'grid', gap: 12 }}>
            {cart.items.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 14,
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div>
                  <strong>{item.product_name}</strong>
                  <div className="eyebrow">
                    {item.color_name} · {item.size} × {item.quantity}
                  </div>
                </div>
                <span className="mono">{formatPeso(item.line_total)}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 8, fontSize: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Subtotal</span>
              <span className="mono">{formatPeso(subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ink-muted)' }}>Shipping</span>
              <span className="mono">{shippingFee === 0 ? 'FREE' : formatPeso(shippingFee)}</span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: 10,
                borderTop: '1px solid var(--border)',
                fontWeight: 600,
                fontSize: 16,
              }}
            >
              <span>Total</span>
              <span className="mono">{formatPeso(total)}</span>
            </div>
          </div>

          <button type="submit" className="btn btn-full" disabled={submitting}>
            {submitting ? 'Placing Order...' : `Place Order (${formatPeso(total)})`}
          </button>
        </aside>
      </form>
    </div>
  );
}
