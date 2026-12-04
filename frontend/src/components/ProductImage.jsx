import { useEffect, useState } from 'react';
import { resolveImageSrc } from '../utils/media';

export function ProductImage({ src, alt, label = 'C&Y ARCHIVE', style }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const resolvedSrc = resolveImageSrc(src);

  if (!resolvedSrc || failed) {
    return (
      <div className="garment-placeholder" style={style}>
        <span className="garment-placeholder-tag">{label}</span>
        <strong className="garment-placeholder-title">
          {alt || 'C&Y CLOTHINGLINE'}
        </strong>
      </div>
    );
  }

  return <img src={resolvedSrc} alt={alt} onError={() => setFailed(true)} style={style} />;
}
