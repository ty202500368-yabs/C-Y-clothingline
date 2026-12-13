import { useNavigate } from 'react-router-dom';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductImage } from './ProductImage';
import { formatPeso } from '../utils/currency';

export function CartDrawer() {
  const { user, cart, cartOpen, setCartOpen, updateCartItem, removeCartItem, showToast, confirm, shippingConfig } = useStore();
  const navigate = useNavigate();

  if (!cartOpen) {
    return null;
  }

  const freeThreshold = Number(shippingConfig?.free_threshold ?? 3000);
  const subtotal = parseFloat(cart?.subtotal || '0');
  const remaining = Math.max(0, freeThreshold - subtotal);
  const progress = freeThreshold > 0 ? Math.min(100, (subtotal / freeThreshold) * 100) : 100;

  const handleRemove = async (item) => {
    const ok = await confirm({
      eyebrow: 'Shopping Bag',
      title: 'Remove item from bag?',
      message: `Remove ${item.product_name} (${item.color_name} · ${item.size}) from your bag?`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removeCartItem(item.id);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleQty = async (item, nextQty) => {
    if (nextQty <= 0) {
      await handleRemove(item);
      return;
    }
    try {
      await updateCartItem(item.id, nextQty);
    } catch (err) {
      showToast(err.message);
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag"
      onClick={() => setCartOpen(false)}
    >
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="eyebrow">Your Bag</div>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18 }}>
                {cart.total_items} {cart.total_items === 1 ? 'ITEM' : 'ITEMS'}
              </strong>
            </div>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setCartOpen(false)}
              aria-label="Close bag"
            >
              <X size={20} />
            </button>
          </div>

          <div className="shipping-meter">
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 7 }}>
              {remaining > 0
                ? `Add ${formatPeso(remaining)} more for complimentary studio shipping`
                : 'Complimentary studio shipping unlocked'}
            </div>
            <div className="shipping-meter-bar">
              <div className="shipping-meter-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>

        <div className="drawer-body">
          {cart.items.length === 0 ? (
            <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--ink-muted)' }}>
              <p style={{ marginBottom: 16 }}>Your bag is empty.</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/shop');
                }}
              >
                Explore Drop 01
              </button>
            </div>
          ) : (
            cart.items.map((item) => (
              <div key={item.id} className="cart-item-row">
                <div style={{ aspectRatio: '3 / 4', border: '1px solid var(--border)', overflow: 'hidden' }}>
                  <ProductImage src={item.image_url} alt={item.product_name} label={item.sku} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontFamily: 'var(--font-display)', fontSize: 14 }}>
                        {item.product_name}
                      </strong>
                      <span className="mono" style={{ fontSize: 13 }}>
                        {formatPeso(item.line_total)}
                      </span>
                    </div>
                    <div className="eyebrow" style={{ marginTop: 4 }}>
                      {item.color_name} · SIZE {item.size}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="qty-stepper">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() => handleQty(item, item.quantity - 1)}
                      >
                        <Minus size={12} />
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={item.quantity >= item.stock_qty}
                        onClick={() => handleQty(item, item.quantity + 1)}
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ padding: 4, color: 'var(--ink-muted)' }}
                      aria-label="Remove item"
                      onClick={() => handleRemove(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="drawer-footer">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <span className="eyebrow">Subtotal</span>
              <strong className="mono" style={{ fontSize: 16 }}>
                {formatPeso(cart.subtotal)}
              </strong>
            </div>
            <button
              type="button"
              className="btn btn-full"
              onClick={async () => {
                if (!user) {
                  const goSignIn = await confirm({
                    eyebrow: 'Account Required',
                    title: 'Sign in before checking out',
                    message: 'Please sign in or create an account to place your order. Your bag items will stay saved.',
                    confirmLabel: 'Sign In / Register',
                    cancelLabel: 'Continue Shopping',
                  });
                  if (goSignIn) {
                    setCartOpen(false);
                    navigate('/account?redirect=/checkout');
                  }
                  return;
                }
                setCartOpen(false);
                navigate('/checkout');
              }}
            >
              Proceed to Checkout
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
