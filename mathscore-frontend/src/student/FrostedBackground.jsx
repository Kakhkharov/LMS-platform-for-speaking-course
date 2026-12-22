import React, { useEffect, useRef } from 'react';

// "Frosted glass" mavzusi foni: S3 dagi qorli o'rmon videosi (admin panel foni bilan bir xil fayl)
export default function FrostedBackground({ apiBase, dark }) {
  const videoRef = useRef(null);
  const src = `${apiBase}/uploads/admin-bg-winter-${dark ? 'night' : 'day'}`;

  // "Harakatni kamaytirish" yoqilgan qurilmada video birinchi kadrda turadi
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { if (reduce.matches) video.pause(); else video.play().catch(() => {}); };
    sync();
    reduce.addEventListener('change', sync);
    return () => reduce.removeEventListener('change', sync);
  }, [src]);

  return (
    <div className="frosted-background" aria-hidden="true">
      <video key={src} ref={videoRef} src={`${src}.mp4`} poster={`${src}.jpg`} muted loop playsInline preload="auto" />
    </div>
  );
}
