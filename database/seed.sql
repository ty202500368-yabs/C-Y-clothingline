-- ============================================================================
-- Ecommerce Clothing Line - Sample Seed Data (Idempotent)
-- Default Demo Credentials:
--   Admin:    admin@clothingline.local / Admin123!
--   Customer: alex@example.com         / Customer123!
-- ============================================================================

USE ecommerce_clothing_line;

SET NAMES utf8mb4;

-- ----------------------------------------------------------------------------
-- 1. Users & Addresses
-- ----------------------------------------------------------------------------

INSERT IGNORE INTO users (id, name, email, password_hash, phone, auth_provider, email_verified_at, role) VALUES
(1, 'Store Admin', 'admin@clothingline.local', '$2y$12$5QdWv685hRDElKp8ucSjQ.7wF4L8w/PDGBImXfk.gbhJfsTMvWzmi', '+1-555-0100', 'local', CURRENT_TIMESTAMP, 'admin'),
(2, 'Alex Rivera', 'alex@example.com', '$2y$12$Wbp6X12cNtRVW1uyCBo2LuWxb4jfyTGEpjCmdu74UMqLmMdHrEO..', '+1-555-0142', 'local', CURRENT_TIMESTAMP, 'customer');

INSERT IGNORE INTO addresses (
    id, user_id, label, recipient_name, phone,
    street_line1, street_line2, city, state_province, postal_code, country, is_default
) VALUES
(1, 2, 'Home', 'Alex Rivera', '+1-555-0142',
 '742 Mercer Street', 'Apt 4B', 'New York', 'NY', '10012', 'United States', 1);

-- ----------------------------------------------------------------------------
-- 2. Categories
-- ----------------------------------------------------------------------------

INSERT IGNORE INTO categories (id, parent_id, name, slug, description, sort_order, is_active) VALUES
(1, NULL, 'Tops', 'tops', 'Heavyweight tees, long sleeves, and everyday essentials.', 1, 1),
(2, NULL, 'Hoodies & Sweatshirts', 'hoodies-sweatshirts', 'Cut-and-sew fleece hoodies and crewnecks.', 2, 1),
(3, NULL, 'Bottoms', 'bottoms', 'Relaxed trousers, carpenter pants, and sweatpants.', 3, 1),
(4, NULL, 'Outerwear', 'outerwear', 'Canvas work jackets, overshirts, and seasonal layers.', 4, 1),
(5, NULL, 'Accessories', 'accessories', 'Caps, totes, and small everyday goods.', 5, 1);

-- ----------------------------------------------------------------------------
-- 3. Products
-- ----------------------------------------------------------------------------

INSERT IGNORE INTO products (id, category_id, name, slug, description, material_care, fit_type, base_price, status) VALUES
(1, 1, 'Heavyweight Boxy Tee', 'heavyweight-boxy-tee',
 'Drop-shoulder everyday tee with a thick ribbed collar and structured drape.',
 '100% 280gsm combed ring-spun cotton. Machine wash cold, hang dry.',
 'Boxy', 990.00, 'active'),
(2, 2, '420gsm French Terry Hoodie', '420gsm-french-terry-hoodie',
 'Double-lined hood, kangaroo pocket, and vintage garment-dyed finish.',
 '100% 420gsm organic French terry cotton. Wash cold inside out.',
 'Oversized', 2490.00, 'active'),
(3, 3, 'Relaxed Carpenter Pant', 'relaxed-carpenter-pant',
 'Double-knee utility pant with tonal stitching and hammer loop.',
 '100% 12oz cotton duck canvas. Machine wash cold.',
 'Relaxed', 2190.00, 'active'),
(4, 4, 'Cropped Canvas Work Jacket', 'cropped-canvas-work-jacket',
 'Slightly cropped workwear silhouette with brushed flannel lining and two-way metal zip.',
 'Shell: 100% cotton canvas. Lining: 100% brushed cotton. Spot clean or cold wash.',
 'Boxy', 3490.00, 'active'),
(5, 5, 'Structured Twill Cap', 'structured-twill-cap',
 'Six-panel cotton twill cap with tonal embroidery and brass buckle strap.',
 '100% brushed cotton twill. Spot clean only.',
 'One Size', 790.00, 'active');

-- ----------------------------------------------------------------------------
-- 4. Product Variants (SKUs by Size & Color)
-- ----------------------------------------------------------------------------

INSERT IGNORE INTO product_variants (
    id, product_id, sku, size, color_name, color_hex, price_override, stock_qty, low_stock_threshold, is_active
) VALUES
-- Heavyweight Boxy Tee
(1,  1, 'TEE-BLK-S',  'S',        'Washed Black', '#1C1C1C', NULL, 25, 5, 1),
(2,  1, 'TEE-BLK-M',  'M',        'Washed Black', '#1C1C1C', NULL, 30, 5, 1),
(3,  1, 'TEE-BLK-L',  'L',        'Washed Black', '#1C1C1C', NULL, 4,  5, 1),
(4,  1, 'TEE-BON-S',  'S',        'Bone',         '#EAE5DC', NULL, 18, 5, 1),
(5,  1, 'TEE-BON-M',  'M',        'Bone',         '#EAE5DC', NULL, 22, 5, 1),
(6,  1, 'TEE-BON-L',  'L',        'Bone',         '#EAE5DC', NULL, 0,  5, 1),

-- 420gsm French Terry Hoodie
(7,  2, 'HOD-BLK-M',  'M',        'Washed Black', '#1C1C1C', NULL, 16, 5, 1),
(8,  2, 'HOD-BLK-L',  'L',        'Washed Black', '#1C1C1C', NULL, 12, 5, 1),
(9,  2, 'HOD-BLK-XL', 'XL',       'Washed Black', '#1C1C1C', NULL, 3,  5, 1),
(10, 2, 'HOD-FOR-M',  'M',        'Forest',       '#2F4538', NULL, 14, 5, 1),
(11, 2, 'HOD-FOR-L',  'L',        'Forest',       '#2F4538', NULL, 10, 5, 1),

-- Relaxed Carpenter Pant
(12, 3, 'PNT-SLT-S',  'S',        'Slate',        '#4A5568', NULL, 12, 4, 1),
(13, 3, 'PNT-SLT-M',  'M',        'Slate',        '#4A5568', NULL, 15, 4, 1),
(14, 3, 'PNT-SLT-L',  'L',        'Slate',        '#4A5568', NULL, 9,  4, 1),
(15, 3, 'PNT-BON-M',  'M',        'Bone',         '#EAE5DC', NULL, 8,  4, 1),

-- Cropped Canvas Work Jacket
(16, 4, 'JKT-BLK-M',  'M',        'Washed Black', '#1C1C1C', NULL, 7,  3, 1),
(17, 4, 'JKT-BLK-L',  'L',        'Washed Black', '#1C1C1C', NULL, 2,  3, 1),
(18, 4, 'JKT-FOR-M',  'M',        'Forest',       '#2F4538', 3690.00, 6, 3, 1),

-- Structured Twill Cap
(19, 5, 'CAP-BLK-OS', 'One Size', 'Washed Black', '#1C1C1C', NULL, 40, 8, 1),
(20, 5, 'CAP-BON-OS', 'One Size', 'Bone',         '#EAE5DC', NULL, 32, 8, 1);

-- ----------------------------------------------------------------------------
-- 5. Product Images
-- ----------------------------------------------------------------------------

INSERT IGNORE INTO product_images (id, product_id, variant_id, image_url, alt_text, is_primary, sort_order) VALUES
(1, 1, NULL, '/images/products/heavyweight-boxy-tee-black.jpg', 'Heavyweight Boxy Tee in Washed Black', 1, 1),
(2, 1, 4,    '/images/products/heavyweight-boxy-tee-bone.jpg',  'Heavyweight Boxy Tee in Bone',         0, 2),
(3, 2, NULL, '/images/products/french-terry-hoodie-black.jpg', '420gsm French Terry Hoodie in Washed Black', 1, 1),
(4, 2, 10,   '/images/products/french-terry-hoodie-forest.jpg','420gsm French Terry Hoodie in Forest',       0, 2),
(5, 3, NULL, '/images/products/carpenter-pant-slate.jpg',      'Relaxed Carpenter Pant in Slate',      1, 1),
(6, 4, NULL, '/images/products/canvas-work-jacket-black.jpg',  'Cropped Canvas Work Jacket in Washed Black', 1, 1),
(7, 5, NULL, '/images/products/structured-twill-cap-black.jpg','Structured Twill Cap in Washed Black', 1, 1);

-- ----------------------------------------------------------------------------
-- 6. Initial Inventory Movements Audit Log
-- ----------------------------------------------------------------------------

INSERT IGNORE INTO inventory_movements (id, variant_id, order_id, change_qty, reason, notes) VALUES
(1,  1,  NULL, 25, 'initial_stock', 'Initial seed stock'),
(2,  2,  NULL, 30, 'initial_stock', 'Initial seed stock'),
(3,  3,  NULL, 4,  'initial_stock', 'Initial seed stock'),
(4,  4,  NULL, 18, 'initial_stock', 'Initial seed stock'),
(5,  5,  NULL, 22, 'initial_stock', 'Initial seed stock'),
(6,  6,  NULL, 0,  'initial_stock', 'Initial seed stock (out of stock sample)'),
(7,  7,  NULL, 16, 'initial_stock', 'Initial seed stock'),
(8,  8,  NULL, 12, 'initial_stock', 'Initial seed stock'),
(9,  9,  NULL, 3,  'initial_stock', 'Initial seed stock'),
(10, 10, NULL, 14, 'initial_stock', 'Initial seed stock'),
(11, 11, NULL, 10, 'initial_stock', 'Initial seed stock'),
(12, 12, NULL, 12, 'initial_stock', 'Initial seed stock'),
(13, 13, NULL, 15, 'initial_stock', 'Initial seed stock'),
(14, 14, NULL, 9,  'initial_stock', 'Initial seed stock'),
(15, 15, NULL, 8,  'initial_stock', 'Initial seed stock'),
(16, 16, NULL, 7,  'initial_stock', 'Initial seed stock'),
(17, 17, NULL, 2,  'initial_stock', 'Initial seed stock'),
(18, 18, NULL, 6,  'initial_stock', 'Initial seed stock'),
(19, 19, NULL, 40, 'initial_stock', 'Initial seed stock'),
(20, 20, NULL, 32, 'initial_stock', 'Initial seed stock');
