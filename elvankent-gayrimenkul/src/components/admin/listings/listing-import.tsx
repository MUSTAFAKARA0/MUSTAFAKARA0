'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import Link from '@/components/common/intent-link';
import { StatusPill, type PillTone } from '@/components/ks';
import { Panel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';
import { ChoiceChip } from '@/components/ui/choice';
import { Checkbox } from '@/components/ui/form-controls';
import { IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, IMPORT_RESULT_LABELS, type ImportColumnValues, type ImportPreview, type ImportResponse, type ImportResultKind } from '@/modules/properties/listing-import-view';

const TONE: Record<ImportResultKind, PillTone> = { yeni: 'success', hata: 'danger', dosyada: 'warning', ofiste: 'neutral', sinir: 'warning', atlandi: 'neutral' };
const RESULTS = Object.keys(IMPORT_RESULT_LABELS) as ImportResultKind[];
const NETWORK = 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.';

type Busy = 'preview' | 'write' | null;
/** Hatanın gösterildiği yer: satır listesi uzun olduğundan ileti, basılan düğmenin ya da yenilenen önizlemenin yanında çıkar */
type ErrorPlace = 'file' | 'preview' | 'approve';

export function ListingImport({ siteOnly, values }: { siteOnly: boolean; values: ImportColumnValues[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLParagraphElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  /** Dosya seçildiği anda belleğe alınır: diskte sonradan değişse de önizlenen içerik gönderilir */
  const [file, setFile] = useState<{ name: string; body: Blob } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [skipNeighborhood, setSkipNeighborhood] = useState(false);
  const [skipErrors, setSkipErrors] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<{ text: string; place: ErrorPlace } | null>(null);
  const [done, setDone] = useState<{ added: number; warning?: string } | null>(null);
  const stamp = preview?.stamp;

  useEffect(() => {
    if (stamp) previewRef.current?.focus();
  }, [stamp]);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  async function send(target: { name: string; body: Blob }, neighborhood: boolean, approve?: { stamp: string; skipErrors: boolean }) {
    setBusy(approve ? 'write' : 'preview');
    setError(null);
    const fail = (text: string, place: ErrorPlace) => {
      setError({ text, place });
      // Seçenek denetlenemedi: kutu, ekranda duran önizlemenin hâline döner
      if (!approve && place === 'approve') setSkipNeighborhood(!neighborhood);
    };
    const here: ErrorPlace = preview && target === file ? 'approve' : 'file';
    const form = new FormData();
    form.set('file', target.body, 'ilanlar');
    if (neighborhood) form.set('mahallesiz', '1');
    if (approve) {
      form.set('onay', approve.stamp);
      if (approve.skipErrors) form.set('hatalilari-atla', '1');
    }
    try {
      const res = await fetch('/api/admin/ilan-aktar', { method: 'POST', body: form });
      const data = (await res.json().catch(() => null)) as ImportResponse | null;
      if (!data) {
        fail(res.status === 413 ? 'Dosya çok büyük.' : 'Beklenmeyen bir yanıt geldi. Sonucu görmek için dosyayı yeniden yükleyin; eklenmiş ilanlar yeniden eklenmez.', here);
      } else if (!data.ok) {
        const changed = data.preview && data.preview.stamp !== approve?.stamp;
        fail(data.error, changed ? 'preview' : here);
        if (data.preview) setPreview(data.preview);
      } else if ('preview' in data) {
        setPreview(data.preview);
        setSkipErrors(false);
      } else {
        setDone({ added: data.added, warning: data.warning });
        setPreview(null);
        setFile(null);
        router.refresh();
      }
    } catch {
      fail(approve ? `${NETWORK} İlanların eklenip eklenmediğini görmek için dosyayı yeniden yükleyin; eklenmiş ilanlar yeniden eklenmez.` : NETWORK, here);
    } finally {
      setBusy(null);
    }
  }

  async function choose(picked: File) {
    setDone(null);
    setPreview(null);
    setFile(null);
    setSkipNeighborhood(false);
    setOnlyIssues(false);
    if (picked.size > IMPORT_MAX_BYTES) return setError({ text: `Dosya çok büyük (en fazla ${IMPORT_MAX_BYTES >> 20} MB).`, place: 'file' });
    let body: Blob;
    try {
      body = new Blob([await picked.arrayBuffer()]);
    } catch {
      return setError({ text: 'Dosya okunamadı. Excel’de açıksa kapatıp yeniden seçin.', place: 'file' });
    }
    const next = { name: picked.name, body };
    setFile(next);
    await send(next, false);
  }

  const counts = preview?.counts;
  const issues = preview?.rows.filter((r) => r.messages.length > 0) ?? [];
  const rows = onlyIssues ? issues : (preview?.rows ?? []);
  const ready = Boolean(preview && counts && counts.yeni > 0 && !preview.blocked.length && (counts.hata === 0 || skipErrors));

  const errorAt = (place: ErrorPlace) =>
    error?.place === place && (
      <p ref={errorRef} role="alert" className="my-4 scroll-my-24 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium break-words text-danger">
        {error.text}
      </p>
    );

  return (
    <div className="grid max-w-4xl grid-cols-1 gap-6">
      {done && (
        <div ref={doneRef} tabIndex={-1} role="status" data-testid="import-done" className="rounded-2xl border border-border bg-success-soft p-5 outline-none">
          <p className="flex items-center gap-2 text-[15.5px] font-bold text-success">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden /> {done.added} ilan taslak olarak eklendi
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-foreground/85">Taslaklar sitede görünmez. Fotoğraflarını ekleyip kontrol ettikten sonra yayınlayın.</p>
          {done.warning && <p className="mt-2 text-sm font-medium text-warning">{done.warning}</p>}
          <Button asChild className="mt-4">
            <Link href="/admin/ilanlar?durum=draft">Taslakları gör</Link>
          </Button>
        </div>
      )}

      <Panel title="1. Dosyayı seçin" id="dosya">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>
            Excel (.xlsx) ya da CSV; en fazla {IMPORT_MAX_BYTES >> 20} MB ve {IMPORT_MAX_ROWS} ilan. İlk satır sütun başlıklarıdır.
          </li>
          <li>Şablondaki başlıkları kullanın. Durumu “Yayında” olmayan satırlar ve tanınmayan sütunlar alınmaz.</li>
          <li>Mal sahibinin adını, telefonunu ya da başka kişisel bilgisini dosyaya yazmayın.</li>
          {siteOnly && <li>Açık adres alınmaz; o sütunu boş bırakın.</li>}
        </ul>
        <details className="mt-4 rounded-xl border border-border" data-testid="import-values">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold text-foreground">Kabul edilen değerler</summary>
          <dl className="space-y-3 border-t border-border p-4 text-sm leading-relaxed">
            {values.map((v) => (
              <div key={v.column}>
                <dt className="font-semibold text-foreground">{v.column}</dt>
                <dd className="text-muted-foreground">
                  {v.values.join(', ')}
                  {v.column === 'Kat' && ' (öteki katlarda da yalnız rakam)'}
                </dd>
              </div>
            ))}
          </dl>
        </details>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-testid="import-file"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            if (picked) void choose(picked);
          }}
        />
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Button loading={busy === 'preview'} disabled={busy !== null} onClick={() => inputRef.current?.click()}>
            {busy !== 'preview' && <Upload />} {file ? 'Başka dosya seç' : 'Dosya seç'}
          </Button>
          <Button asChild variant="outline">
            <a href="/api/admin/ilan-aktar" download>
              <Download /> Boş şablonu indir
            </a>
          </Button>
        </div>
        {file && (
          <p className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground">
            <FileSpreadsheet className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-all">{file.name}</span>
          </p>
        )}
        {busy === 'preview' && (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            Dosya denetleniyor…
          </p>
        )}
        {errorAt('file')}
      </Panel>

      {preview && counts && file && (
        <div data-testid="import-preview">
          <Panel title="2. Kontrol edin" id="onizleme">
            <p ref={previewRef} tabIndex={-1} className="mb-4 w-fit scroll-mt-40 rounded text-sm text-muted-foreground">
              {preview.office} · Henüz hiçbir ilan eklenmedi.
            </p>
            {errorAt('preview')}
            <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {RESULTS.map((key) => (
                <div key={key} className="rounded-xl bg-surface-muted px-3.5 py-2.5" data-testid={`import-count-${key}`}>
                  <dt className="text-[12.5px] text-muted-foreground">{IMPORT_RESULT_LABELS[key]}</dt>
                  <dd className="numeric mt-0.5 text-lg font-bold text-foreground">{counts[key]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] text-muted-foreground">
              Şu an {preview.limit.used} ilanınız var; {preview.limit.max === null ? 'paketinizde ilan sınırı yok.' : `paketinizin sınırı ${preview.limit.max} ilan (taslaklar dahil).`}
            </p>
            {preview.notes.length > 0 && (
              <ul className="mt-3 space-y-1.5 rounded-xl bg-warning-soft px-4 py-3 text-[13px] leading-relaxed break-words text-warning">
                {preview.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}

            <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-foreground">Satırlar</h3>
              {issues.length > 0 && issues.length < preview.rows.length && (
                <ChoiceChip size="sm" pressed={onlyIssues} onPressedChange={setOnlyIssues}>
                  Yalnız açıklaması olanlar ({issues.length})
                </ChoiceChip>
              )}
            </div>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Dosyada ilan satırı yok.</p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {rows.map((r) => (
                  <li key={r.no} className="px-4 py-3" data-testid={`import-row-${r.no}`} data-result={r.result}>
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
                      <div className="min-w-0 flex-1 basis-52">
                        <p className="text-[12.5px] text-muted-foreground">
                          Satır {r.no}
                          {r.ref && <span className="break-all"> · {r.ref}</span>}
                        </p>
                        <p className="text-sm font-semibold break-words text-foreground">{r.title || 'Başlık yok'}</p>
                      </div>
                      <StatusPill tone={TONE[r.result]}>{IMPORT_RESULT_LABELS[r.result]}</StatusPill>
                    </div>
                    {r.messages.length > 0 && (
                      <ul className="mt-1.5 space-y-1 text-[13px] leading-relaxed break-words">
                        {r.messages.map((m, i) => (
                          <li key={i} className={m.warning ? 'text-warning' : r.result === 'hata' ? 'text-danger' : 'text-muted-foreground'}>
                            {m.warning && 'Uyarı: '}
                            {m.column && <strong className="font-semibold">{m.column}: </strong>}
                            {m.text}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="3. Onaylayın" id="onay" className="mt-6">
            <div className="space-y-3">
              <Checkbox
                label="Listede olmayan mahalleyi boş bırak"
                description="Mahallesi listede bulunmayan ilan mahallesiz eklenir; sonra panelden seçebilirsiniz."
                checked={skipNeighborhood}
                disabled={busy !== null}
                onChange={(e) => {
                  setSkipNeighborhood(e.target.checked);
                  void send(file, e.target.checked);
                }}
              />
              {counts.hata > 0 && (
                <Checkbox
                  label={`${counts.hata} hatalı satırı atla, yalnız sağlam satırları ekle`}
                  description="Hatalı satırları sonra düzeltip aynı dosyayı yeniden yükleyebilirsiniz; eklenmiş ilanlar yeniden eklenmez."
                  checked={skipErrors}
                  disabled={busy !== null}
                  onChange={(e) => setSkipErrors(e.target.checked)}
                />
              )}
            </div>
            {preview.blocked.length > 0 && (
              <ul className="mt-4 space-y-1.5 rounded-xl bg-danger-soft px-4 py-3 text-sm leading-relaxed font-medium text-danger" data-testid="import-blocked">
                {preview.blocked.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
            {errorAt('approve')}
            <Button size="lg" className="mt-5 max-sm:w-full" loading={busy === 'write'} disabled={!ready || busy !== null} onClick={() => void send(file, skipNeighborhood, { stamp: preview.stamp, skipErrors })}>
              {counts.yeni > 0 ? `${counts.yeni} ilanı taslak olarak ekle` : 'Eklenecek yeni ilan yok'}
            </Button>
            <p className="mt-2.5 text-[13px] text-muted-foreground">İlanlar yayınlanmaz, taslak olarak eklenir. Var olan ilanlarınız değişmez.</p>
          </Panel>
        </div>
      )}
    </div>
  );
}
