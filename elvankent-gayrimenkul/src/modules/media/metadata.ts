/**
 * Özgün fotoğraftan konum ve kişisel üst veriyi siler; görüntü verisi (sıkıştırılmış pikseller) bayt bayt aynı kalır.
 *
 * Silinen: EXIF (GPS, çekim anı, makine ve seri no, gömülü küçük görsel), XMP, IPTC, yorum ve metin alanları ve dosyanın sonuna
 * eklenmiş veri (ikinci görsel, hareketli fotoğrafın videosu; bunlar kendi konum bilgisini taşır).
 * Kalan: görüntü verisi, renk profili ve yön. Yön 1'den farklıysa yalnız onu taşıyan en küçük EXIF yazılır.
 *
 * Saf işlevdir (Node ya da tarayıcı API'si kullanmaz): tarayıcıda yüklemeden önce, sunucuda depodaki dosyayı temizlerken aynı kod çalışır.
 * JPEG, PNG ve WebP'de bölümler atılır. AVIF'te bölümlerin yeri dosya içinde adreslendiğinden boyut değişmez, içerik yerinde silinir.
 */

const JPEG_EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"

const text = (b: Uint8Array, at: number, length: number) => {
  let out = '';
  for (let i = at; i < at + length && i < b.length; i++) out += String.fromCharCode(b[i]);
  return out;
};
const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u32 = (b: Uint8Array, at: number) => b[at] * 0x1000000 + ((b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]);
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** TIFF gövdesindeki yön (IFD0 › 0x0112); yoksa ya da geçersizse 1 */
function orientationOf(tiff: Uint8Array): number {
  const order = text(tiff, 0, 2);
  if (tiff.length < 14 || (order !== 'II' && order !== 'MM')) return 1;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = order === 'II';
  const ifd = view.getUint32(4, little);
  if (ifd + 2 > tiff.length) return 1;
  const count = view.getUint16(ifd, little);
  for (let i = 0, at = ifd + 2; i < count && at + 12 <= tiff.length; i++, at += 12) {
    if (view.getUint16(at, little) !== 0x0112) continue;
    // Olağan tür SHORT'tur; bazı programlar BYTE (1), LONG (4) ya da SLONG (9) yazar
    const type = view.getUint16(at + 2, little);
    const value = type === 1 ? view.getUint8(at + 8) : type === 4 || type === 9 ? view.getUint32(at + 8, little) : view.getUint16(at + 8, little);
    return value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
}

/** Yalnız yönü taşıyan TIFF gövdesi (26 bayt) */
const orientationTiff = (value: number) =>
  Uint8Array.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0]);

/** EXIF gövdesinin başında "Exif\0\0" olabilir (JPEG'de hep, WebP'de bazen) */
const tiffOf = (exif: Uint8Array) => (text(exif, 0, 4) === 'Exif' ? exif.subarray(6) : exif);

function cleanJpeg(b: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = [b.subarray(0, 2)];
  let orientation = 1;
  let at = 2;
  let sawScan = false;
  let sawEnd = false;
  while (at < b.length) {
    // İşaret 0xFF ile başlar; aradaki dolgu ve artık baytlar çözücüde olduğu gibi atlanır
    at = b.indexOf(0xff, at);
    if (at < 0) break;
    while (b[at + 1] === 0xff) at++;
    const marker = b[at + 1];
    if (marker === undefined) break;
    if (marker === 0) {
      at += 2;
      continue;
    }
    if (marker === 0xd9) {
      sawEnd = true;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    const end = at + 2 + u16(b, at + 2);
    if (!(end >= at + 4 && end <= b.length)) return null;
    const app = marker >= 0xe0 && marker <= 0xef;
    const keep =
      (!app && marker !== 0xfe) ||
      (marker === 0xe0 && text(b, at + 4, 5) === 'JFIF\0') ||
      (marker === 0xe2 && text(b, at + 4, 12) === 'ICC_PROFILE\0') ||
      (marker === 0xee && text(b, at + 4, 5) === 'Adobe');
    if (keep) out.push(b.subarray(at, end));
    else if (marker === 0xe1 && text(b, at + 4, 6) === 'Exif\0\0' && orientation === 1) orientation = orientationOf(b.subarray(at + 10, end));
    at = end;
    if (marker !== 0xda) continue;
    // Tarama verisi: bir sonraki gerçek işarete kadar (0xFF00 kaçış, RST0–7 yeniden başlatma)
    sawScan = true;
    const scan = at;
    for (at = b.indexOf(0xff, at); at >= 0; at = b.indexOf(0xff, at + 1)) {
      const next = b[at + 1];
      if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
    }
    if (at < 0 || b[at + 1] === undefined) at = b.length;
    out.push(b.subarray(scan, at));
  }
  // Bitiş işareti yoksa dosya yarımdır; tamamlanmış gibi gösterilmez, sunucu bozuk diye reddeder
  if (!sawScan || !sawEnd) return null;
  out.push(Uint8Array.from([0xff, 0xd9]));
  if (orientation !== 1) {
    const tiff = orientationTiff(orientation);
    const jfif = out[1]?.[1] === 0xe0 ? 2 : 1;
    out.splice(jfif, 0, Uint8Array.from([0xff, 0xe1, 0, 2 + JPEG_EXIF.length + tiff.length, ...JPEG_EXIF, ...tiff]));
  }
  return concat(out);
}

/** Görüntüyü ve rengini etkileyen PNG bölümleri; ötekiler (metin, tarih, EXIF, üreticiye özel) atılır */
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI', 'sBIT', 'bKGD', 'pHYs', 'hIST', 'sPLT', 'acTL', 'fcTL', 'fdAT']);

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of b) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function cleanPng(b: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = [b.subarray(0, 8)];
  let orientation = 1;
  for (let at = 8; at + 12 <= b.length; ) {
    const type = text(b, at + 4, 4);
    const end = at + 12 + u32(b, at);
    if (end > b.length) return null;
    if (PNG_KEEP.has(type)) out.push(b.subarray(at, end));
    else if (type === 'eXIf') orientation = orientationOf(tiffOf(b.subarray(at + 8, end - 4)));
    at = end;
    if (type !== 'IEND') continue;
    if (orientation !== 1) {
      const tiff = orientationTiff(orientation);
      const body = Uint8Array.from([0x65, 0x58, 0x49, 0x66, ...tiff]);
      out.splice(2, 0, Uint8Array.from([...be32(tiff.length), ...body, ...be32(crc32(body))])); // IHDR'den hemen sonra
    }
    return concat(out);
  }
  return null;
}

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function cleanWebp(b: Uint8Array): Uint8Array | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const limit = Math.min(b.length, 8 + view.getUint32(4, true));
  const parts: Uint8Array[] = [];
  let header: Uint8Array | null = null;
  let orientation = 1;
  for (let at = 12; at + 8 <= limit; ) {
    const type = text(b, at, 4);
    const size = view.getUint32(at + 4, true);
    if (at + 8 + size > limit) return null;
    const end = Math.min(at + 8 + size + (size & 1), limit);
    if (type === 'VP8X') parts.push((header = b.slice(at, end)));
    else if (WEBP_KEEP.has(type)) parts.push(b.subarray(at, end));
    else if (type === 'EXIF') orientation = orientationOf(tiffOf(b.subarray(at + 8, at + 8 + size)));
    at = end;
  }
  if (!parts.length) return null;
  if (header) {
    header[8] &= ~0x0c; // EXIF ve XMP var işaretleri
    if (orientation !== 1) {
      const tiff = orientationTiff(orientation);
      header[8] |= 0x08;
      parts.push(Uint8Array.from([0x45, 0x58, 0x49, 0x46, tiff.length, 0, 0, 0, ...tiff]));
    }
  }
  const out = concat([b.slice(0, 12), ...parts]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}

interface Box {
  type: string;
  start: number;
  body: number;
  end: number;
}

function boxesIn(b: Uint8Array, from: number, to: number): Box[] | null {
  const out: Box[] = [];
  for (let at = from; at < to; ) {
    if (at + 8 > to) return null;
    let size = u32(b, at);
    let body = at + 8;
    if (size === 1) {
      if (at + 16 > to) return null;
      size = u32(b, at + 8) * 0x100000000 + u32(b, at + 12);
      body = at + 16;
    } else if (size === 0) size = to - at;
    if (size < body - at || at + size > to) return null;
    out.push({ type: text(b, at + 4, 4), start: at, body, end: at + size });
    at += size;
  }
  return out;
}

/** AVIF: EXIF ve XMP öğelerinin baytları yerinde silinir; hiçbir adres değişmez */
function cleanAvif(input: Uint8Array): Uint8Array | null {
  const b = input.slice();
  const top = boxesIn(b, 0, b.length);
  if (!top) return null;
  const blank = (box: Box) => {
    b.set([0x66, 0x72, 0x65, 0x65], box.start + 4); // "free"
    b.fill(0, box.body, box.end);
  };
  // Görüntü dizisinde açıklama kutuları moov ve trak içindedir
  const blankIn = (from: number, to: number): boolean => {
    const inner = boxesIn(b, from, to);
    if (!inner) return false;
    for (const box of inner) {
      if (['udta', 'meta', 'uuid', 'free', 'skip'].includes(box.type)) blank(box);
      else if (box.type === 'trak' && !blankIn(box.body, box.end)) return false;
    }
    return true;
  };
  for (const box of top) {
    if (['uuid', 'free', 'skip', 'udta'].includes(box.type)) blank(box);
    else if (box.type === 'moov' && !blankIn(box.body, box.end)) return null;
  }

  const meta = top.find((x) => x.type === 'meta');
  if (!meta) return b;
  const inner = boxesIn(b, meta.body + 4, meta.end);
  const iinf = inner?.find((x) => x.type === 'iinf');
  const iloc = inner?.find((x) => x.type === 'iloc');
  if (!inner || !iinf || !iloc) return null;

  const targets = new Map<number, 'exif' | 'text'>();
  const infos = boxesIn(b, iinf.body + 4 + (b[iinf.body] === 0 ? 2 : 4), iinf.end);
  if (!infos) return null;
  for (const info of infos) {
    const version = b[info.body];
    if (info.type !== 'infe' || version < 2) continue;
    const wide = version === 2 ? 0 : 2;
    const type = text(b, info.body + 8 + wide, 4); // sürüm+bayrak 4, kimlik 2/4, koruma sırası 2
    const id = wide ? u32(b, info.body + 4) : u16(b, info.body + 4);
    if (type === 'Exif') targets.set(id, 'exif');
    else if (type === 'mime' || type === 'uri ') targets.set(id, 'text');
  }
  if (!targets.size) return b;

  const version = b[iloc.body];
  let at = iloc.body + 4;
  const sizes = u16(b, at);
  const [offsetSize, lengthSize, baseSize, indexSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0];
  at += 2;
  const read = (n: number) => {
    let value = 0;
    for (let i = 0; i < n; i++) value = value * 256 + b[at + i];
    at += n;
    return value;
  };
  const idat = inner.find((x) => x.type === 'idat');
  for (let items = read(version < 2 ? 2 : 4); items > 0; items--) {
    const id = read(version < 2 ? 2 : 4);
    const method = version ? read(2) & 15 : 0;
    read(2);
    const base = read(baseSize);
    for (let extents = read(2), first = true; extents > 0; extents--, first = false) {
      read(indexSize);
      const offset = base + read(offsetSize);
      const length = read(lengthSize);
      if (!Number.isFinite(offset + length) || at > iloc.end) return null;
      const target = targets.get(id);
      if (!target) continue;
      if (method > 1 || (method === 1 && !idat)) return null;
      const from = offset + (method === 1 ? (idat as Box).body : 0);
      const to = length ? from + length : b.length;
      if (to > b.length || !length) return null;
      if (target === 'text') b.fill(0x20, from, to);
      else {
        const orientation = first ? orientationOf(tiffOf(b.subarray(from + 4 + u32(b, from), to))) : 1;
        b.fill(0, from, to);
        if (first && length >= 30) b.set(orientationTiff(orientation), from + 4);
      }
    }
  }
  return b;
}

/**
 * Temizlenmiş dosyayı verir. Silinecek bir şey yoksa girdinin kendisi döner (`===`); dosya yapısı okunamadıysa `null`.
 */
export function stripPrivateMetadata(input: Uint8Array): Uint8Array | null {
  let out: Uint8Array | null = null;
  if (input[0] === 0xff && input[1] === 0xd8) out = cleanJpeg(input);
  else if (text(input, 1, 3) === 'PNG') out = cleanPng(input);
  else if (text(input, 0, 4) === 'RIFF' && text(input, 8, 4) === 'WEBP') out = cleanWebp(input);
  else if (text(input, 4, 4) === 'ftyp') out = cleanAvif(input);
  return out && same(out, input) ? input : out;
}

type StorageResult = { error: { message: string } | null };

/** Kullanılan depolama işlemleri (testte sahtesi verilir) */
export interface OriginalsBucket {
  remove(paths: string[]): PromiseLike<StorageResult>;
  upload(path: string, body: Buffer, options: { contentType: string; cacheControl: string; upsert: false }): PromiseLike<StorageResult>;
}

/**
 * Kapalı depodaki özgün dosyada konum ya da kişisel üst veri varsa dosyayı temizlenmiş kopyasıyla değiştirir.
 *
 * Tarayıcı dosyayı yüklemeden önce zaten temizler (upload-engine.ts › prepareFile); burası yedek denetimdir. Depodaki nesnenin
 * üzerine yazılamadığından (media_storage_slot_guard) eski nesne silinir, temiz kopya aynı yola yeni nesne olarak yazılır.
 *
 *  - clean: dosya temiz (zaten temizdi ya da değiştirildi)
 *  - unreadable: dosya yapısı okunamadı, dosyaya dokunulmadı
 *  - kept: eski dosya silinemedi, yerinde duruyor (yeniden denenebilir)
 *  - lost: eski dosya silindi, temiz kopya yazılamadı (kullanıcı dosyayı yeniden yükler)
 */
export async function cleanStoredOriginal(bucket: OriginalsBucket, path: string, input: Buffer, mime: string): Promise<'clean' | 'unreadable' | 'kept' | 'lost'> {
  const clean = stripPrivateMetadata(input);
  if (!clean) return 'unreadable';
  if (clean === input) return 'clean';
  if ((await bucket.remove([path])).error) return 'kept';
  const body = Buffer.from(clean.buffer, clean.byteOffset, clean.byteLength);
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await bucket.upload(path, body, { contentType: mime, cacheControl: '3600', upsert: false });
    if (!error) return 'clean';
  }
  return 'lost';
}
