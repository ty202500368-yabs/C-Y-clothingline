import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useStore } from '../context/StoreContext';
import { formatPeso } from '../utils/currency';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PasswordInput } from '../components/PasswordInput';

const EMPTY_ADDRESS = {
  label: 'Home',
  recipient_name: '',
  phone: '',
  street_line1: '',
  street_line2: '',
  city: '',
  state_province: '',
  postal_code: '',
  country: 'United States',
  is_default: true,
};

export function AccountPage() {
  const {
    user,
    login,
    register,
    loginWithGoogle,
    verifyEmailCode,
    resendEmailCode,
    requestPasswordReset,
    confirmPasswordReset,
    logout,
    showToast,
    confirm,
  } = useStore();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const rawRedirect = searchParams.get('redirect') || '';
  const redirectTarget = rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '';

  const [mode, setMode] = useState('login');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [otpChallenge, setOtpChallenge] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [resetChallenge, setResetChallenge] = useState(null);
  const [resetForm, setResetForm] = useState({ code: '', password: '', passwordConfirmation: '' });
  const [resending, setResending] = useState(false);

  const [orders, setOrders] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [showAddressForm, setShowAddressForm] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiRequest('/api/orders').then((d) => setOrders(d.orders || [])).catch(() => {});
    apiRequest('/api/addresses').then((d) => setAddresses(d.addresses || [])).catch(() => {});
  }, [user]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const result =
        mode === 'login' ? await login(authForm.email, authForm.password) : await register(authForm);
      if (result?.requires_verification) {
        setOtpChallenge(result);
        setOtpCode('');
      } else if (redirectTarget) {
        navigate(redirectTarget);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRequestPasswordReset = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const result = await requestPasswordReset(authForm.email);
      setResetChallenge(result);
      setResetForm({ code: '', password: '', passwordConfirmation: '' });
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!resetChallenge) return;
    setAuthError('');
    if (resetForm.password !== resetForm.passwordConfirmation) {
      setAuthError('New passwords do not match.');
      return;
    }

    setAuthLoading(true);
    try {
      await confirmPasswordReset(
        resetChallenge.challenge_token,
        resetForm.code,
        resetForm.password,
        resetForm.passwordConfirmation
      );
      setResetChallenge(null);
      setResetForm({ code: '', password: '', passwordConfirmation: '' });
      setMode('login');
      setAuthForm((prev) => ({ ...prev, password: '' }));
      setAuthSuccess('Password reset successfully. Sign in with your new password.');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendResetOtp = async () => {
    if (!resetChallenge) return;
    setAuthError('');
    setResending(true);
    try {
      const res = await resendEmailCode(resetChallenge.challenge_token);
      setResetChallenge((prev) => (prev ? { ...prev, delivery: res.delivery } : prev));
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setResending(false);
    }
  };

  const handleGoogleCredential = async (credential) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const result = await loginWithGoogle(credential);
      if (result?.requires_verification) {
        setOtpChallenge(result);
        setOtpCode('');
      } else if (redirectTarget) {
        navigate(redirectTarget);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setAuthError('');
    setAuthLoading(true);
    try {
      await verifyEmailCode(otpChallenge.challenge_token, otpCode);
      setOtpChallenge(null);
      setOtpCode('');
      if (redirectTarget) {
        navigate(redirectTarget);
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpChallenge) return;
    setAuthError('');
    setResending(true);
    try {
      const res = await resendEmailCode(otpChallenge.challenge_token);
      setOtpChallenge((prev) => (prev ? { ...prev, delivery: res.delivery } : prev));
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setResending(false);
    }
  };

  const handleCreateAddress = async (e) => {
    e.preventDefault();
    try {
      const data = await apiRequest('/api/addresses', { method: 'POST', body: addressForm });
      setAddresses((prev) => {
        const cleaned = addressForm.is_default ? prev.map((a) => ({ ...a, is_default: 0 })) : prev;
        return [data.address, ...cleaned];
      });
      setAddressForm(EMPTY_ADDRESS);
      setShowAddressForm(false);
      showToast('Address saved');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteAddress = async (addr) => {
    const ok = await confirm({
      eyebrow: 'Saved Addresses',
      title: 'Delete saved address?',
      message: `Remove "${addr.label || 'Saved Address'}" (${addr.street_line1}, ${addr.city}) from your account?`,
      confirmLabel: 'Delete Address',
      tone: 'danger',
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/addresses/${addr.id}`, { method: 'DELETE' });
      setAddresses((prev) => prev.filter((a) => a.id !== addr.id));
      showToast('Address removed');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleLogout = async () => {
    const ok = await confirm({
      eyebrow: 'Account Session',
      title: 'Sign out of C&Y ClothingLine?',
      message:
        user?.role === 'admin'
          ? 'You will be signed out of your administrator session and returned to the storefront.'
          : 'You can sign back in anytime. Guest items in your bag remain saved on this device.',
      confirmLabel: 'Sign Out',
    });
    if (!ok) return;
    await logout();
  };

  if (!user) {
    if (otpChallenge) {
      return (
        <div className="container section" style={{ maxWidth: 540 }}>
          <div className="panel" style={{ display: 'grid', gap: 18 }}>
            <div>
              <div className="eyebrow">Email Verification</div>
              <h1 className="section-title" style={{ marginTop: 4, fontSize: 24 }}>
                Enter Authentication Code
              </h1>
              <p style={{ margin: '8px 0 0', color: 'var(--ink-muted)', fontSize: 14 }}>
                We sent a 6-digit code to <strong>{otpChallenge.email}</strong>.
              </p>
              {otpChallenge.delivery === 'log' && (
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>
                  SMTP not configured yet — dev code saved to{' '}
                  <span className="mono">backend/storage/mail.log</span>.
                </p>
              )}
            </div>

            {authError && <div className="alert alert-error">{authError}</div>}

            <form onSubmit={handleVerifyOtp} style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label htmlFor="otp_code">6-Digit Code</label>
                <input
                  id="otp_code"
                  className="input mono"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  placeholder="000000"
                  style={{ textAlign: 'center', fontSize: 22, letterSpacing: '0.28em' }}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>

              <button type="submit" className="btn btn-full" disabled={authLoading || otpCode.length !== 6}>
                {authLoading ? 'Verifying...' : 'Verify & Continue'}
              </button>
            </form>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: 0 }}
                disabled={resending}
                onClick={handleResendOtp}
              >
                {resending ? 'Sending...' : 'Resend Code'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: 0, color: 'var(--ink-muted)' }}
                onClick={() => {
                  setOtpChallenge(null);
                  setAuthError('');
                }}
              >
                Back to Sign In
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (resetChallenge) {
      return (
        <div className="container section" style={{ maxWidth: 540 }}>
          <div className="panel" style={{ display: 'grid', gap: 18 }}>
            <div>
              <div className="eyebrow">Password Reset</div>
              <h1 className="section-title" style={{ marginTop: 4, fontSize: 24 }}>
                Enter Code & New Password
              </h1>
              <p style={{ margin: '8px 0 0', color: 'var(--ink-muted)', fontSize: 14 }}>
                We sent a 6-digit verification code to <strong>{resetChallenge.email}</strong>.
              </p>
              {resetChallenge.delivery === 'log' && (
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>
                  SMTP not configured yet — dev code saved to{' '}
                  <span className="mono">backend/storage/mail.log</span>.
                </p>
              )}
            </div>

            {authError && <div className="alert alert-error">{authError}</div>}

            <form onSubmit={handleResetPasswordSubmit} style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label htmlFor="reset_otp_code">6-Digit Code</label>
                <input
                  id="reset_otp_code"
                  className="input mono"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  placeholder="000000"
                  style={{ textAlign: 'center', fontSize: 22, letterSpacing: '0.28em' }}
                  value={resetForm.code}
                  onChange={(e) =>
                    setResetForm((prev) => ({
                      ...prev,
                      code: e.target.value.replace(/\D/g, '').slice(0, 6),
                    }))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="reset_new_password">New Password</label>
                <PasswordInput
                  id="reset_new_password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={resetForm.password}
                  onChange={(e) =>
                    setResetForm((prev) => ({ ...prev, password: e.target.value }))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="reset_confirm_password">Confirm New Password</label>
                <PasswordInput
                  id="reset_confirm_password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={resetForm.passwordConfirmation}
                  onChange={(e) =>
                    setResetForm((prev) => ({ ...prev, passwordConfirmation: e.target.value }))
                  }
                />
              </div>

              <button
                type="submit"
                className="btn btn-full"
                disabled={authLoading || resetForm.code.length !== 6}
              >
                {authLoading ? 'Resetting...' : 'Reset Password'}
              </button>
            </form>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: 0 }}
                disabled={resending}
                onClick={handleResendResetOtp}
              >
                {resending ? 'Sending...' : 'Resend Code'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: 0, color: 'var(--ink-muted)' }}
                onClick={() => {
                  setResetChallenge(null);
                  setMode('login');
                  setAuthError('');
                }}
              >
                Back to Sign In
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (mode === 'forgot') {
      return (
        <div className="container section" style={{ maxWidth: 540 }}>
          <div className="panel" style={{ display: 'grid', gap: 18 }}>
            <div>
              <div className="eyebrow">Account Recovery</div>
              <h1 className="section-title" style={{ marginTop: 4, fontSize: 24 }}>
                Forgot Password
              </h1>
              <p style={{ margin: '8px 0 0', color: 'var(--ink-muted)', fontSize: 14 }}>
                Enter the email address you used to sign up and we&apos;ll send a 6-digit reset code.
              </p>
            </div>

            {authError && <div className="alert alert-error">{authError}</div>}

            <form onSubmit={handleRequestPasswordReset} style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label htmlFor="forgot_email">Email</label>
                <input
                  id="forgot_email"
                  type="email"
                  className="input"
                  required
                  value={authForm.email}
                  onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                />
              </div>

              <button type="submit" className="btn btn-full" disabled={authLoading}>
                {authLoading ? 'Sending...' : 'Send Reset Code'}
              </button>
            </form>

            <div>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 12, padding: 0, color: 'var(--ink-muted)' }}
                onClick={() => {
                  setMode('login');
                  setAuthError('');
                }}
              >
                Back to Sign In
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="container section" style={{ maxWidth: 540 }}>
        <div className="panel" style={{ display: 'grid', gap: 20 }}>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'login' ? '' : 'btn-outline'}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode('login');
                setAuthError('');
                setAuthSuccess('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'register' ? '' : 'btn-outline'}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode('register');
                setAuthError('');
                setAuthSuccess('');
              }}
            >
              Create Account
            </button>
          </div>

          {redirectTarget && (
            <div className="alert" style={{ fontSize: 13 }}>
              Please sign in or create an account first to continue.
            </div>
          )}

          {authSuccess && <div className="alert alert-success">{authSuccess}</div>}
          {authError && <div className="alert alert-error">{authError}</div>}

          <form onSubmit={handleAuthSubmit} style={{ display: 'grid', gap: 14 }}>
            {mode === 'register' && (
              <>
                <div className="field">
                  <label htmlFor="reg_name">Full Name</label>
                  <input
                    id="reg_name"
                    className="input"
                    required
                    value={authForm.name}
                    onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="reg_phone">Phone (Optional)</label>
                  <input
                    id="reg_phone"
                    className="input"
                    value={authForm.phone}
                    onChange={(e) => setAuthForm({ ...authForm, phone: e.target.value })}
                  />
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="auth_email">Email</label>
              <input
                id="auth_email"
                type="email"
                className="input"
                required
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />
            </div>

            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="auth_password">Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 12, padding: 0, color: 'var(--ink-muted)' }}
                    onClick={() => {
                      setMode('forgot');
                      setAuthError('');
                      setAuthSuccess('');
                    }}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <PasswordInput
                id="auth_password"
                required
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />
            </div>

            <button type="submit" className="btn btn-full" disabled={authLoading}>
              {authLoading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
            <span className="eyebrow">OR</span>
            <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          </div>

          <GoogleSignInButton
            onCredential={handleGoogleCredential}
            onError={setAuthError}
            disabled={authLoading}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="container section" style={{ display: 'grid', gap: 28 }}>
      <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div className="eyebrow">{user.role} Account</div>
          <h1 className="section-title" style={{ marginTop: 4 }}>
            {user.name}
          </h1>
          <div style={{ color: 'var(--ink-muted)', fontSize: 14 }}>{user.email}</div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {user.role === 'admin' && (
            <Link to="/admin" className="btn btn-outline btn-sm">
              Admin Dashboard
            </Link>
          )}
          <button type="button" className="btn btn-outline btn-sm" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </div>

      <div className="split-layout">
        <div className="panel" style={{ display: 'grid', gap: 16 }}>
          <div className="eyebrow">Order History</div>
          {orders.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--ink-muted)' }}>You have not placed any orders yet.</p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {orders.map((order) => (
                <Link
                  key={order.id}
                  to={`/orders/${order.order_number}`}
                  className="studio-choice"
                  style={{ justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div>
                    <strong className="mono" style={{ fontSize: 14 }}>
                      {order.order_number}
                    </strong>
                    <div className="eyebrow" style={{ marginTop: 4 }}>
                      Status: {order.status} · Payment: {order.payment_status}
                    </div>
                  </div>
                  <strong className="mono">{formatPeso(order.total_amount)}</strong>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="panel" style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="eyebrow">Saved Addresses</div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setShowAddressForm((v) => !v)}
            >
              {showAddressForm ? 'Cancel' : 'Add Address'}
            </button>
          </div>

          {showAddressForm && (
            <form onSubmit={handleCreateAddress} style={{ display: 'grid', gap: 10, paddingBottom: 14, borderBottom: '1px solid var(--border)' }}>
              <div className="form-grid-2">
                <input
                  className="input"
                  placeholder="Label (Home)"
                  value={addressForm.label}
                  onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
                />
                <input
                  className="input"
                  required
                  placeholder="Recipient Name"
                  value={addressForm.recipient_name}
                  onChange={(e) => setAddressForm({ ...addressForm, recipient_name: e.target.value })}
                />
              </div>
              <input
                className="input"
                required
                placeholder="Phone"
                value={addressForm.phone}
                onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })}
              />
              <input
                className="input"
                required
                placeholder="Street Address"
                value={addressForm.street_line1}
                onChange={(e) => setAddressForm({ ...addressForm, street_line1: e.target.value })}
              />
              <div className="form-grid-2">
                <input
                  className="input"
                  required
                  placeholder="City"
                  value={addressForm.city}
                  onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                />
                <input
                  className="input"
                  required
                  placeholder="State / Province"
                  value={addressForm.state_province}
                  onChange={(e) => setAddressForm({ ...addressForm, state_province: e.target.value })}
                />
              </div>
              <div className="form-grid-2">
                <input
                  className="input"
                  required
                  placeholder="Postal Code"
                  value={addressForm.postal_code}
                  onChange={(e) => setAddressForm({ ...addressForm, postal_code: e.target.value })}
                />
                <input
                  className="input"
                  required
                  placeholder="Country"
                  value={addressForm.country}
                  onChange={(e) => setAddressForm({ ...addressForm, country: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-sm">
                Save Address
              </button>
            </form>
          )}

          {addresses.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>No saved addresses.</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="studio-choice"
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    fontSize: 14,
                    cursor: 'default',
                  }}
                >
                  <div>
                    <strong>{addr.label || 'Address'}</strong>{' '}
                    {Number(addr.is_default) === 1 && <span className="eyebrow">· Default</span>}
                    <div>{addr.recipient_name}</div>
                    <div style={{ color: 'var(--ink-muted)' }}>
                      {addr.street_line1}, {addr.city}, {addr.state_province} {addr.postal_code}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ alignSelf: 'start', fontSize: 12, color: 'var(--danger)' }}
                    onClick={() => handleDeleteAddress(addr)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
