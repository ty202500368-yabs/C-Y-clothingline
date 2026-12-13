import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, Moon, ShoppingBag, Sun, User, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatPeso } from '../utils/currency';

export function Navbar() {
  const { user, cart, setCartOpen, shippingConfig, theme, toggleTheme } = useStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  return (
    <>
      <div className="announcement-bar">
        C&amp;Y CLOTHINGLINE — DROP 01 NOW LIVE · FREE SHIPPING OVER{' '}
        {formatPeso(shippingConfig.free_threshold)}
      </div>
      <header className="navbar">
        <div className="container navbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <Link to="/" className="brand-mark">
              <strong>C&amp;Y</strong>
              <span className="brand-sub">ClothingLine</span>
            </Link>
          </div>

          <nav className="nav-links" aria-label="Main navigation">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/shop">Shop All</NavLink>
            <NavLink to="/orders/lookup">Track Order</NavLink>
            {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <Link to="/account" className="btn-ghost nav-account-btn" aria-label="Account">
              <User size={18} />
              <span className="nav-account-label">
                {user ? user.name.split(' ')[0] : 'Sign In'}
              </span>
            </Link>

            <button
              type="button"
              className="cart-trigger"
              onClick={() => setCartOpen(true)}
              aria-label="Open shopping bag"
            >
              <ShoppingBag size={16} />
              <span className="cart-label">Bag</span>
              <span className="cart-badge">{cart?.total_items ?? 0}</span>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="mobile-nav-panel" aria-label="Mobile navigation">
            <div className="container mobile-nav-list">
              <NavLink to="/" end>
                Home
              </NavLink>
              <NavLink to="/shop">Shop All</NavLink>
              <NavLink to="/orders/lookup">Track Order</NavLink>
              <NavLink to="/account">
                {user ? `Account (${user.name.split(' ')[0]})` : 'Sign In / Register'}
              </NavLink>
              {user?.role === 'admin' && <NavLink to="/admin">Admin Console</NavLink>}
              <button
                type="button"
                className="mobile-theme-row"
                onClick={toggleTheme}
              >
                <span>Appearance: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
