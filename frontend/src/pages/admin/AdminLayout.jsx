import { Link, NavLink, Outlet } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';

export function AdminLayout() {
  const { user, authReady } = useStore();

  if (!authReady) {
    return (
      <div className="container section">
        <p className="eyebrow">Verifying admin session...</p>
      </div>
    );
  }

  if (!user || user.role !== 'admin') {
    return (
      <div className="container section" style={{ maxWidth: 600 }}>
        <div className="panel" style={{ display: 'grid', gap: 14 }}>
          <div className="eyebrow">Restricted Area</div>
          <h1 className="section-title" style={{ marginTop: 0 }}>
            Admin Access Required
          </h1>
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
            Sign in with an administrator account to manage C&amp;Y ClothingLine products, SKU stock levels, and orders.
          </p>
          <div>
            <Link to="/account" className="btn btn-sm">
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container section">
      <div className="section-header" style={{ marginBottom: 16 }}>
        <div>
          <div className="eyebrow">C&amp;Y ClothingLine · Backoffice</div>
          <h1 className="section-title">Admin Console</h1>
        </div>
      </div>

      <nav className="admin-tabs" aria-label="Admin navigation">
        <NavLink to="/admin" end className={({ isActive }) => `pill ${isActive ? 'active' : ''}`}>
          Overview
        </NavLink>
        <NavLink to="/admin/products" className={({ isActive }) => `pill ${isActive ? 'active' : ''}`}>
          Products &amp; SKUs
        </NavLink>
        <NavLink to="/admin/orders" className={({ isActive }) => `pill ${isActive ? 'active' : ''}`}>
          Orders &amp; Fulfillment
        </NavLink>
        <NavLink to="/admin/users" className={({ isActive }) => `pill ${isActive ? 'active' : ''}`}>
          Users
        </NavLink>
      </nav>

      <Outlet />
    </div>
  );
}
