/**
 * KT-13 · Görev düzenleyicisi müşteri / ilan arama seçicisinin saf mantığı (istemci; DOM'a ve ağa dokunmaz).
 *
 * Sorun: eski seçici her yeni tuşta önceki isteğin yanıtını TAMAMEN çöpe atıyordu (yalnız son istek geçerli) ve yanıt gelene kadar
 * listeyi "Aranıyor…" ile boşaltıyordu. Yanıt süresi (oturum + yetki + sorgu: birkaç veritabanı turu) tuşlar arası süreden uzunsa
 * kullanıcı yazmayı bırakana kadar hiç sonuç görmüyordu ("takılıyor"). Burada: aynı terim önbellekten anında gelir, önceki
 * yanıt yeni terimle süzülerek geçici gösterilir, kesin sonuç gelince yerini alır.
 */
import type { TaskTarget } from '@/modules/crm/notifications';

/**
 * Sunucuya ve önbellek anahtarına giden terim: kırpılmış, boşlukları tekil. Büyük/küçük harf KORUNUR (sunucu aramasının
 * davranışı değişmesin; I/İ ayrımı veritabanı sıralamasına bağlı).
 */
export function normalizeTerm(q: string): string {
  return q.replace(/\s+/g, ' ').trim();
}

/** Yalnız istemci tarafı geçici süzme için: Türkçe küçük harf */
const fold = (x: string): string => x.toLocaleLowerCase('tr');

/** İstek en az bu kadar harften sonra atılır (sunucuyla aynı kural) */
export const MIN_TERM = 2;
/** Son tuştan isteğe kadar bekleme (ms). Eski değer 250. */
export const DEBOUNCE_MS = 150;
/** Yanıtın geçerlilik süresi (ms): süre dolunca kayıt state'ten düşer ve terim yeniden getirilir (açık pencerede kayıtlar değişebilir) */
export const CACHE_TTL_MS = 60_000;
export const CACHE_MAX = 40;

export interface TargetAnswer {
  term: string;
  items: TaskTarget[];
}

/**
 * Yeni terim, son yanıtın terimiyle başlıyorsa (ör. "ay" → "ayşe") o yanıttaki, etiketi yeni terimi içeren kayıtlar geçici sonuçtur
 * (sunucu da adı/ilan numarasını terime göre süzer; kesin sonuç gelince değişir). Başka durumda boş.
 */
export function interimResults(prev: TargetAnswer | null, term: string): TaskTarget[] {
  const t = fold(term);
  if (!prev || t.length < MIN_TERM || !t.startsWith(fold(prev.term))) return [];
  return prev.items.filter((i) => fold(i.label).includes(t));
}

/** Tamamlanmış yanıtlar: terim anahtarı → kayıtlar (en eski kayıt sınır aşılınca atılır). Saf: yeni nesne döner, React state'ine uygundur. */
export type Answers = Readonly<Record<string, TaskTarget[]>>;

export function putAnswer(answers: Answers, key: string, items: TaskTarget[]): Answers {
  const next: Record<string, TaskTarget[]> = { ...answers };
  delete next[key]; // yeniden eklenen kayıt en yeni sayılır (ekleme sırası)
  next[key] = items;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - CACHE_MAX))) delete next[k];
  return next;
}

export function dropAnswer(answers: Answers, key: string): Answers {
  if (!(key in answers)) return answers;
  const next: Record<string, TaskTarget[]> = { ...answers };
  delete next[key];
  return next;
}
