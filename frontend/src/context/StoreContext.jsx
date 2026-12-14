import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, getAuthToken, setAuthToken } from '../api/client';
import { ConfirmModal } from '../components/ConfirmModal';
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FLAT_RATE } from '../utils/currency';

const StoreContext = createContext(null);

const EMPTY_CART = {
  items: [],
  total_items: 0,
  subtotal: '0.00',
};

const DEFAULT_SHIPPING = {
  flat_rate: SHIPPING_FLAT_RATE,
  free_threshold: FREE_SHIPPING_THRESHOLD,
};

export function StoreProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
      return 'dark';
    }
    return 'light';
  });
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [categories, setCategories] = useState([]);
  const [shippingConfig, setShippingConfig] = useState(DEFAULT_SHIPPING);
  const [cart, setCart] = useState(EMPTY_CART);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const confirmResolverRef = useRef(null);

  const confirm = useCallback((options) => {
    if (confirmResolverRef.current) {
      confirmResolverRef.current(false);
    }
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState(options);
    });
  }, []);

  const handleConfirmClose = useCallback((accepted) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolver) {
      resolver(Boolean(accepted));
    }
  }, []);

  const showToast = useCallback((message) => {
    setToast(message);
    window.clearTimeout(window.__cyToastTimer);
    window.__cyToastTimer = window.setTimeout(() => setToast(''), 3000);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('cy_theme', next);
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const data = await apiRequest('/api/cart');
      setCart(data.cart || EMPTY_CART);
    } catch {
      // Keep UI usable even if API is offline initially
    }
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const [catData, cfgData] = await Promise.all([
        apiRequest('/api/categories'),
        apiRequest('/api/storefront/config').catch(() => null),
      ]);
      setCategories(catData.categories || []);
      if (cfgData?.shipping) {
        setShippingConfig({
          flat_rate: Number(cfgData.shipping.flat_rate ?? SHIPPING_FLAT_RATE),
          free_threshold: Number(cfgData.shipping.free_threshold ?? FREE_SHIPPING_THRESHOLD),
        });
      }
    } catch {
      setCategories([]);
    }

    if (getAuthToken()) {
      try {
        const me = await apiRequest('/api/auth/me');
        setUser(me.user);
      } catch {
        setAuthToken(null);
        setUser(null);
      }
    }

    await refreshCart();
    setAuthReady(true);
  }, [refreshCart]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const applyAuthenticatedSession = useCallback(
    (data, toastMessage) => {
      setAuthToken(data.token);
      setUser(data.user);
      setCart(data.cart || EMPTY_CART);
      if (toastMessage) {
        showToast(toastMessage);
      }
      return data;
    },
    [showToast]
  );

  const login = async (email, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    if (data.requires_verification) {
      return data;
    }
    return applyAuthenticatedSession(data, `Welcome back, ${data.user.name}`);
  };

  const register = async (form) => {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: form,
    });
    if (data.requires_verification) {
      return data;
    }
    return applyAuthenticatedSession(data, 'Account created');
  };

  const loginWithGoogle = async (credential) => {
    const data = await apiRequest('/api/auth/google', {
      method: 'POST',
      body: { credential },
    });
    if (data.requires_verification) {
      return data;
    }
    return applyAuthenticatedSession(data, `Welcome, ${data.user.name}`);
  };

  const verifyEmailCode = async (challengeToken, code) => {
    const data = await apiRequest('/api/auth/verify-code', {
      method: 'POST',
      body: { challenge_token: challengeToken, code },
    });
    return applyAuthenticatedSession(data, `Welcome, ${data.user.name}`);
  };

  const resendEmailCode = async (challengeToken) => {
    const data = await apiRequest('/api/auth/resend-code', {
      method: 'POST',
      body: { challenge_token: challengeToken },
    });
    showToast('New verification code sent');
    return data;
  };

  const requestPasswordReset = async (email) => {
    return apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    });
  };

  const confirmPasswordReset = async (challengeToken, code, password, passwordConfirmation) => {
    const data = await apiRequest('/api/auth/reset-password', {
      method: 'POST',
      body: {
        challenge_token: challengeToken,
        code,
        password,
        password_confirmation: passwordConfirmation,
      },
    });
    showToast('Password updated. You can now sign in.');
    return data;
  };

  const logout = async () => {
    setAuthToken(null);
    setUser(null);
    await refreshCart();
    showToast('Signed out');
  };

  const addToCart = async (variantId, quantity = 1) => {
    const data = await apiRequest('/api/cart/items', {
      method: 'POST',
      body: { variant_id: variantId, quantity },
    });
    setCart(data.cart);
    setCartOpen(true);
    showToast('Added to bag');
  };

  const updateCartItem = async (itemId, quantity) => {
    const data = await apiRequest(`/api/cart/items/${itemId}`, {
      method: 'PATCH',
      body: { quantity },
    });
    setCart(data.cart);
  };

  const removeCartItem = async (itemId) => {
    const data = await apiRequest(`/api/cart/items/${itemId}`, {
      method: 'DELETE',
    });
    setCart(data.cart);
    showToast('Item removed');
  };

  return (
    <StoreContext.Provider
      value={{
        user,
        authReady,
        categories,
        shippingConfig,
        cart,
        cartOpen,
        setCartOpen,
        toast,
        showToast,
        theme,
        toggleTheme,
        confirm,
        refreshCart,
        login,
        register,
        loginWithGoogle,
        verifyEmailCode,
        resendEmailCode,
        requestPasswordReset,
        confirmPasswordReset,
        logout,
        addToCart,
        updateCartItem,
        removeCartItem,
      }}
    >
      {children}
      <ConfirmModal state={confirmState} onClose={handleConfirmClose} />
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within StoreProvider');
  }
  return ctx;
}
