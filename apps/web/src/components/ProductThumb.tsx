import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductThumbProps {
  src?: string;
  alt: string;
  className?: string;
}

export function ProductThumb({ src, alt, className = 'w-16 h-12' }: ProductThumbProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} rounded-sm bg-dark-surface-container-high border border-dark-outline-variant flex items-center justify-center shrink-0 text-dark-on-surface-variant`}
        aria-label={alt}
      >
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <div className={`${className} rounded-sm bg-white p-1 shrink-0 overflow-hidden`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
}
