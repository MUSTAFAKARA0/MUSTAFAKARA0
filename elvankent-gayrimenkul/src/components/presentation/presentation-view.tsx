'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CalendarClock, CalendarPlus, Check, Heart, Link2Off, Phone, Sparkles, ThumbsDown } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { PropertyCard } from '@/components/property/property-card';
import { Button } from '@/components/ui/button';
import { Field, FieldError, Input, Textarea } from '@/components/ui/form-controls';
import { telHref } from '@/lib/contact-links';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AppointmentField } from '@/modules/presentations/core';
import type { PropertyCard as PropertyCardData } from '@/modules/properties/types';

/**
 * P4 Akıllı Sunum · ziyaretçi sayfası. Sayfa sunucuda ANAHTARSIZ bir kabuktur; anahtar tarayıcıda URL parçasından
 * (/s#<anahtar>) okunur ve yalnız POST gövdesinde /api/sunum'a gönderilir. Eski biçimli bağlantı (/koleksiyon/<anahtar>)
 * adres çubuğunda /s#<anahtar>'a çevrilir. Açılış, sayfa 2 sn görünür kaldıktan sonra bildirilir (önizleme / bot sayılmasın).
 */
type Reaction = 'like' | 'not_interested' | null;
type State = 'active' | 'sold' | 'rented' | 'unavailable';
interface Item {
  state: State;
  note: string | null;
  reaction: Reaction;
  card: PropertyCardData | null;
}
interface Ok {
  status: 'ok';
  interactive: boolean;
  requestsOpen: boolean;
  title: string;
  message: string | null;
  createdAt: string;
  expiresAt: string | null;
  agentName: string | null;
  office: { name: string; phone: string | null };
  items: Item[];
  removed: number;
}
type View = { status: 'loading' } | { status: 'not_found' | 'revoked' | 'expired' | 'rate_limited' | 'error' } | Ok;

const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
const REQUEST_TIMEOUT_MS = 15_000;
const STATE_LABEL: Record<Exclude<State, 'active'>, string> = { sold: 'Satıldı', rented: 'Kiralandı', unavailable: 'Yayında değil' };

async function post(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  // Yanıt gelmeyen istek sonsuza dek beklemesin (randevu penceresi gönderim sürerken kapatılamaz; telefonda Escape yok).
  // AbortController + zamanlayıcı: AbortSignal.timeout eski tarayıcılarda (iOS 16 öncesi, Chrome 103 öncesi) yoktur ve
  // orada her isteği düşürürdü. Süre yanıt gövdesinin okunmasını da kapsar.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch('/api/sunum', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    return (await res.json().catch(() => ({ status: 'error' }))) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

function readToken(): string | null {
  const legacy = /^\/koleksiyon\/([^/?#]+)\/?$/.exec(window.location.pathname);
  if (legacy && TOKEN_RE.test(legacy[1])) {
    // Anahtar adres yolundan parçaya taşınır: sonraki isteklerde ve paylaşımlarda sunucuya gitmez
    window.history.replaceState(null, '', `/s#${legacy[1]}`);
    return legacy[1];
  }
  const hash = window.location.hash.replace(/^#/, '');
  return TOKEN_RE.test(hash) ? hash : null;
}

export function PresentationView() {
  const [view, setView] = useState<View>({ status: 'loading' });
  const token = useRef<string | null>(null);
  const [appointment, setAppointment] = useState<{ token: string; property: PropertyCardData | null } | null>(null);
  const openAppointment = (property: PropertyCardData | null) => token.current && setAppointment({ token: token.current, property });

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<View> => {
      const t = readToken();
      token.current = t;
      if (!t) return { status: 'not_found' };
      const d = await post({ action: 'get', token: t });
      if (d.status === 'ok') return d as unknown as Ok;
      if (d.status === 'unavailable') return { status: 'error' };
      return { status: ['revoked', 'expired', 'rate_limited', 'error'].includes(String(d.status)) ? (d.status as 'revoked') : 'not_found' };
    };
    load()
      .then((v) => !cancelled && setView(v))
      .catch(() => !cancelled && setView({ status: 'error' }));
    // Aynı sekmeye başka bir sunum bağlantısı yapıştırılırsa sayfa yeni anahtarla baştan yüklenir
    const onHash = () => window.location.reload();
    window.addEventListener('hashchange', onHash);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  // Gerçek açılış: sayfa görünürken 2 sn sonra, bir kez
  const interactive = view.status === 'ok' && view.interactive;
  useEffect(() => {
    if (!interactive || !token.current) return;
    let sent = false;
    let timer: number | undefined;
    const arm = () => {
      window.clearTimeout(timer);
      if (sent || document.visibilityState !== 'visible') return;
      timer = window.setTimeout(() => {
        if (sent || document.visibilityState !== 'visible') return;
        sent = true;
        void post({ action: 'seen', token: token.current }).catch(() => undefined);
      }, 2000);
    };
    arm();
    document.addEventListener('visibilitychange', arm);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', arm);
    };
  }, [interactive]);

  const react = useCallback(async (propertyId: string, current: Reaction, next: Exclude<Reaction, null>) => {
    const reaction = current === next ? 'clear' : next;
    const d: Record<string, unknown> = await post({ action: 'feedback', token: token.current, propertyId, reaction }).catch(() => ({ status: 'error' }));
    if (d.status !== 'ok') return false;
    setView((v) =>
      v.status === 'ok' ? { ...v, items: v.items.map((i) => (i.card?.id === propertyId ? { ...i, reaction: (d.reaction as Reaction) ?? null } : i)) } : v,
    );
    return true;
  }, []);

  if (view.status === 'loading') {
    return (
      <div className="container-page py-16 sm:py-24" role="status" aria-live="polite">
        <div className="mx-auto h-8 w-64 max-w-full animate-pulse motion-reduce:animate-none rounded-lg bg-surface-muted" />
        <div className="mx-auto mt-4 h-4 w-80 max-w-full animate-pulse motion-reduce:animate-none rounded bg-surface-muted" />
        <span className="sr-only">Sunum yükleniyor…</span>
      </div>
    );
  }
  if (view.status !== 'ok') {
    const text = {
      expired: ['Bu sunumun süresi doldu', 'Güncel seçenekler için danışmanınızla iletişime geçebilir veya tüm ilanlara göz atabilirsiniz.'],
      revoked: ['Bu sunum artık paylaşılmıyor', 'Güncel seçenekler için danışmanınızla iletişime geçebilir veya tüm ilanlara göz atabilirsiniz.'],
      rate_limited: ['Çok fazla deneme yapıldı', 'Lütfen bir dakika sonra sayfayı yenileyin.'],
      error: ['Sunum şu anda açılamıyor', 'Lütfen biraz sonra yeniden deneyin.'],
      not_found: ['Sunum bulunamadı', 'Bağlantı eksik ya da hatalı olabilir. Danışmanınızdan bağlantıyı yeniden isteyebilirsiniz.'],
    }[view.status];
    return (
      <div className="container-page py-16 sm:py-24">
        <EmptyState
          headingLevel={1}
          icon={view.status === 'expired' ? CalendarClock : Link2Off}
          title={text[0]}
          description={text[1]}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild>
                <a href="/ilanlar">İlanlara git</a>
              </Button>
              <Button asChild variant="outline">
                <a href="/iletisim">İletişime geçin</a>
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const tel = telHref(view.office.phone);
  const visible = view.items.filter((i) => i.card);
  const hidden = view.items.length - visible.length;
  return (
    <>
      <div className="border-b border-border bg-surface">
        <div className="container-page pt-10 pb-12 sm:pt-14 sm:pb-16">
          <p className="eyebrow flex items-center gap-2">
            <Sparkles className="size-4" aria-hidden /> Size özel sunum
          </p>
          <h1 className="mt-3 max-w-4xl font-display text-display-xl text-foreground">{view.title}</h1>
          {view.message && (
            <div className="mt-5 max-w-2xl space-y-3 text-[16.5px] leading-relaxed text-muted-foreground">
              {view.message
                .split(/\n{2,}/)
                .map((p) => p.trim())
                .filter(Boolean)
                .map((p, i) => (
                  <p key={i} className="whitespace-pre-line">
                    {p}
                  </p>
                ))}
            </div>
          )}
          <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span>{[view.agentName, view.office.name].filter(Boolean).join(' · ')}</span>
            <span>{formatDate(view.createdAt)}</span>
            {view.expiresAt && <span>Bu bağlantı {formatDate(view.expiresAt)} tarihine kadar geçerlidir.</span>}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {view.requestsOpen && (
              <Button size="lg" onClick={() => openAppointment(null)}>
                <CalendarPlus /> Randevu isteyin
              </Button>
            )}
            {tel && (
              <Button asChild variant="outline" size="lg">
                <a href={tel}>
                  <Phone /> Ofisi arayın
                </a>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="container-page py-12 sm:py-16">
        {visible.length === 0 ? (
          <EmptyState
            icon={Link2Off}
            title="Bu sunumdaki ilanlar artık yayında değil"
            description="Güncel seçenekler için danışmanınızla iletişime geçebilirsiniz."
          />
        ) : (
          <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3" aria-label="Sunumdaki ilanlar">
            {visible.map((item) => (
              <PresentationItem
                key={item.card!.id}
                item={item}
                interactive={view.interactive}
                requestsOpen={view.requestsOpen}
                onReact={react}
                onView={() => void post({ action: 'view', token: token.current, propertyId: item.card!.id }).catch(() => undefined)}
                onAppointment={() => openAppointment(item.card)}
              />
            ))}
          </ul>
        )}
        {(hidden > 0 || view.removed > 0) && (
          <p className="mt-10 text-sm text-muted-foreground">
            {[hidden > 0 ? `${hidden} ilan şu anda yayında değil` : null, view.removed > 0 ? `${view.removed} ilan kaldırıldı` : null]
              .filter(Boolean)
              .join(' · ')}
            .
          </p>
        )}
      </div>

      {appointment && view.requestsOpen && (
        <AppointmentDialog token={appointment.token} property={appointment.property} officeName={view.office.name} onClose={() => setAppointment(null)} />
      )}
    </>
  );
}

function PresentationItem({
  item,
  interactive,
  requestsOpen,
  onReact,
  onView,
  onAppointment,
}: {
  item: Item;
  interactive: boolean;
  requestsOpen: boolean;
  onReact: (propertyId: string, current: Reaction, next: 'like' | 'not_interested') => Promise<boolean>;
  onView: () => void;
  onAppointment: () => void;
}) {
  const card = item.card!;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const live = item.state === 'active';
  // Yalnız ilan bağlantısına tıklama (orta tuş dahil) görüntüleme sayılır; favori / karşılaştır düğmeleri sayılmaz
  const viewed = (e: React.MouseEvent) => {
    if ((e.target as Element).closest('a[href^="/ilan/"]')) onView();
  };
  async function press(next: 'like' | 'not_interested') {
    setBusy(true);
    setFailed(false);
    const ok = await onReact(card.id, item.reaction, next);
    setFailed(!ok);
    setBusy(false);
  }
  return (
    <li className="flex flex-col">
      {/* İlana gidiş (yeni sekme) bir görüntüleme olarak bildirilir; anahtar ilan sayfasına taşınmaz */}
      <div className="relative" onClickCapture={interactive ? viewed : undefined} onAuxClickCapture={interactive ? viewed : undefined}>
        <PropertyCard property={card} />
        {!live && (
          <span className="absolute top-4 left-4 z-10 rounded-full bg-foreground px-3 py-1 text-[12.5px] font-semibold text-background">
            {STATE_LABEL[item.state as 'sold']}
          </span>
        )}
      </div>
      {item.note && (
        <p className="mt-3 rounded-xl bg-accent-soft px-4 py-3 text-[14.5px] leading-relaxed text-foreground">
          <span className="font-semibold">Danışman notu:</span> {item.note}
        </p>
      )}
      {interactive && live && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={item.reaction === 'like' ? 'primary' : 'outline'}
            aria-pressed={item.reaction === 'like'}
            disabled={busy}
            onClick={() => press('like')}
            className="min-h-11"
          >
            {item.reaction === 'like' ? <Check /> : <Heart />} Beğendim
          </Button>
          <Button
            size="sm"
            variant={item.reaction === 'not_interested' ? 'primary' : 'outline'}
            aria-pressed={item.reaction === 'not_interested'}
            disabled={busy}
            onClick={() => press('not_interested')}
            className="min-h-11"
          >
            <ThumbsDown /> İlgilenmiyorum
          </Button>
          {requestsOpen && (
            <Button size="sm" variant="ghost" onClick={onAppointment} className="min-h-11">
              <CalendarPlus /> Randevu iste
            </Button>
          )}
          <p className={failed ? 'w-full text-[13px] text-danger' : 'sr-only'} role="status">
            {failed ? 'Kaydedilemedi; lütfen yeniden deneyin.' : ''}
          </p>
        </div>
      )}
    </li>
  );
}

/** Yanıttaki alan; alan adı göndermeyen yanıtta durum kodundan çıkarılır */
function errorField(d: Record<string, unknown>): AppointmentField | null {
  if (d.status === 'consent_required') return 'kvkk';
  if (d.status === 'contact_required') return 'phone';
  const known: readonly unknown[] = ['fullName', 'phone', 'email', 'message', 'kvkk'] satisfies AppointmentField[];
  return d.status === 'invalid_form' && known.includes(d.field) ? (d.field as AppointmentField) : null;
}

function AppointmentDialog({
  token,
  property,
  officeName,
  onClose,
}: {
  token: string;
  property: PropertyCardData | null;
  officeName: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ field: AppointmentField | null; message: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const doneRef = useRef<HTMLParagraphElement>(null);
  // Onay iletisi gelince odak ona taşınır: gönder düğmesi ekrandan kalkınca odak sayfaya düşmesin, ekran okuyucu iletiyi okusun
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);
  // Hatalı alan odağı alır (her gönderimde yeniden)
  useEffect(() => {
    if (error?.field) formRef.current?.querySelector<HTMLElement>(`[name="${error.field}"]`)?.focus();
  }, [error]);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Odak pencerede tutulur (Tab döngüsü), Escape kapatır, kapanınca odak açan düğmeye döner
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    formRef.current?.querySelector<HTMLInputElement>('input[name="fullName"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return closeRef.current();
      if (e.key !== 'Tab' || !boxRef.current) return;
      const nodes = [...boxRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([tabindex="-1"]), textarea')].filter(
        (n) => n.offsetParent !== null,
      );
      if (!nodes.length) return;
      const [first, last] = [nodes[0], nodes[nodes.length - 1]];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const d = await post({
      action: 'appointment',
      token,
      requestId,
      propertyId: property?.id ?? null,
      fullName: String(f.get('fullName') ?? ''),
      phone: String(f.get('phone') ?? ''),
      email: String(f.get('email') ?? ''),
      message: String(f.get('message') ?? ''),
      kvkk: f.get('kvkk') === 'on',
      trap: String(f.get('ps_extra') ?? ''),
    }).catch(() => ({ status: 'error' }) as Record<string, unknown>);
    setPending(false);
    if (d.status === 'ok') return setDone('Randevu isteğiniz alındı. Danışmanınız sizinle iletişime geçecek.');
    if (d.status === 'already_received') return setDone('Bu ilan için bugünkü randevu isteğiniz zaten alındı. Danışmanınız sizinle iletişime geçecek.');
    const message =
      {
        invalid_form: String(d.message ?? 'Bilgileri kontrol edin.'),
        consent_required: 'Devam etmek için KVKK aydınlatma metnini okuduğunuzu işaretleyin.',
        contact_required: 'Size ulaşabilmemiz için telefon veya e-posta girin.',
        rate_limited: 'Bugün için çok fazla istek gönderildi. Lütfen ofisi arayın.',
        property_unavailable: 'Bu ilan artık yayında değil.',
        requests_closed: 'Randevu isteği şu anda alınamıyor. Lütfen ofisi arayın.',
        unavailable: 'Randevu isteği şu anda alınamıyor. Lütfen ofisi arayın.',
        expired: 'Bu sunumun süresi doldu.',
        revoked: 'Bu sunum artık paylaşılmıyor.',
      }[String(d.status)] ?? 'İstek gönderilemedi; lütfen yeniden deneyin.';
    setError({ field: errorField(d), message });
  }

  const err = (field: AppointmentField) => (error?.field === field ? error.message : null);
  /** Hatalı alanın işareti ve iletisine bağı */
  const marked = (field: AppointmentField, id: string) => ({ 'aria-invalid': Boolean(err(field)), 'aria-describedby': err(field) ? `${id}-error` : undefined });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && !pending && onClose()}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-6 shadow-xl sm:rounded-3xl"
      >
        <h2 id={titleId} className="text-xl font-bold">
          Randevu isteyin
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {property ? `${property.referenceNo} · ${property.title}` : `${officeName} sizinle iletişime geçsin.`}
        </p>
        {done ? (
          <div className="mt-6">
            <p ref={doneRef} tabIndex={-1} className="rounded-xl bg-success-soft px-4 py-3 text-[14.5px] text-success outline-none" role="status">
              {done}
            </p>
            <Button className="mt-5 w-full" onClick={onClose}>
              Kapat
            </Button>
          </div>
        ) : (
          <form ref={formRef} onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <Field label="Ad soyad" htmlFor="ps-name" required error={err('fullName')}>
              <Input id="ps-name" name="fullName" autoComplete="name" required minLength={2} maxLength={100} {...marked('fullName', 'ps-name')} />
            </Field>
            <Field label="Telefon" htmlFor="ps-phone" hint="Telefon ya da e-posta gereklidir." error={err('phone')}>
              <Input id="ps-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="05xx xxx xx xx" {...marked('phone', 'ps-phone')} />
            </Field>
            <Field label="E-posta" htmlFor="ps-email" optional error={err('email')}>
              <Input id="ps-email" name="email" type="email" autoComplete="email" maxLength={160} {...marked('email', 'ps-email')} />
            </Field>
            <Field label="Notunuz" htmlFor="ps-message" optional hint="Uygun olduğunuz gün ve saatleri yazabilirsiniz." error={err('message')}>
              <Textarea id="ps-message" name="message" rows={3} maxLength={1000} {...marked('message', 'ps-message')} />
            </Field>
            <div className="hidden" aria-hidden>
              <label htmlFor="ps-extra">Bu alanı boş bırakın</label>
              <input id="ps-extra" name="ps_extra" tabIndex={-1} autoComplete="off" />
            </div>
            <div>
              <label className="flex items-start gap-3 text-[13.5px] leading-relaxed text-muted-foreground">
                <input type="checkbox" name="kvkk" className="mt-0.5 size-5 shrink-0" required {...marked('kvkk', 'ps-kvkk')} />
                <span>
                  Randevu isteğimin yanıtlanması amacıyla kişisel verilerimin işlenmesine ilişkin{' '}
                  <a href="/kvkk" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                    KVKK Aydınlatma Metni
                  </a>
                  &apos;ni okudum.
                </span>
              </label>
              <FieldError id="ps-kvkk-error" message={err('kvkk')} />
            </div>
            {/* Belli bir alana ait olmayan hata; alan hatası alanın altında yazar */}
            {!error?.field && (
              <p className={cn('text-[13.5px] text-danger', !error && 'sr-only')} role="alert">
                {error?.message ?? ''}
              </p>
            )}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              {/* Gönderim sürerken kapalı: çift dokunmada ikinci dokunuş, hata satırı kaybolunca aynı yere kayan bu düğmeye düşüp
                  pencereyi (ve gelecek onay iletisini) kapatmasın. Escape yine kapatır. */}
              <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
                Vazgeç
              </Button>
              <Button type="submit" loading={pending}>
                İsteği gönder
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
