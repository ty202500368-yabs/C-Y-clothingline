import { useEffect, useRef } from 'react';

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

export function GoogleSignInButton({ onCredential, onError, disabled = false }) {
  const containerRef = useRef(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || disabled) {
      return undefined;
    }

    let cancelled = false;
    let timerId = null;

    const tryRender = () => {
      if (cancelled || !containerRef.current) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi) {
        timerId = window.setTimeout(tryRender, 200);
        return;
      }

      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response?.credential) {
            callbackRef.current?.(response.credential);
          } else {
            onError?.('Google did not return a valid credential.');
          }
        },
      });

      containerRef.current.innerHTML = '';
      gsi.renderButton(containerRef.current, {
        theme: 'outline',
        size: 'large',
        type: 'standard',
        shape: 'rectangular',
        text: 'continue_with',
        width: Math.min(380, containerRef.current.offsetWidth || 360),
      });
    };

    tryRender();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [disabled, onError]);

  if (!GOOGLE_CLIENT_ID) {
    return (
      <div
        style={{
          padding: '10px 12px',
          border: '1px dashed var(--border)',
          fontSize: 12,
          color: 'var(--ink-muted)',
          textAlign: 'center',
        }}
      >
        Google Sign-In ready — set <span className="mono">VITE_GOOGLE_CLIENT_ID</span> in{' '}
        <span className="mono">frontend/.env</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      style={{
        display: 'flex',
        justifyContent: 'center',
        minHeight: 44,
        opacity: disabled ? 0.5 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
      }}
    />
  );
}
