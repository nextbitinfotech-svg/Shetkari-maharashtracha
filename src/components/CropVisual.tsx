import { useState } from 'react';
import { Sprout } from 'lucide-react';

interface CropVisualProps {
  imageUrl: string | null;
  slug: string;
  alt: string;
  className?: string;
}

export function CropVisual({ imageUrl, slug, alt, className = 'w-full h-44' }: CropVisualProps) {
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-emerald-950/5 ${className}`}>
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  // Bespoke botanical SVG artwork for Tur, Chickpea, and dynamic 50+ crops without custom photos yet
  const isPulse = slug === 'tur' || slug === 'chickpea';
  const bgClass =
    slug === 'tur'
      ? 'from-amber-50 via-emerald-50 to-lime-50'
      : slug === 'chickpea'
        ? 'from-emerald-50 via-teal-50 to-amber-50'
        : 'from-emerald-50 via-green-50 to-stone-100';

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${bgClass} ${className}`}
      aria-label={alt}
    >
      <svg
        viewBox="0 0 200 140"
        className="h-full w-full opacity-90"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="156" cy="28" r="24" fill="#FDE68A" fillOpacity="0.45" />
        <path
          d="M0 112C45 96 95 102 145 108C170 111 188 106 200 102V140H0V112Z"
          fill="#14532D"
          fillOpacity="0.12"
        />
        <path
          d="M0 124C55 112 115 118 200 114V140H0V124Z"
          fill="#15803D"
          fillOpacity="0.18"
        />
        <path
          d="M100 118V46"
          stroke="#15803D"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M100 92C82 88 72 74 74 60C88 62 98 74 100 92Z"
          fill="#16A34A"
          fillOpacity="0.75"
        />
        <path
          d="M100 80C118 76 128 62 126 48C112 50 102 62 100 80Z"
          fill="#15803D"
          fillOpacity="0.82"
        />
        {isPulse ? (
          <>
            <ellipse cx="82" cy="52" rx="7" ry="12" transform="rotate(-24 82 52)" fill="#D97706" fillOpacity="0.8" />
            <ellipse cx="118" cy="42" rx="7" ry="12" transform="rotate(20 118 42)" fill="#B45309" fillOpacity="0.8" />
            <circle cx="100" cy="36" r="8" fill="#F59E0B" fillOpacity="0.85" />
          </>
        ) : (
          <path
            d="M100 48C90 36 92 22 100 16C108 22 110 36 100 48Z"
            fill="#14532D"
            fillOpacity="0.85"
          />
        )}
      </svg>
      <div className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-emerald-800 shadow-sm">
        <Sprout className="h-4 w-4" />
      </div>
    </div>
  );
}
