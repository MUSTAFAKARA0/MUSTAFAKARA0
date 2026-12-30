/**
 * Okuma hatası "kayıt yok" gibi görünmesin: sonuç hatalıysa ReadError fırlatır (sayfada hata ekranı, eylemde açık ileti),
 * değilse sonucu olduğu gibi verir. Kural: tests/unit/okuma-hatasi.test.mjs.
 */
export class ReadError extends Error {
  readonly name = 'ReadError';
  readonly code: string;
  constructor(what: string, code: string, message: string) {
    super(`${what} okunamadı${code ? ` (${code})` : ''}: ${message}`);
    this.code = code;
  }
}

type DbError = { message: string; code?: string };

/** Kayıt kesin olarak yok: tek satır istenip bulunamadı ya da adresteki kimlik geçersiz biçimde */
const NO_RECORD = new Set(['PGRST116', '22P02']);
/** Tablo, sütun ya da işlev bu veritabanında henüz yok (geçiş uygulanmamış) */
const NOT_DEPLOYED = new Set(['42P01', '42703', '42883', 'PGRST202', 'PGRST204', 'PGRST205']);

/** `pendingSchema`: bekleyen geçişin nesnesi okunuyor; nesne yoksa boş sayılır, başka hata yine fırlatılır */
export async function readOrThrow<T extends { error?: DbError | null }>(what: string, query: PromiseLike<T>, options: { pendingSchema?: boolean } = {}): Promise<T> {
  const result = await query;
  const error = result.error;
  const code = error?.code ?? '';
  if (!error || NO_RECORD.has(code) || (options.pendingSchema && NOT_DEPLOYED.has(code))) return result;
  throw new ReadError(what, code, error.message);
}
