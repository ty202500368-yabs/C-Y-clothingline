import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useStore } from '../../context/StoreContext';
import { formatPeso } from '../../utils/currency';
import { PasswordInput } from '../../components/PasswordInput';

const ROLE_FILTERS = ['', 'customer', 'admin'];

const INITIAL_NEW_USER = {
  name: '',
  email: '',
  phone: '',
  password: '',
  role: 'customer',
  is_verified: true,
};

function formatJoinDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function AdminUsersPage() {
  const { user: currentAdmin, showToast, confirm } = useStore();

  const [roleFilter, setRoleFilter] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [summary, setSummary] = useState({ total_users: 0, customer_count: 0, admin_count: 0 });
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [newUser, setNewUser] = useState(INITIAL_NEW_USER);
  const [creating, setCreating] = useState(false);

  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'customer',
    is_verified: true,
    password: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const loadUsers = useCallback(() => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (roleFilter) params.set('role', roleFilter);
    if (appliedSearch) params.set('q', appliedSearch);
    const qs = params.toString() ? `?${params.toString()}` : '';

    apiRequest(`/api/admin/users${qs}`)
      .then((res) => {
        setSummary(res.summary || { total_users: 0, customer_count: 0, admin_count: 0 });
        setUsers(res.users || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [roleFilter, appliedSearch]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedSearch(searchDraft.trim());
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: {
          name: newUser.name.trim(),
          email: newUser.email.trim(),
          phone: newUser.phone.trim(),
          password: newUser.password,
          role: newUser.role,
          is_verified: newUser.is_verified,
        },
      });
      showToast('User account created');
      setNewUser(INITIAL_NEW_USER);
      setShowCreate(false);
      loadUsers();
    } catch (err) {
      showToast(err.message);
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (u) => {
    setEditingUser(u);
    setEditForm({
      name: u.name || '',
      email: u.email || '',
      phone: u.phone || '',
      role: u.role || 'customer',
      is_verified: Boolean(u.email_verified_at),
      password: '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingUser) return;

    const ok = await confirm({
      eyebrow: 'Update User Account',
      title: `Save changes for ${editingUser.name}?`,
      message: editForm.password
        ? 'This will update the account profile and set a new password.'
        : 'Confirm the updated account details before saving.',
      details: [
        { label: 'Name', value: editForm.name.trim() },
        { label: 'Email', value: editForm.email.trim() },
        { label: 'Role', value: editForm.role, mono: true },
        { label: 'Verified', value: editForm.is_verified ? 'Yes' : 'No', mono: true },
      ],
      confirmLabel: 'Save Changes',
    });
    if (!ok) return;

    setSavingEdit(true);
    try {
      const payload = {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        role: editForm.role,
        is_verified: editForm.is_verified,
      };
      if (editForm.password) {
        payload.password = editForm.password;
      }

      await apiRequest(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: payload,
      });
      showToast('User account updated');
      setEditingUser(null);
      loadUsers();
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteUser = async (targetUser) => {
    const ok = await confirm({
      eyebrow: 'Delete User Account',
      title: `Delete "${targetUser.name}"?`,
      message:
        'This permanently deletes the account, saved addresses, and active cart. Any past orders remain in records without a linked account.',
      details: [
        { label: 'Email', value: targetUser.email },
        { label: 'Role', value: targetUser.role, mono: true },
        { label: 'Orders', value: String(targetUser.order_count ?? 0), mono: true },
      ],
      confirmLabel: 'Delete Account',
      tone: 'danger',
    });
    if (!ok) return;

    setBusyId(targetUser.id);
    try {
      await apiRequest(`/api/admin/users/${targetUser.id}`, { method: 'DELETE' });
      showToast('User account deleted');
      if (editingUser?.id === targetUser.id) {
        setEditingUser(null);
      }
      loadUsers();
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="eyebrow">Total Accounts</div>
          <div className="kpi-value mono">{summary.total_users}</div>
        </div>
        <div className="kpi-card">
          <div className="eyebrow">Customers</div>
          <div className="kpi-value mono">{summary.customer_count}</div>
        </div>
        <div className="kpi-card">
          <div className="eyebrow">Administrators</div>
          <div className="kpi-value mono">{summary.admin_count}</div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div className="eyebrow">Manage User Accounts</div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setShowCreate((v) => !v);
            setEditingUser(null);
          }}
        >
          {showCreate ? 'Close Form' : 'New User'}
        </button>
      </div>

      {showCreate && (
        <form className="panel" onSubmit={handleCreateUser} style={{ display: 'grid', gap: 14 }}>
          <div className="eyebrow">Create User Account</div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="nu_name">Full Name</label>
              <input
                id="nu_name"
                className="input"
                required
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="nu_email">Email</label>
              <input
                id="nu_email"
                type="email"
                className="input"
                required
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="nu_password">Password (Min 8 chars)</label>
              <PasswordInput
                id="nu_password"
                required
                minLength={8}
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="nu_phone">Phone (Optional)</label>
              <input
                id="nu_phone"
                className="input"
                value={newUser.phone}
                onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2" style={{ alignItems: 'end' }}>
            <div className="field">
              <label htmlFor="nu_role">Role</label>
              <select
                id="nu_role"
                className="select"
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              >
                <option value="customer">Customer</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, minHeight: 42 }}>
              <input
                type="checkbox"
                checked={newUser.is_verified}
                onChange={(e) => setNewUser({ ...newUser, is_verified: e.target.checked })}
              />
              Mark email as verified immediately
            </label>
          </div>

          <div>
            <button type="submit" className="btn btn-sm" disabled={creating}>
              {creating ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      {editingUser && (
        <form className="panel" onSubmit={handleSaveEdit} style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="eyebrow">Editing: {editingUser.email}</div>
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 12, padding: 0 }}
              onClick={() => setEditingUser(null)}
            >
              Cancel
            </button>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="eu_name">Full Name</label>
              <input
                id="eu_name"
                className="input"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="eu_email">Email</label>
              <input
                id="eu_email"
                type="email"
                className="input"
                required
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="eu_phone">Phone</label>
              <input
                id="eu_phone"
                className="input"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="eu_password">Reset Password (Optional)</label>
              <PasswordInput
                id="eu_password"
                minLength={8}
                placeholder="Leave blank to keep existing"
                value={editForm.password}
                onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2" style={{ alignItems: 'end' }}>
            <div className="field">
              <label htmlFor="eu_role">Role</label>
              <select
                id="eu_role"
                className="select"
                disabled={Number(currentAdmin?.id) === Number(editingUser.id)}
                value={editForm.role}
                onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
              >
                <option value="customer">Customer</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, minHeight: 42 }}>
              <input
                type="checkbox"
                checked={editForm.is_verified}
                onChange={(e) => setEditForm({ ...editForm, is_verified: e.target.checked })}
              />
              Email verified
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-sm" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingUser(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="shop-toolbar" style={{ marginBottom: 0 }}>
        <div className="pill-group" role="group" aria-label="Filter users by role">
          {ROLE_FILTERS.map((role) => (
            <button
              key={role || 'all'}
              type="button"
              className={`pill ${roleFilter === role ? 'active' : ''}`}
              style={{ textTransform: 'uppercase' }}
              onClick={() => setRoleFilter(role)}
            >
              {role || 'All'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: 8, width: 'min(340px, 100%)' }}>
          <input
            type="search"
            className="input"
            placeholder="Search name or email..."
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
          />
          <button type="submit" className="btn btn-sm">
            Search
          </button>
        </form>
      </div>

      {loading ? (
        <p className="eyebrow">Loading user accounts...</p>
      ) : error ? (
        <div className="alert alert-error">{error}</div>
      ) : users.length === 0 ? (
        <div className="panel" style={{ color: 'var(--ink-muted)' }}>
          No user accounts matched your filter.
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Auth &amp; Status</th>
                <th>Role</th>
                <th>Orders</th>
                <th>Total Spent</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = Number(currentAdmin?.id) === Number(u.id);
                const isVerified = Boolean(u.email_verified_at);
                const initial = (u.name || u.email || '?').charAt(0).toUpperCase();

                return (
                  <tr key={u.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {u.avatar_url ? (
                          <img
                            src={u.avatar_url}
                            alt={u.name}
                            referrerPolicy="no-referrer"
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: '50%',
                              objectFit: 'cover',
                              border: '1px solid var(--border)',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: '50%',
                              background: 'var(--surface-muted)',
                              border: '1px solid var(--border)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontFamily: 'var(--font-display)',
                              fontWeight: 700,
                              fontSize: 13,
                              flexShrink: 0,
                            }}
                          >
                            {initial}
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {u.name} {isSelf && <span className="eyebrow">(You)</span>}
                          </div>
                          <div className="eyebrow" style={{ textTransform: 'none', letterSpacing: 0 }}>
                            {u.email}
                            {u.phone ? ` · ${u.phone}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <span className="status-tag">{u.auth_provider || 'local'}</span>
                        <span className={`status-tag ${isVerified ? 'ok' : 'warn'}`}>
                          {isVerified ? 'Verified' : 'Unverified'}
                        </span>
                      </div>
                    </td>

                    <td>
                      <span className={`status-tag ${u.role === 'admin' ? 'ok' : ''}`}>{u.role}</span>
                    </td>

                    <td className="mono">{u.order_count}</td>
                    <td className="mono">{formatPeso(u.total_spent)}</td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-muted)', fontSize: 13 }}>
                      {formatJoinDate(u.created_at)}
                    </td>

                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setShowCreate(false);
                            startEdit(u);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={!isSelf ? { color: 'var(--danger)', borderColor: 'var(--danger-border)' } : undefined}
                          disabled={isSelf || busyId === u.id}
                          title={isSelf ? 'You cannot delete your own account' : undefined}
                          onClick={() => handleDeleteUser(u)}
                        >
                          {isSelf ? 'Self' : busyId === u.id ? '...' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
