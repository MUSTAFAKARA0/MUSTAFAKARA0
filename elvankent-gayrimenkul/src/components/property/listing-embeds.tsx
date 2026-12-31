'use client';

import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Play, Rotate3d } from 'lucide-react';
import type { ListingEmbed } from '@/modules/properties/embeds';

const COPY = {
  video: { action: 'Videoyu oynat', title: 'Video', Icon: Play },
  tour: { action: 'Sanal turu aç', title: 'Sanal tur', Icon: Rotate3d },
} as const;

/**
 * İlanın videosu ve sanal turu. Ziyaretçi tıklamadan dış siteye hiçbir istek gitmez (kapak görseli de yüklenmez); düğmede hangi
 * siteye bağlanılacağı yazar. Çerçeve ancak tıklayınca oluşur.
 */
export function ListingEmbeds({ items, title }: { items: ListingEmbed[]; title: string }) {
  return (
    <div className="space-y-6">
      {items.map((e) => (
        <EmbedBox key={e.kind} embed={e} title={title} />
      ))}
    </div>
  );
}

function EmbedBox({ embed, title }: { embed: ListingEmbed; title: string }) {
  const [open, setOpen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const { action, title: name, Icon } = COPY[embed.kind];
  // Tıklanan düğme kalkınca klavye odağı oynatıcıya geçer
  useEffect(() => {
    if (open) frame.current?.focus();
  }, [open]);
  return (
    <div data-embed={embed.kind}>
      <div className="relative aspect-video min-h-60 w-full overflow-hidden rounded-2xl bg-surface-inverse">
        {open ? (
          <iframe
            ref={frame}
            src={embed.src}
            title={`${name}: ${title}`}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture; accelerometer; gyroscope; xr-spatial-tracking"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="absolute inset-0 flex size-full flex-col items-center justify-center gap-3 p-5 text-center text-white focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white text-black" aria-hidden>
              <Icon className="size-6" />
            </span>
            <span className="text-lg font-semibold">{action}</span>
            <span className="max-w-md text-[13.5px] leading-relaxed text-white/85">
              Tıklayınca {embed.provider} sitesine (<span className="[overflow-wrap:anywhere]">{embed.host}</span>) bağlanılır. Siz tıklamadan bu siteye bağlantı kurulmaz.
            </span>
          </button>
        )}
      </div>
      <a href={embed.page} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        <ExternalLink className="size-3.5" aria-hidden />
        {name}: {embed.provider} sitesinde aç
        <span className="sr-only"> (yeni sekme)</span>
      </a>
    </div>
  );
}
