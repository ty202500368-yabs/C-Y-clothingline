const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function resolveImageSrc(src) {
  if (!src) return '';
  if (src.startsWith('/uploads/') && API_BASE) {
    return `${API_BASE}${src}`;
  }
  return src;
}

export function validateImageFile(file, showToast) {
  if (!file) return false;
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    showToast('Only JPG, PNG, and WebP photos are supported');
    return false;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showToast('Photo exceeds the 5 MB upload limit');
    return false;
  }
  return true;
}
