import { EMBED_ORIGINS } from '@/lib/csp';

/**
 * İlanın videosu ve sanal turu (bekleyen geçiş 20270624000001). Yazılan adres saklanmaz ve gömülmez: yalnız izinli sitelerin
 * bilinen adres biçimlerinden kimlik ayıklanır ("youtube:…"), gömme adresi sunucuda bu kimlikten yeniden kurulur. Geçiş
 * uygulanmadan sütunlar yoktur: alanlar panelde çıkmaz, sitede bölüm oluşmaz.
 */
export type EmbedKind = 'video' | 'tour';

export interface ListingEmbed {
  kind: EmbedKind;
  /** Ziyaretçiye tıklamadan önce söylenen site adı */
  provider: string;
  /** Tıklayınca bağlanılan alan adı */
  host: string;
  /** Çerçeveye verilen adres (yalnız EMBED_ORIGINS) */
  src: string;
  /** Aynı içeriğin sitesindeki sayfası */
  page: string;
}

/** Veritabanındaki CHECK kısıtlarıyla aynı biçimler */
export const EMBED_PATTERNS: Record<EmbedKind, RegExp> = {
  video: /^(youtube:[A-Za-z0-9_-]{11}|vimeo:[0-9]{1,12}(:[0-9a-f]{6,20})?)$/,
  tour: /^matterport:[A-Za-z0-9]{11}$/,
};

export const EMBED_ERRORS: Record<EmbedKind, string> = {
  video: 'YouTube ya da Vimeo’daki bir videonun bağlantısını yapıştırın.',
  tour: 'Matterport’taki bir turun bağlantısını yapıştırın.',
};

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com'];
const VIMEO_HOSTS = ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'];
const MATTERPORT_HOSTS = ['my.matterport.com', 'matterport.com', 'www.matterport.com'];
/** Kimliğe benzeyen ama video olmayan gömme yolları (oynatma listesi, kanal yayını) */
const NOT_A_VIDEO = ['videoseries', 'live_stream'];

function toUrl(input: string): URL | null {
  const text = input.trim();
  if (!text || text.length > 500 || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

function videoRef(url: URL): string | null {
  const path = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'youtu.be') return `youtube:${path[0] ?? ''}`;
  if (YOUTUBE_HOSTS.includes(url.hostname)) {
    if (path[0] === 'watch') return `youtube:${url.searchParams.get('v') ?? ''}`;
    return ['embed', 'shorts', 'live'].includes(path[0] ?? '') ? `youtube:${path[1] ?? ''}` : null;
  }
  if (VIMEO_HOSTS.includes(url.hostname)) {
    // vimeo.com/123, /123/gizli, /manage/videos/123/gizli, /showcase/9/video/123, /channels/ad/123, player.vimeo.com/video/123?h=gizli
    const at = path[0] === 'channels' ? 2 : path.findIndex((p) => p === 'video' || p === 'videos') + 1;
    const secret = url.searchParams.get('h') ?? path[at + 1];
    return `vimeo:${path[at] ?? ''}${secret && /^[0-9a-f]{6,20}$/.test(secret) ? `:${secret}` : ''}`;
  }
  return null;
}

function tourRef(url: URL): string | null {
  const path = url.pathname.split('/').filter(Boolean);
  // Matterport'un herkese açık tur sayfası: discover.matterport.com/space/kimlik
  if (url.hostname === 'discover.matterport.com') return path[0] === 'space' ? `matterport:${path[1] ?? ''}` : null;
  if (!MATTERPORT_HOSTS.includes(url.hostname)) return null;
  if (path[0] === 'show') return `matterport:${url.searchParams.get('m') ?? ''}`;
  if (path[0] === 'models') return `matterport:${path[1] ?? ''}`;
  return path[0] === 'discover' && path[1] === 'space' ? `matterport:${path[2] ?? ''}` : null;
}

const known = (kind: EmbedKind, ref: string | null): ref is string => Boolean(ref && EMBED_PATTERNS[kind].test(ref) && !NOT_A_VIDEO.includes(ref.split(':')[1]));

/** Yapıştırılan bağlantı ya da kayıtlı kimlik → kimlik; izinli bir adres değilse null */
export function embedRef(kind: EmbedKind, input: string): string | null {
  if (known(kind, input)) return input;
  const url = toUrl(input);
  const ref = url && (kind === 'video' ? videoRef(url) : tourRef(url));
  return known(kind, ref) ? ref : null;
}

/** İlan sayfasındaki bölümün başlığı; ikisi de yoksa bölüm yoktur (null) */
export const embedsTitle = (embeds: readonly ListingEmbed[]): string | null =>
  embeds.length > 1 ? 'Video ve sanal tur' : embeds.length ? (embeds[0].kind === 'video' ? 'Video' : 'Sanal tur') : null;

/** Kayıtlı kimlikten gömme adresi. Tanınmayan kayıt hiç gösterilmez */
export function listingEmbed(kind: EmbedKind, ref: string | null | undefined): ListingEmbed | null {
  if (!ref || !known(kind, ref)) return null;
  const [provider, id, secret] = ref.split(':');
  const build = (origin: string, name: string, path: string, page: string): ListingEmbed => ({ kind, provider: name, host: new URL(origin).hostname, src: `${origin}${path}`, page });
  if (provider === 'youtube') return build(EMBED_ORIGINS.youtube, 'YouTube', `/embed/${id}?autoplay=1&rel=0`, `https://www.youtube.com/watch?v=${id}`);
  if (provider === 'vimeo') return build(EMBED_ORIGINS.vimeo, 'Vimeo', `/video/${id}?${secret ? `h=${secret}&` : ''}autoplay=1&dnt=1`, `https://vimeo.com/${id}${secret ? `/${secret}` : ''}`);
  return build(EMBED_ORIGINS.matterport, 'Matterport', `/show/?m=${id}&play=1`, `https://my.matterport.com/show/?m=${id}`);
}
