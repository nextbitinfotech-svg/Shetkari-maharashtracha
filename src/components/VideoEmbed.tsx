import { ExternalLink, Film } from 'lucide-react';

interface VideoEmbedProps {
  videoSource: string | null;
  videoRef: string | null;
  title: string;
}

export function extractYouTubeId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.replace('/', '').slice(0, 11) || null;
    }
    if (u.hostname.includes('youtube.com') || u.hostname.includes('youtube-nocookie.com')) {
      const v = u.searchParams.get('v');
      if (v) return v.slice(0, 11);
      const parts = u.pathname.split('/').filter(Boolean);
      if (['embed', 'live', 'shorts'].includes(parts[0] ?? '') && parts[1]) {
        return parts[1].slice(0, 11);
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function VideoEmbed({ videoSource, videoRef, title }: VideoEmbedProps) {
  if (!videoRef) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-xl bg-slate-900 p-6 text-center text-slate-300">
        <Film className="mb-2 h-8 w-8 text-emerald-400" />
        <p className="text-sm font-medium text-white">{title}</p>
        <p className="mt-1 text-xs text-slate-400">Video source not attached yet.</p>
      </div>
    );
  }

  const ytId = extractYouTubeId(videoRef);
  if (videoSource === 'youtube' || ytId) {
    if (!ytId) {
      return (
        <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-slate-900 p-6 text-sm text-slate-300">
          Invalid YouTube video reference.
        </div>
      );
    }
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-black">
        <div className="aspect-video w-full">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`}
            title={title}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="flex items-center justify-between bg-slate-950 px-3.5 py-2 text-xs text-slate-300">
          <span className="truncate pr-2">{title}</span>
          <a
            href={`https://www.youtube.com/watch?v=${ytId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-500"
          >
            YouTube वर पहा <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    );
  }

  const isSafeUrl = videoRef.startsWith('https://') || videoRef.startsWith('/api/');
  if (!isSafeUrl) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-slate-900 p-6 text-sm text-slate-300">
        Unsupported video URL scheme.
      </div>
    );
  }

  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
      <video
        key={videoRef}
        src={videoRef}
        controls
        playsInline
        controlsList="nodownload"
        className="h-full w-full"
      >
        Your browser does not support video playback.
      </video>
    </div>
  );
}
