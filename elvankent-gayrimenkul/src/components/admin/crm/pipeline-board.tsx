'use client';

import Link from '@/components/common/intent-link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import { useT } from '#i18n';
import { ArrowUpRight, Flag, GripVertical, Trophy, XCircle } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { useFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { SATIS_PANOSU } from '@/i18n/tr/panel/satis-panosu';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { moveLead } from '@/app/actions/admin-pipeline';
import { cn } from '@/lib/utils';
import { LOST_REASONS, type LeadIntent, type LostReason, type Priority, type StageKind } from '@/modules/crm/constants';

/**
 * P2-B · Satış panosu. Üç eşdeğer taşıma yolu (hepsi aynı sunucu eylemine gider; sürüm ve istek kimliğiyle):
 *   1. Masaüstü: kartı sürükleyip sütuna bırakma
 *   2. Klavye: kartta Boşluk / Enter ile seç → ← → ile hedef aşama → Enter ile bırak, Esc ile vazgeç (ekran okuyucuya duyurulur)
 *   3. Her kartta "Aşamaya taşı" seçimi (mobil ve yardımcı teknolojiler)
 * Mobilde (md altı) pano yerine aşama sekmeleri ve liste gösterilir. Hareketler `prefers-reduced-motion` ile kapanır.
 */
export interface BoardStage {
  id: string;
  name: string;
  kind: StageKind;
}

export interface BoardCardView {
  id: string;
  version: number;
  stageId: string;
  priority: Priority;
  expectedValue: number | null;
  currency: string;
  intent: LeadIntent | null;
  assignee: string | null;
  stageChangedAt: string | null;
  outcome: 'won' | 'lost' | null;
  lostReason: LostReason | null;
  customerName: string;
  propertyRef: string | null;
}

function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

const initials = (name: string | null) =>
  (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase('tr'))
    .join('') || '—';

export function PipelineBoard({ stages, cards: initial, canMove }: { stages: BoardStage[]; cards: BoardCardView[]; canMove: boolean }) {
  const t = useT(SATIS_PANOSU);
  const { formatPrice } = useFormat();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const uid = useId();
  const [cards, setCards] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ id: string; target: number } | null>(null);
  const [lost, setLost] = useState<{ cardId: string; stageId: string } | null>(null);
  const [announce, setAnnounce] = useState('');
  const [mobileStage, setMobileStage] = useState(stages.find((s) => s.kind === 'open')?.id ?? stages[0]?.id);
  // Bekleyen taşımalar (kart → hedef). Sunucudan gelen yeni veri bunların üzerine yazmaz (eşzamanlı taşımalar geri sıçramaz).
  const pending = useRef(new Map<string, Pick<BoardCardView, 'stageId' | 'outcome' | 'lostReason'>>());
  const [overlay, setOverlay] = useState<Record<string, Pick<BoardCardView, 'stageId' | 'outcome' | 'lostReason'>>>({});
  const focusAfter = useRef<string | null>(null);

  // Sunucudan yeni veri gelince (yeniden doğrulama, çakışma) yerel durum güncellenir; bekleyen taşımalar korunur
  const [base, setBase] = useState(initial);
  if (base !== initial) {
    setBase(initial);
    setCards(initial.map((c) => (overlay[c.id] ? { ...c, ...overlay[c.id] } : c)));
  }
  // Arşivlenmiş / kaldırılmış bir aşamanın sekmesi açık kalmaz
  if (mobileStage && !stages.some((s) => s.id === mobileStage)) setMobileStage(stages[0]?.id);

  // Taşımadan ve pencere kapanınca odak aynı karta döner (kart başka sütunda yeniden oluşur)
  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    const el = [...document.querySelectorAll<HTMLElement>(`[data-card-id="${id}"]`)].find((e) => e.offsetParent !== null);
    if (el) {
      el.focus();
      focusAfter.current = null;
    }
  });

  const say = (text: string) => setAnnounce((prev) => (prev === text ? `${text}​` : text));

  const byStage = useMemo(() => {
    const m = new Map<string, BoardCardView[]>(stages.map((s) => [s.id, []]));
    for (const c of cards) m.get(c.stageId)?.push(c);
    return m;
  }, [cards, stages]);

  async function commit(card: BoardCardView, stageId: string, lostReason?: LostReason, lostNote?: string) {
    if (stageId === card.stageId || pending.current.has(card.id)) return;
    const target = stages.find((s) => s.id === stageId);
    if (!target) return;
    if (target.kind === 'lost' && !lostReason) {
      setLost({ cardId: card.id, stageId });
      return;
    }
    const original = { stageId: card.stageId, outcome: card.outcome, lostReason: card.lostReason };
    const next = { stageId, outcome: target.kind === 'open' ? null : target.kind, lostReason: lostReason ?? null };
    pending.current.set(card.id, next);
    setOverlay((o) => ({ ...o, [card.id]: next }));
    focusAfter.current = card.id;
    setMobileStage(stageId); // mobilde kart görünür kalır
    setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, ...next } : c)));
    const revert = (message: string) => {
      setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, ...original } : c)));
      setMobileStage(original.stageId);
      focusAfter.current = card.id;
      toast.error(message);
      say(t('tasinamadi', { neden: message }));
    };
    try {
      const res = await moveLead({
        leadId: card.id,
        stageId,
        version: card.version,
        requestId: crypto.randomUUID(),
        lostReason: lostReason ?? null,
        lostNote: lostNote ?? null,
      });
      if (!res.ok) {
        revert(res.error);
        if (res.code === 'version_conflict') startTransition(() => router.refresh());
        return;
      }
      setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, version: res.data.version } : c)));
      say(t('tasindi', { ad: card.customerName, asama: target.name }));
      // Sunucu eylemi sayfayı yeniden doğrular (revalidatePath); ayrıca yenileme gerekmez
    } catch {
      revert(t('baglantiYok'));
    } finally {
      pending.current.delete(card.id);
      setOverlay((o) => {
        const rest = { ...o };
        delete rest[card.id];
        return rest;
      });
    }
  }

  function onCardKey(e: React.KeyboardEvent, card: BoardCardView) {
    // Kartın içindeki seçim kutusu ve bağlantı kendi tuşlarını kullanır; yalnız kartın kendisi odaktayken taşıma modu
    if (!canMove || e.target !== e.currentTarget) return;
    const current = stages.findIndex((s) => s.id === card.stageId);
    if (!picked || picked.id !== card.id) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setPicked({ id: card.id, target: current });
        say(t('secildi', { ad: card.customerName, sira: current + 1, toplam: stages.length }));
      }
      return;
    }
    const go = (next: number) => {
      e.preventDefault();
      setPicked({ id: card.id, target: next });
      say(t('hedef', { asama: stages[next]!.name, sira: next + 1, toplam: stages.length }));
    };
    if (e.key === 'ArrowRight') go(Math.min(stages.length - 1, picked.target + 1));
    else if (e.key === 'ArrowLeft') go(Math.max(0, picked.target - 1));
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(stages.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = stages[picked.target]!;
      setPicked(null);
      void commit(card, target.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setPicked(null);
      say(t('iptal'));
    }
  }

  const pickedTarget = picked ? stages[picked.target] : null;
  const lostCard = lost ? cards.find((c) => c.id === lost.cardId) : undefined;
  const hint = `${uid}-ipucu`;
  const cardProps = (c: BoardCardView) => ({
    card: c,
    stages,
    canMove,
    describedBy: canMove ? hint : undefined,
    picked: picked?.id === c.id,
    pickedTargetName: picked?.id === c.id ? pickedTarget?.name : undefined,
    onKeyDown: (e: React.KeyboardEvent) => onCardKey(e, c),
    onBlur: (e: React.FocusEvent) => {
      if (picked?.id === c.id && !e.currentTarget.contains(e.relatedTarget as Node | null)) setPicked(null);
    },
    onMove: (sid: string) => void commit(c, sid),
  });
  const mobileList = byStage.get(mobileStage ?? '') ?? [];

  return (
    <>
      <p className="sr-only" role="status">
        {announce}
      </p>
      <p id={hint} className="sr-only">
        {t('ipucu')}
      </p>

      {/* Mobil: aşama düğmeleri + liste */}
      <div className="md:hidden">
        <div role="group" aria-label={t('asamalar')} className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pt-1 pb-3">
          {stages.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={mobileStage === s.id}
              onClick={() => setMobileStage(s.id)}
              className={cn(
                'inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border px-4 text-[13.5px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                mobileStage === s.id ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface text-foreground',
              )}
            >
              {s.name}
              <span className={cn('numeric rounded-full px-1.5 text-[12px]', mobileStage === s.id ? 'bg-white/20' : 'bg-surface-muted')}>
                {byStage.get(s.id)?.length ?? 0}
              </span>
            </button>
          ))}
        </div>
        <ul className="space-y-3" aria-label={t('asamadakiler', { asama: stages.find((s) => s.id === mobileStage)?.name ?? '' })}>
          {mobileList.map((c) => (
            <li key={c.id}>
              <Card {...cardProps(c)} />
            </li>
          ))}
          {mobileList.length === 0 && (
            <li className="rounded-2xl border border-dashed border-border p-6 text-center text-[13.5px] text-muted-foreground">{t('asamaBos')}</li>
          )}
        </ul>
      </div>

      {/* Masaüstü: Kanban */}
      <div role="group" className="hidden snap-x gap-4 overflow-x-auto pt-1 pb-4 md:flex" aria-label={t('pano')}>
        {stages.map((s) => {
          const list = byStage.get(s.id) ?? [];
          const isOver = overStage === s.id || pickedTarget?.id === s.id;
          const value = list.reduce((acc, c) => acc + (c.expectedValue ?? 0), 0);
          return (
            <section
              key={s.id}
              aria-label={t('asamaSayisi', { asama: s.name, n: list.length })}
              data-stage={s.id}
              onDragOver={(e) => {
                if (!canMove || !dragId) return;
                e.preventDefault();
                if (overStage !== s.id) setOverStage(s.id);
              }}
              onDragLeave={(e) => {
                // Alt öğeler arasında gezinirken vurgu titremez
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverStage((o) => (o === s.id ? null : o));
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOverStage(null);
                const card = cards.find((c) => c.id === dragId);
                setDragId(null);
                if (card) void commit(card, s.id);
              }}
              className={cn(
                'flex w-[18.5rem] shrink-0 snap-start flex-col rounded-2xl border bg-surface-muted/50 transition-[box-shadow,border-color] duration-150 motion-reduce:transition-none',
                isOver ? 'border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_18%,transparent)]' : 'border-border',
                s.kind === 'won' && 'bg-success/5',
                s.kind === 'lost' && 'bg-danger/5',
              )}
            >
              <header className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-1.5 truncate text-[14px] font-bold">
                    {s.kind === 'won' && <Trophy className="size-4 shrink-0 text-success" aria-hidden />}
                    {s.kind === 'lost' && <XCircle className="size-4 shrink-0 text-danger" aria-hidden />}
                    {s.name}
                  </h2>
                  <p className="numeric text-[12px] text-muted-foreground">
                    {t('sayi', { n: list.length })}
                    {value > 0 ? ` · ${formatPrice(value)}` : ''}
                    {s.kind !== 'open' ? ` · ${t('son30Gun')}` : ''}
                  </p>
                </div>
              </header>
              <ol className="flex min-h-24 flex-1 flex-col gap-2.5 px-3 pb-3">
                {list.map((c) => (
                  <li
                    key={c.id}
                    draggable={canMove}
                    onDragStart={(e) => {
                      setDragId(c.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', c.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverStage(null);
                    }}
                    className={cn('transition-opacity duration-150 motion-reduce:transition-none', dragId === c.id && 'opacity-50')}
                  >
                    <Card {...cardProps(c)} draggable={canMove} />
                  </li>
                ))}
                {list.length === 0 && (
                  <li className="flex min-h-20 items-center justify-center rounded-xl border border-dashed border-border px-3 text-center text-[12.5px] text-muted-foreground">
                    {canMove ? t('yokBirakin') : t('yok')}
                  </li>
                )}
              </ol>
            </section>
          );
        })}
      </div>

      <LostDialog
        key={lost ? `${lost.cardId}-${lost.stageId}` : 'kapali'}
        open={Boolean(lost && lostCard)}
        name={lostCard?.customerName ?? ''}
        onClose={() => {
          if (lost) focusAfter.current = lost.cardId;
          setLost(null);
        }}
        onConfirm={async (reason, note) => {
          if (!lost) return;
          const l = lost;
          setLost(null);
          // Güncel kart (pencere açıkken gelen yenileme sürümü değiştirmiş olabilir)
          const current = cards.find((c) => c.id === l.cardId);
          if (current) await commit(current, l.stageId, reason, note);
        }}
      />
    </>
  );
}

function Card({
  card,
  stages,
  canMove,
  picked,
  pickedTargetName,
  describedBy,
  draggable,
  onMove,
  onKeyDown,
  onBlur,
}: {
  card: BoardCardView;
  stages: BoardStage[];
  canMove: boolean;
  picked?: boolean;
  pickedTargetName?: string;
  describedBy?: string;
  draggable?: boolean;
  onMove: (stageId: string) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onBlur?: (e: React.FocusEvent) => void;
}) {
  const t = useT(SATIS_PANOSU);
  const tCrm = useT(CRM);
  const { formatPrice } = useFormat();
  const uid = useId();
  const days = daysSince(card.stageChangedAt);
  const stageName = stages.find((s) => s.id === card.stageId)?.name ?? '';
  return (
    <article
      tabIndex={0}
      data-card-id={card.id}
      aria-label={picked ? t('kartSecili', { ad: card.customerName, asama: stageName }) : `${card.customerName}, ${stageName}`}
      aria-describedby={describedBy}
      data-picked={picked || undefined}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className={cn(
        'group relative rounded-xl border bg-surface p-3.5 shadow-xs transition-[transform,box-shadow] duration-150 hover:-translate-y-px hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        picked ? 'border-primary ring-2 ring-primary' : 'border-border',
      )}
    >
      {picked && pickedTargetName && (
        <p className="mb-2 inline-flex rounded-full bg-primary px-2.5 py-0.5 text-[12px] font-semibold text-primary-fg" aria-hidden>
          {t('tasiniyor', { asama: pickedTargetName })}
        </p>
      )}
      <div className="flex items-start gap-2">
        {draggable && <GripVertical className="mt-0.5 hidden size-4 shrink-0 cursor-grab text-muted-foreground/60 md:block" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{card.customerName}</p>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {card.intent ? etiketHaritasi(CRM, 'talepAmaci', tCrm)[card.intent] : t('genelTalep')}
            {card.propertyRef ? ` · ${card.propertyRef}` : ''}
          </p>
        </div>
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-ink"
          title={card.assignee ?? t('atanmamis')}
          aria-label={card.assignee ? t('sorumlu', { ad: card.assignee }) : t('sorumluYok')}
        >
          {initials(card.assignee)}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold',
            card.priority === 'high' ? 'bg-danger-soft text-danger' : card.priority === 'low' ? 'bg-surface-muted' : 'bg-surface-muted text-foreground/80',
          )}
        >
          <Flag className="size-3.5" aria-hidden /> {etiketHaritasi(CRM, 'oncelik', tCrm)[card.priority]}
        </span>
        {card.expectedValue !== null && card.expectedValue > 0 && (
          <span className="numeric font-semibold text-foreground">{formatPrice(card.expectedValue, (card.currency || 'TRY') as 'TRY')}</span>
        )}
        {card.outcome === 'lost' && card.lostReason && <span>{etiketHaritasi(CRM, 'kayipNedeni', tCrm)[card.lostReason]}</span>}
        {days !== null && card.outcome === null && <span className="numeric">{days === 0 ? t('bugun') : t('gundur', { n: days })}</span>}
      </div>
      <div className="mt-3 flex items-center gap-2">
        {canMove && (
          <>
            <label htmlFor={`${uid}-move`} className="sr-only">
              {t('asamayaTasi', { ad: card.customerName })}
            </label>
            <Select
              id={`${uid}-move`}
              value={card.stageId}
              onChange={(e) => onMove(e.target.value)}
              wrapperClassName="flex-1"
              className="h-9 text-[13px] pointer-coarse:h-11"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </>
        )}
        <Button asChild variant="ghost" size="icon-sm" aria-label={t('ac', { ad: card.customerName })}>
          <Link href={`/admin/talepler/${card.id}`}>
            <ArrowUpRight />
          </Link>
        </Button>
      </div>
    </article>
  );
}

export function LostDialog({
  open,
  name,
  onClose,
  onConfirm,
}: {
  open: boolean;
  name: string;
  onClose: () => void;
  onConfirm: (reason: LostReason, note: string) => Promise<void>;
}) {
  const t = useT(SATIS_PANOSU);
  const nedenler = etiketHaritasi(CRM, 'kayipNedeni', useT(CRM));
  const uid = useId();
  // Her açılışta temiz form: çağıran bileşen `key` ile yeniden oluşturur
  const [reason, setReason] = useState<LostReason | ''>('');
  const [note, setNote] = useState('');
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={t('kayipBaslik')} description={t('kayipAciklama', { ad: name })} size="sm">
        <form
          className="mt-5 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reason) await onConfirm(reason, note);
          }}
        >
          <Field label={t('neden')} htmlFor={`${uid}-reason`} required>
            <Select id={`${uid}-reason`} value={reason} onChange={(e) => setReason(e.target.value as LostReason)} required>
              <option value="">{t('secin')}</option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>
                  {nedenler[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('not')} htmlFor={`${uid}-note`} optional hint={t('notUyarisi')}>
            <Textarea id={`${uid}-note`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('vazgec')}
            </Button>
            <Button type="submit" variant="danger" disabled={!reason}>
              {t('kaybedildiKapat')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
