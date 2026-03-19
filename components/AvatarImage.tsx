'use client';

import { useState } from 'react';

export function AvatarImage({ src, alt, fallbackName }: { src: string; alt: string; fallbackName: string }) {
  const [errored, setErrored] = useState(false);

  if (errored) {
    const hue = fallbackName.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
    return (
      <div
        className="w-[120px] h-[120px] rounded-full flex items-center justify-center text-3xl font-bold text-white shrink-0"
        style={{
          background: `linear-gradient(135deg, hsl(${hue}, 60%, 45%), hsl(${(hue + 60) % 360}, 70%, 55%))`,
        }}
      >
        {fallbackName.charAt(0).toUpperCase()}
      </div>
    );
  }

  return (
    <div className="w-[120px] h-[120px] rounded-full shrink-0 overflow-hidden bg-bg-card-hover">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-cover"
        onError={() => setErrored(true)}
      />
    </div>
  );
}
