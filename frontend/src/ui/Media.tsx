import { useState } from 'react';
import { Icon } from './Icon';

export function ProductImage({ src, name, className = '' }: { src: string | null; name: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={`media ${className}`.trim()}>
      {src && !broken ? (
        <img src={src} alt={name} loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span className="media-fallback" aria-hidden="true"><Icon name="package" /></span>
      )}
    </div>
  );
}
