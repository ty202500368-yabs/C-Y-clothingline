import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="brand-mark" style={{ marginBottom: 12 }}>
              <strong>C&amp;Y</strong>
              <span>ClothingLine</span>
            </div>
            <p style={{ margin: 0, maxWidth: 360, color: 'var(--ink-secondary)', fontSize: 14, lineHeight: 1.65 }}>
              Minimalist streetwear engineered for everyday rotation. Heavyweight fabrics, clean silhouettes, small-batch studio drops.
            </p>
          </div>

          <div>
            <div className="eyebrow" style={{ marginBottom: 14 }}>
              Shop
            </div>
            <div className="footer-links">
              <Link to="/shop">All Apparel</Link>
              <Link to="/shop?category=tops">Tops</Link>
              <Link to="/shop?category=hoodies-sweatshirts">Hoodies &amp; Sweatshirts</Link>
              <Link to="/shop?category=outerwear">Outerwear</Link>
            </div>
          </div>

          <div>
            <div className="eyebrow" style={{ marginBottom: 14 }}>
              Customer Care
            </div>
            <div className="footer-links">
              <Link to="/orders/lookup">Track Guest Order</Link>
              <Link to="/account">Account &amp; Saved Addresses</Link>
              <Link to="/checkout">Checkout</Link>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <span className="eyebrow">C&amp;Y Studio Archive · Collection 01</span>
          <span className="eyebrow">Warm Bone &amp; Monochrome Edition</span>
        </div>
      </div>
    </footer>
  );
}
