import { useCallback, useEffect, useState } from 'react';
import { apiRequest, apiUpload } from '../../api/client';
import { useStore } from '../../context/StoreContext';
import { ProductImage } from '../../components/ProductImage';
import { formatPeso } from '../../utils/currency';
import { validateImageFile } from '../../utils/media';

const INITIAL_PRODUCT = {
  name: '',
  category_id: '',
  base_price: '',
  fit_type: 'Boxy',
  status: 'active',
  description: '',
  material_care: '',
  sku: '',
  size: 'M',
  color_name: 'Washed Black',
  color_hex: '#1C1C1C',
  stock_qty: '10',
};

const EMPTY_VARIANT = {
  sku: '',
  size: 'M',
  color_name: 'Washed Black',
  color_hex: '#1C1C1C',
  price_override: '',
  stock_qty: '10',
  low_stock_threshold: '5',
};

export function AdminProductsPage() {
  const { categories, showToast, confirm } = useStore();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [newProduct, setNewProduct] = useState(INITIAL_PRODUCT);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [creating, setCreating] = useState(false);

  const [expandedId, setExpandedId] = useState(null);
  const [newVariant, setNewVariant] = useState(EMPTY_VARIANT);
  const [stockDrafts, setStockDrafts] = useState({});

  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const clearSelectedPhoto = () => {
    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(null);
    setPhotoPreview('');
  };

  const handleNewProductPhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      clearSelectedPhoto();
      return;
    }
    if (!validateImageFile(file, showToast)) {
      e.target.value = '';
      clearSelectedPhoto();
      return;
    }
    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const loadProducts = useCallback(() => {
    setLoading(true);
    setError('');
    apiRequest('/api/admin/products')
      .then((res) => {
        const list = res.products || [];
        setProducts(list);
        const drafts = {};
        for (const p of list) {
          for (const v of p.variants || []) {
            drafts[v.id] = String(v.stock_qty);
          }
        }
        setStockDrafts(drafts);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const payload = {
        name: newProduct.name.trim(),
        category_id: newProduct.category_id ? Number(newProduct.category_id) : null,
        base_price: Number(newProduct.base_price),
        fit_type: newProduct.fit_type.trim(),
        status: newProduct.status,
        description: newProduct.description.trim(),
        material_care: newProduct.material_care.trim(),
      };

      if (newProduct.sku.trim()) {
        payload.variants = [
          {
            sku: newProduct.sku.trim(),
            size: newProduct.size.trim(),
            color_name: newProduct.color_name.trim(),
            color_hex: newProduct.color_hex.trim(),
            stock_qty: Number(newProduct.stock_qty || 0),
          },
        ];
      }

      const created = await apiRequest('/api/admin/products', { method: 'POST', body: payload });
      const createdId = created?.product?.id;

      if (photoFile && createdId) {
        const fd = new FormData();
        fd.append('image', photoFile);
        fd.append('is_primary', '1');
        try {
          await apiUpload(`/api/admin/products/${createdId}/images`, fd);
          showToast('Garment and photo saved');
        } catch (uploadErr) {
          showToast(`Garment created, but photo upload failed: ${uploadErr.message}`);
        }
      } else {
        showToast('Garment created');
      }

      setNewProduct(INITIAL_PRODUCT);
      clearSelectedPhoto();
      setShowCreate(false);
      loadProducts();
    } catch (err) {
      showToast(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (product, nextStatus) => {
    if (nextStatus === product.status) return;
    if (nextStatus === 'archived' || (product.status === 'active' && nextStatus !== 'active')) {
      const ok = await confirm({
        eyebrow: 'Product Visibility',
        title: `${nextStatus === 'archived' ? 'Archive' : 'Hide'} "${product.name}"?`,
        message:
          nextStatus === 'archived'
            ? 'Archiving removes this garment from the public storefront.'
            : 'Moving this garment to draft hides it from shoppers until set back to active.',
        confirmLabel: nextStatus === 'archived' ? 'Archive Garment' : 'Set as Draft',
        tone: nextStatus === 'archived' ? 'danger' : 'default',
      });
      if (!ok) return;
    }

    try {
      await apiRequest(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      showToast('Product status updated');
      loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSaveVariantStock = async (variant) => {
    const qty = Number(stockDrafts[variant.id]);
    if (!Number.isInteger(qty) || qty < 0) {
      showToast('Enter a valid non-negative integer');
      return;
    }

    const oldQty = Number(variant.stock_qty);
    if (qty === oldQty) {
      showToast('No stock change to save');
      return;
    }

    const ok = await confirm({
      eyebrow: 'Update SKU Stock',
      title: `Update ${variant.sku} stock?`,
      message:
        qty === 0
          ? 'Setting stock to 0 marks this size/color as Out of Stock for shoppers.'
          : 'This will update stock quantity and record an inventory audit entry.',
      details: [
        { label: 'Variant', value: `${variant.color_name} · ${variant.size}` },
        { label: 'Stock Change', value: `${oldQty} → ${qty}`, mono: true },
      ],
      confirmLabel: qty === 0 ? 'Set Out of Stock' : 'Save Stock',
      tone: qty === 0 ? 'danger' : 'default',
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/admin/variants/${variant.id}`, {
        method: 'PATCH',
        body: {
          stock_qty: qty,
          adjustment_notes: 'Admin console stock update',
        },
      });
      showToast('Stock updated');
      loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleToggleVariantActive = async (variant) => {
    const currentlyActive = Number(variant.is_active) === 1;
    const ok = await confirm({
      eyebrow: 'SKU Visibility',
      title: `${currentlyActive ? 'Disable' : 'Enable'} SKU ${variant.sku}?`,
      message: currentlyActive
        ? 'Shoppers will no longer be able to select or purchase this size/color variant.'
        : 'This size/color variant will become available on the storefront again.',
      confirmLabel: currentlyActive ? 'Disable SKU' : 'Enable SKU',
      tone: currentlyActive ? 'danger' : 'default',
    });
    if (!ok) return;

    try {
      await apiRequest(`/api/admin/variants/${variant.id}`, {
        method: 'PATCH',
        body: { is_active: currentlyActive ? 0 : 1 },
      });
      showToast('Variant visibility updated');
      loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleAddVariant = async (e, productId) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/admin/products/${productId}/variants`, {
        method: 'POST',
        body: {
          ...newVariant,
          stock_qty: Number(newVariant.stock_qty || 0),
          low_stock_threshold: Number(newVariant.low_stock_threshold || 5),
        },
      });
      showToast('SKU variant added');
      setNewVariant(EMPTY_VARIANT);
      loadProducts();
    } catch (err) {
      showToast(err.message);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="eyebrow">Catalog &amp; Inventory ({products.length} garments)</div>
        <button type="button" className="btn btn-sm" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? 'Close Form' : 'New Garment'}
        </button>
      </div>

      {showCreate && (
        <form className="panel" onSubmit={handleCreateProduct} style={{ display: 'grid', gap: 14 }}>
          <div className="eyebrow">Create New Garment</div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="np_name">Garment Name</label>
              <input
                id="np_name"
                className="input"
                required
                value={newProduct.name}
                onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="np_cat">Category</label>
              <select
                id="np_cat"
                className="select"
                value={newProduct.category_id}
                onChange={(e) => setNewProduct({ ...newProduct, category_id: e.target.value })}
              >
                <option value="">Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="np_price">Base Price (₱)</label>
              <input
                id="np_price"
                type="number"
                step="0.01"
                min="0"
                className="input"
                required
                value={newProduct.base_price}
                onChange={(e) => setNewProduct({ ...newProduct, base_price: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="np_fit">Fit Type</label>
              <input
                id="np_fit"
                className="input"
                placeholder="Boxy / Oversized / Relaxed"
                value={newProduct.fit_type}
                onChange={(e) => setNewProduct({ ...newProduct, fit_type: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="np_status">Status</label>
              <select
                id="np_status"
                className="select"
                value={newProduct.status}
                onChange={(e) => setNewProduct({ ...newProduct, status: e.target.value })}
              >
                <option value="active">Active (Visible in Shop)</option>
                <option value="draft">Draft (Hidden)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="np_img">Primary Photo Upload (JPG, PNG, WebP · Max 5MB)</label>
              <input
                id="np_img"
                type="file"
                className="input"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleNewProductPhotoChange}
              />
              {photoPreview && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 }}>
                  <img
                    src={photoPreview}
                    alt="Selected garment preview"
                    style={{ width: 56, height: 72, objectFit: 'cover', border: '1px solid var(--border)' }}
                  />
                  <div style={{ display: 'grid', gap: 4 }}>
                    <span className="eyebrow" style={{ fontSize: 11 }}>
                      {photoFile?.name}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ width: 'fit-content', padding: '4px 10px', fontSize: 11 }}
                      onClick={() => {
                        clearSelectedPhoto();
                        const input = document.getElementById('np_img');
                        if (input) input.value = '';
                      }}
                    >
                      Remove Photo
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="field">
            <label htmlFor="np_desc">Description</label>
            <textarea
              id="np_desc"
              rows={2}
              className="textarea"
              value={newProduct.description}
              onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="np_care">Fabric &amp; Care</label>
            <input
              id="np_care"
              className="input"
              placeholder="100% 300gsm organic cotton..."
              value={newProduct.material_care}
              onChange={(e) => setNewProduct({ ...newProduct, material_care: e.target.value })}
            />
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <div className="eyebrow" style={{ marginBottom: 10 }}>
              Optional First SKU Variant
            </div>
            <div className="form-grid-2">
              <input
                className="input mono"
                placeholder="SKU (e.g. TEE-WHT-M)"
                value={newProduct.sku}
                onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })}
              />
              <input
                className="input"
                placeholder="Size (S, M, L...)"
                value={newProduct.size}
                onChange={(e) => setNewProduct({ ...newProduct, size: e.target.value })}
              />
              <input
                className="input"
                placeholder="Color Name"
                value={newProduct.color_name}
                onChange={(e) => setNewProduct({ ...newProduct, color_name: e.target.value })}
              />
              <input
                type="number"
                min="0"
                className="input"
                placeholder="Initial Stock Qty"
                value={newProduct.stock_qty}
                onChange={(e) => setNewProduct({ ...newProduct, stock_qty: e.target.value })}
              />
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-sm" disabled={creating}>
              {creating ? 'Saving...' : 'Create Garment'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="eyebrow">Loading products...</p>
      ) : error ? (
        <div className="alert alert-error">{error}</div>
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {products.map((product) => {
            const isExpanded = expandedId === product.id;
            const variants = product.variants || [];
            return (
              <div key={product.id} className="panel" style={{ padding: 0 }}>
                <div
                  style={{
                    padding: '16px 20px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <strong style={{ fontFamily: 'var(--font-display)', fontSize: 17 }}>
                      {product.name}
                    </strong>
                    <div className="eyebrow" style={{ marginTop: 4 }}>
                      {product.category_name || 'Uncategorized'} · {formatPeso(product.base_price)} ·{' '}
                      {variants.length} SKUs · {product.total_stock} units total
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <select
                      className="select"
                      style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
                      value={product.status}
                      onChange={(e) => handleStatusChange(product, e.target.value)}
                    >
                      <option value="active">Active</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>

                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setExpandedId(isExpanded ? null : product.id)}
                    >
                      {isExpanded ? 'Hide SKUs' : 'Manage SKUs'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ borderTop: '1px solid var(--border)', padding: 20, background: 'var(--bg)', display: 'grid', gap: 18 }}>
                    {variants.length > 0 && (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>SKU</th>
                              <th>Color</th>
                              <th>Size</th>
                              <th>Stock Qty</th>
                              <th>Status</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {variants.map((v) => (
                              <tr key={v.id}>
                                <td className="mono">{v.sku}</td>
                                <td>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                    <span
                                      className="swatch-dot"
                                      style={{ backgroundColor: v.color_hex || '#1c1c1c' }}
                                    />
                                    {v.color_name}
                                  </span>
                                </td>
                                <td className="mono">{v.size}</td>
                                <td>
                                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                    <input
                                      type="number"
                                      min="0"
                                      className="input mono"
                                      style={{ width: 84, padding: '6px 8px' }}
                                      value={stockDrafts[v.id] ?? String(v.stock_qty)}
                                      onChange={(e) =>
                                        setStockDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                                      }
                                    />
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => handleSaveVariantStock(v)}
                                    >
                                      Save
                                    </button>
                                  </div>
                                </td>
                                <td>
                                  <span className={`status-tag ${Number(v.is_active) === 1 ? 'ok' : 'danger'}`}>
                                    {Number(v.is_active) === 1 ? 'Active' : 'Disabled'}
                                  </span>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-sm"
                                    onClick={() => handleToggleVariantActive(v)}
                                  >
                                    {Number(v.is_active) === 1 ? 'Disable' : 'Enable'}
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => handleAddVariant(e, product.id)}
                      style={{ display: 'grid', gap: 10, padding: 14, background: 'var(--surface)', border: '1px solid var(--border)' }}
                    >
                      <div className="eyebrow">Add New SKU Variant</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
                        <input
                          className="input mono"
                          required
                          placeholder="SKU"
                          value={newVariant.sku}
                          onChange={(e) => setNewVariant({ ...newVariant, sku: e.target.value })}
                        />
                        <input
                          className="input"
                          required
                          placeholder="Size (S/M/L/XL)"
                          value={newVariant.size}
                          onChange={(e) => setNewVariant({ ...newVariant, size: e.target.value })}
                        />
                        <input
                          className="input"
                          required
                          placeholder="Color Name"
                          value={newVariant.color_name}
                          onChange={(e) => setNewVariant({ ...newVariant, color_name: e.target.value })}
                        />
                        <input
                          className="input mono"
                          placeholder="#HEX"
                          value={newVariant.color_hex}
                          onChange={(e) => setNewVariant({ ...newVariant, color_hex: e.target.value })}
                        />
                        <input
                          type="number"
                          min="0"
                          className="input"
                          required
                          placeholder="Stock Qty"
                          value={newVariant.stock_qty}
                          onChange={(e) => setNewVariant({ ...newVariant, stock_qty: e.target.value })}
                        />
                        <button type="submit" className="btn btn-sm">
                          Add SKU
                        </button>
                      </div>
                    </form>

                    <div
                      style={{ display: 'grid', gap: 12, padding: 14, background: 'var(--surface)', border: '1px solid var(--border)' }}
                    >
                      <div className="eyebrow">Product Photos ({(product.images || []).length})</div>

                      {(product.images || []).length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                          {product.images.map((img) => (
                            <div
                              key={img.id}
                              style={{ width: 96, display: 'grid', gap: 6, border: '1px solid var(--border)', padding: 6 }}
                            >
                              <div style={{ aspectRatio: '3 / 4', overflow: 'hidden' }}>
                                <ProductImage src={img.image_url} alt={img.alt_text || product.name} label="IMG" />
                              </div>
                              <div className="eyebrow" style={{ fontSize: 10 }}>
                                {Number(img.is_primary) === 1 ? 'Primary' : 'Gallery'}
                              </div>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ padding: '4px 6px', fontSize: 10 }}
                                onClick={async () => {
                                  const ok = await confirm({
                                    eyebrow: 'Product Media',
                                    title: 'Delete product photo?',
                                    message: `Remove this photo from "${product.name}"? This cannot be undone.`,
                                    confirmLabel: 'Delete Photo',
                                    tone: 'danger',
                                  });
                                  if (!ok) return;
                                  try {
                                    await apiRequest(`/api/admin/images/${img.id}`, { method: 'DELETE' });
                                    showToast('Photo removed');
                                    loadProducts();
                                  } catch (err) {
                                    showToast(err.message);
                                  }
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          const fileInput = form.elements.namedItem('image');
                          const file = fileInput?.files?.[0];
                          if (!file) {
                            showToast('Select a JPG, PNG, or WebP file first');
                            return;
                          }
                          if (!validateImageFile(file, showToast)) {
                            return;
                          }
                          const fd = new FormData();
                          fd.append('image', file);
                          fd.append('is_primary', form.elements.namedItem('is_primary')?.checked ? '1' : '0');
                          try {
                            await apiUpload(`/api/admin/products/${product.id}/images`, fd);
                            form.reset();
                            showToast('Photo uploaded');
                            loadProducts();
                          } catch (err) {
                            showToast(err.message);
                          }
                        }}
                      >
                        <input type="file" name="image" accept="image/jpeg,image/png,image/webp" required />
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                          <input type="checkbox" name="is_primary" defaultChecked />
                          Set as primary photo
                        </label>
                        <button type="submit" className="btn btn-sm">
                          Upload Photo
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
