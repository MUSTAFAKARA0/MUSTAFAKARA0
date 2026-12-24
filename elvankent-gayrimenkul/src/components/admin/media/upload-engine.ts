'use client';

import * as tus from 'tus-js-client';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { FOTOGRAFLAR } from '@/i18n/tr/panel/fotograflar';
import { publicEnv } from '@/lib/env';
import { MEDIA_LIMITS } from '@/modules/media/variants';
import type { UploadTicket } from '@/app/actions/media';

type YuklemeT = T<typeof FOTOGRAFLAR.tr>;
/** `t` verilmeyen çağrılar (içerik kapağı) Türkçedir */
const TR = trCevirici(FOTOGRAFLAR);

/** Supabase'in devam ettirilebilir yüklemede zorunlu tuttuğu parça boyutu */
const TUS_CHUNK = 6 * 1024 * 1024;

export interface RunningUpload {
  promise: Promise<void>;
  abort: () => void;
}

export class UploadError extends Error {
  constructor(
    message: string,
    public readonly retryable = true,
    /** Kullanıcı yüklemeyi iptal etti */
    public readonly cancelled = false,
  ) {
    super(message);
  }
}

function describeStatus(status: number, t: YuklemeT): string {
  if (status === 413) return t('yukleme.boyut');
  if (status === 415) return t('yukleme.bicim');
  if (status === 400 || status === 403) return t('yukleme.izin');
  if (status === 0) return t('yukleme.baglanti');
  return t('yukleme.tamamlanamadi');
}

function standardUpload(file: Blob, ticket: UploadTicket, onProgress: (ratio: number) => void, t: YuklemeT): RunningUpload {
  const xhr = new XMLHttpRequest();
  const path = ticket.path.split('/').map(encodeURIComponent).join('/');
  const url = `${publicEnv.storageUrl}/storage/v1/object/upload/sign/${ticket.bucket}/${path}?token=${encodeURIComponent(ticket.token)}`;
  const promise = new Promise<void>((resolve, reject) => {
    xhr.open('PUT', url);
    xhr.setRequestHeader('apikey', publicEnv.supabaseAnonKey);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    // 409: orijinal zaten yüklenmiş (yanıtı kaybolan önceki deneme); nesneler bir kez yazılır (KI-38), işlemeye geçilir
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 || xhr.status === 409 ? resolve() : reject(new UploadError(describeStatus(xhr.status, t), xhr.status !== 413 && xhr.status !== 415)));
    xhr.onerror = () => reject(new UploadError(describeStatus(0, t)));
    xhr.onabort = () => reject(new UploadError(t('yukleme.iptal'), false, true));
    const body = new FormData();
    body.append('cacheControl', '3600');
    body.append('', file);
    xhr.send(body);
  });
  return { promise, abort: () => xhr.abort() };
}

function resumableUpload(file: Blob, ticket: UploadTicket, onProgress: (ratio: number) => void, t: YuklemeT): RunningUpload {
  let upload: tus.Upload | null = null;
  let aborted = false;
  const promise = new Promise<void>((resolve, reject) => {
    upload = new tus.Upload(file, {
      endpoint: `${publicEnv.storageUrl}/storage/v1/upload/resumable/sign`,
      headers: { 'x-signature': ticket.token, apikey: publicEnv.supabaseAnonKey },
      chunkSize: TUS_CHUNK,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      // Aynı dosya/yol için yarım kalan yükleme kaldığı yerden devam eder
      fingerprint: async () => `eg-media-${ticket.path}-${file.size}`,
      retryDelays: [0, 2000, 5000, 10000, 20000],
      metadata: {
        bucketName: ticket.bucket,
        objectName: ticket.path,
        contentType: file.type || 'application/octet-stream',
        cacheControl: '3600',
      },
      onProgress: (sent, total) => onProgress(total ? sent / total : 0),
      onError: (error) => {
        if (aborted) return reject(new UploadError(t('yukleme.iptal'), false, true));
        const status = (error as tus.DetailedError).originalResponse?.getStatus?.() ?? 0;
        reject(new UploadError(describeStatus(status, t), status !== 413 && status !== 415));
      },
      onSuccess: () => resolve(),
    });
    const current = upload;
    current
      .findPreviousUploads()
      .then((previous) => {
        if (previous.length) current.resumeFromPreviousUpload(previous[0]);
        current.start();
      })
      .catch(() => current.start());
  });
  return {
    promise,
    abort: () => {
      aborted = true;
      void (upload as tus.Upload | null)?.abort(true);
    },
  };
}

export function startUpload(file: Blob, ticket: UploadTicket, onProgress: (ratio: number) => void, t: YuklemeT = TR): RunningUpload {
  return ticket.resumable ? resumableUpload(file, ticket, onProgress, t) : standardUpload(file, ticket, onProgress, t);
}

const EXTENSION_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

export function detectMime(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_MIME[ext] ?? '';
}

export async function readDimensions(file: Blob): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * HEIC/HEIF → JPEG (tarayıcıda). Safari HEIC'i yerleşik olarak çözebilir;
 * diğer tarayıcılarda başarısız olursa kullanıcıya anlaşılır bir yol gösterilir.
 * Bellek güvenliği için en fazla ~16 MP'ye küçültülür.
 */
export async function convertHeic(file: File, t: YuklemeT = TR): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new UploadError(
      t('yukleme.heic'),
      false,
    );
  }
  const maxPixels = 16_000_000;
  const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new UploadError(t('yukleme.donusmedi'), false);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new UploadError(t('yukleme.donusmedi'), false);
  return new File([blob], file.name.replace(/\.(heic|heif)$/i, '') + '.jpg', { type: 'image/jpeg' });
}

/** Seçilen dosyayı yüklemeye hazırlar: tür, boyut, çözünürlük kontrolleri */
export async function prepareFile(file: File, t: YuklemeT = TR): Promise<{ file: File; width: number | null; height: number | null }> {
  let mime = detectMime(file);
  let prepared = file;
  if (MEDIA_LIMITS.convertibleMime.includes(mime)) {
    prepared = await convertHeic(file, t);
    mime = 'image/jpeg';
  }
  if (!MEDIA_LIMITS.acceptedMime.includes(mime)) throw new UploadError(t('yukleme.bicimYukleyin'), false);
  if (prepared.size > MEDIA_LIMITS.maxOriginalBytes) throw new UploadError(t('yukleme.boyut'), false);
  if (prepared.size === 0) throw new UploadError(t('yukleme.bos'), false);
  if (prepared.type !== mime) prepared = new File([prepared], prepared.name, { type: mime });
  const dims = await readDimensions(prepared);
  if (dims) {
    if (dims.width * dims.height > MEDIA_LIMITS.maxPixels) throw new UploadError(t('yukleme.cozunurluk'), false);
    if (Math.max(dims.width, dims.height) < MEDIA_LIMITS.minWidth || Math.min(dims.width, dims.height) < MEDIA_LIMITS.minHeight) {
      throw new UploadError(t('yukleme.kucuk', { en: dims.width, boy: dims.height, enAz: MEDIA_LIMITS.minWidth, boyAz: MEDIA_LIMITS.minHeight }), false);
    }
  }
  return { file: prepared, width: dims?.width ?? null, height: dims?.height ?? null };
}
