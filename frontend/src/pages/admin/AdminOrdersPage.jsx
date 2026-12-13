import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useStore } from '../../context/StoreContext';
import { formatPeso } from '../../utils/currency';

const STATUS_TABS = ['', 'pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'];

export function AdminOrdersPage() {
  const { showToast, confirm } = useStore();
  const [searchParams] = useSearchParams();

  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 1 });
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [formState, setFormState] = useState({
    status: 'pending',
    payment_status: 'unpaid',
    tracking_number: '',
  });
  const [saving, setSaving] = useState(false);

  const loadOrders = useCallback(() => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (page > 1) params.set('page', String(page));
    const qs = params.toString() ? `?${params.toString()}` : '';
    apiRequest(`/api/admin/orders${qs}`)
      .then((res) => {
        setOrders(res.orders || []);
        setPagination(res.pagination || { page: 1, total: 0, total_pages: 1 });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [statusFilter, page]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const openOrder = useCallback(async (orderId) => {
    try {
      const res = await apiRequest(`/api/admin/orders/${orderId}`);
      const ord = res.order;
      setSelectedOrder(ord);
      setFormState({
        status: ord.status,
        payment_status: ord.payment_status,
        tracking_number: ord.tracking_number || '',
      });
    } catch (err) {
      showToast(err.message);
    }
  }, [showToast]);

  useEffect(() => {
    const preselected = searchParams.get('selected');
    if (preselected) {
      openOrder(Number(preselected));
    }
  }, [searchParams, openOrder]);

  const handleUpdateOrder = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;

    const isCancellation =
      formState.status === 'cancelled' &&
      !['cancelled', 'refunded'].includes(selectedOrder.status);
    const isDanger = isCancellation || formState.status === 'refunded';

    const ok = await confirm({
      eyebrow: 'Order Fulfillment',
      title: isCancellation
        ? `Cancel order ${selectedOrder.order_number}?`
        : `Update order ${selectedOrder.order_number}?`,
      message: isCancellation
        ? 'Cancelling this order will automatically restore all ordered quantities back to SKU stock.'
        : 'Confirm the updated order and payment status before saving.',
      details: [
        { label: 'Order #', value: selectedOrder.order_number, mono: true },
        { label: 'Status', value: `${selectedOrder.status} → ${formState.status}`, mono: true },
        {
          label: 'Payment',
          value: `${selectedOrder.payment_status} → ${formState.payment_status}`,
          mono: true,
        },
        ...(formState.tracking_number.trim()
          ? [{ label: 'Tracking #', value: formState.tracking_number.trim(), mono: true }]
          : []),
      ],
      confirmLabel: isCancellation ? 'Cancel & Restock' : 'Save Update',
      tone: isDanger ? 'danger' : 'default',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const res = await apiRequest(`/api/admin/orders/${selectedOrder.id}/status`, {
        method: 'PATCH',
        body: formState,
      });
      setSelectedOrder(res.order);
      showToast('Order updated');
      loadOrders();
    } catch (err) {
      showToast(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="pill-group" role="group" aria-label="Filter orders by status">
        {STATUS_TABS.map((st) => (
          <button
            key={st || 'all'}
            type="button"
            className={`pill ${statusFilter === st ? 'active' : ''}`}
            style={{ textTransform: 'uppercase' }}
            onClick={() => {
              setStatusFilter(st);
              setPage(1);
            }}
          >
            {st || 'All'}
          </button>
        ))}
      </div>

      <div className="split-layout">
        <div>
          {loading ? (
            <p className="eyebrow">Loading orders...</p>
          ) : error ? (
            <div className="alert alert-error">{error}</div>
          ) : orders.length === 0 ? (
            <div className="panel" style={{ color: 'var(--ink-muted)' }}>
              No orders found for this filter.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th>Payment</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((ord) => (
                    <tr
                      key={ord.id}
                      style={{
                        cursor: 'pointer',
                        background: selectedOrder?.id === ord.id ? 'var(--surface-muted)' : undefined,
                      }}
                      onClick={() => openOrder(ord.id)}
                    >
                      <td className="mono">{ord.order_number}</td>
                      <td>
                        <div>{ord.shipping_name}</div>
                        <div className="eyebrow">{ord.customer_email || ord.guest_email}</div>
                      </td>
                      <td>
                        <span className={`status-tag ${ord.status === 'cancelled' ? 'danger' : ''}`}>
                          {ord.status}
                        </span>
                      </td>
                      <td>
                        <span className={`status-tag ${ord.payment_status === 'paid' ? 'ok' : ''}`}>
                          {ord.payment_status}
                        </span>
                      </td>
                      <td className="mono">{formatPeso(ord.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pagination.total_pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="eyebrow">
                Page {pagination.page} of {pagination.total_pages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>

        <aside className="panel" style={{ display: 'grid', gap: 16 }}>
          {!selectedOrder ? (
            <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
              Select an order from the list to inspect items and update fulfillment status.
            </p>
          ) : (
            <>
              <div>
                <div className="eyebrow">Selected Order</div>
                <strong className="mono" style={{ fontSize: 18 }}>
                  {selectedOrder.order_number}
                </strong>
                <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>
                  {selectedOrder.shipping_name} · {selectedOrder.shipping_phone}
                  <br />
                  {selectedOrder.shipping_line1}, {selectedOrder.shipping_city}, {selectedOrder.shipping_state}{' '}
                  {selectedOrder.shipping_postal_code}
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gap: 8 }}>
                <div className="eyebrow">Items</div>
                {(selectedOrder.items || []).map((item) => (
                  <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span>
                      {item.product_name_snapshot} ({item.color_snapshot}/{item.size_snapshot}) × {item.quantity}
                    </span>
                    <span className="mono">{formatPeso(item.line_total)}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  <span>Total</span>
                  <span className="mono">{formatPeso(selectedOrder.total_amount)}</span>
                </div>
              </div>

              <form onSubmit={handleUpdateOrder} style={{ borderTop: '1px solid var(--border)', paddingTop: 14, display: 'grid', gap: 12 }}>
                {['cancelled', 'refunded'].includes(selectedOrder.status) && (
                  <div className="alert" style={{ fontSize: 12 }}>
                    Order status <strong>{selectedOrder.status}</strong> is final and locked to protect inventory counts.
                  </div>
                )}

                <div className="field">
                  <label htmlFor="ord_status">Order Status</label>
                  <select
                    id="ord_status"
                    className="select"
                    disabled={['cancelled', 'refunded'].includes(selectedOrder.status)}
                    value={formState.status}
                    onChange={(e) => setFormState({ ...formState, status: e.target.value })}
                  >
                    <option value="pending">Pending</option>
                    <option value="paid">Paid</option>
                    <option value="processing">Processing</option>
                    <option value="shipped">Shipped</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled (Restocks SKUs)</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="ord_pay">Payment Status</label>
                  <select
                    id="ord_pay"
                    className="select"
                    value={formState.payment_status}
                    onChange={(e) => setFormState({ ...formState, payment_status: e.target.value })}
                  >
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                    <option value="failed">Failed</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="ord_track">Tracking Number</label>
                  <input
                    id="ord_track"
                    className="input mono"
                    placeholder="Optional courier tracking #"
                    value={formState.tracking_number}
                    onChange={(e) => setFormState({ ...formState, tracking_number: e.target.value })}
                  />
                </div>

                {formState.status === 'cancelled' && selectedOrder.status !== 'cancelled' && (
                  <div className="alert" style={{ fontSize: 12 }}>
                    Saving as <strong>cancelled</strong> will automatically restore ordered quantities back to SKU stock.
                  </div>
                )}

                <button type="submit" className="btn btn-sm" disabled={saving}>
                  {saving ? 'Updating...' : 'Save Order Update'}
                </button>
              </form>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
