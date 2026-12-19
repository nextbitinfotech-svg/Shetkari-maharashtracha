import { useState } from 'react';
import { Sprout } from 'lucide-react';

interface CropVisualProps {
  imageUrl: string | null;
  slug: string;
  alt: string;
  className?: string;
  compact?: boolean;
  hideBadge?: boolean;
}

export function CropVisual({
  imageUrl,
  slug,
  alt,
  className = 'w-full h-44',
  compact = false,
  hideBadge = false,
}: CropVisualProps) {
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    return (
      <div className={`relative overflow-hidden bg-[#0B3B22]/10 ${className}`}>
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
        />
      </div>
    );
  }

  // Bespoke botanical SVG artwork for Tur, Chickpea, and dynamic 50+ crops without custom photos yet
  const isPulse = slug === 'tur' || slug === 'chickpea';
  const bgClass =
    slug === 'tur'
      ? 'from-[#28471f] via-[#1c3f24] to-[#4e3d12]'
      : slug === 'chickpea'
        ? 'from-[#103b2c] via-[#164a32] to-[#3f4419]'
        : 'from-[#0d3320] via-[#17482b] to-[#284b26]';

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${bgClass} ${className}`}
      aria-label={alt}
    >
      <svg
        viewBox="0 0 200 140"
        className="h-full w-full opacity-95 transition-transform duration-300 ease-out group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="152" cy="30" r="28" fill="#F59E0B" fillOpacity="0.22" />
        <path
          d="M0 108C45 92 95 98 145 104C170 107 188 102 200 98V140H0V108Z"
          fill="#061C10"
          fillOpacity="0.45"
        />
        <path
          d="M0 122C55 110 115 116 200 112V140H0V122Z"
          fill="#061C10"
          fillOpacity="0.65"
        />
        <path
          d="M100 118V46"
          stroke="#86EFAC"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M100 92C80 88 70 74 72 58C88 60 98 72 100 92Z"
          fill="#4ADE80"
          fillOpacity="0.72"
        />
        <path
          d="M100 80C120 76 130 62 128 46C112 48 102 60 100 80Z"
          fill="#22C55E"
          fillOpacity="0.82"
        />
        {isPulse ? (
          <>
            <ellipse cx="82" cy="52" rx="7.5" ry="12.5" transform="rotate(-24 82 52)" fill="#FBBF24" fillOpacity="0.92" />
            <ellipse cx="118" cy="42" rx="7.5" ry="12.5" transform="rotate(20 118 42)" fill="#F59E0B" fillOpacity="0.9" />
            <circle cx="100" cy="34" r="8.5" fill="#FDE68A" fillOpacity="0.92" />
          </>
        ) : (
          <path
            d="M100 48C88 36 90 20 100 14C110 20 112 36 100 48Z"
            fill="#86EFAC"
            fillOpacity="0.9"
          />
        )}
      </svg>
      {!hideBadge && (
        <div
          className={`absolute flex items-center justify-center rounded-full bg-white/90 text-[#0B3B22] shadow-sm ${
            compact ? 'bottom-1.5 right-1.5 h-6 w-6' : 'bottom-2.5 right-2.5 h-8 w-8'
          }`}
        >
          <Sprout className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        </div>
      )}
    </div>
  );
}
