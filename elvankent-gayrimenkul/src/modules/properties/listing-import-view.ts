/** Excel / CSV ile ilan alma: sunucu ile ekranın ortak tipleri ve sınırları (sunucu kodu içermez) */

export const IMPORT_MAX_BYTES = 4 << 20;
export const IMPORT_MAX_ROWS = 500;

export type ImportResultKind = 'yeni' | 'hata' | 'dosyada' | 'ofiste' | 'sinir' | 'atlandi';

export const IMPORT_RESULT_LABELS: Record<ImportResultKind, string> = {
  yeni: 'Eklenecek',
  hata: 'Hatalı',
  dosyada: 'Dosyada yinelenen',
  ofiste: 'Ofiste zaten var',
  sinir: 'Sınırı aşıyor',
  atlandi: 'Atlandı',
};

export interface ImportColumnValues {
  column: string;
  values: string[];
}

export interface ImportRow {
  /** Excel'deki satır numarası */
  no: number;
  ref: string;
  title: string;
  result: ImportResultKind;
  messages: { column: string; text: string; warning: boolean }[];
}

export interface ImportPreview {
  office: string;
  format: 'xlsx' | 'csv';
  counts: Record<ImportResultKind, number>;
  /** max null: sınırsız */
  limit: { max: number | null; used: number };
  notes: string[];
  /** Doluysa hiçbir ilan eklenemez */
  blocked: string[];
  rows: ImportRow[];
  stamp: string;
}

export type ImportResponse =
  | { ok: true; preview: ImportPreview }
  | { ok: true; added: number; warning?: string }
  /** preview: onay sırasında durum değişti; yeni önizleme gösterilir */
  | { ok: false; error: string; preview?: ImportPreview };
