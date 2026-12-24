import { NextResponse } from 'next/server';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { SUNUM } from '@/i18n/tr/site/sunum';
import { getRequestFingerprint } from '@/lib/request';
import { isSameOrigin } from '@/lib/same-origin';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { zodHatasi } from '@/lib/zod-tr';
import { talepDiliniKaydet } from '@/modules/crm/talep-dili';
import { readBodyLimited } from '@/modules/monitoring/client-error-guard';
import { makePresentationBody, stateOfStatus, type ItemState } from '@/modules/presentations/core';
import { presentationSecretReady, requestContact, requestVisitor } from '@/modules/presentations/server';
import { getPropertiesByIds } from '@/modules/properties/queries';
import type { PropertyCard } from '@/modules/properties/types';
import { getTenantFromRequest } from '@/platform/tenant/tenant';

/**
 * P4 Akıllı Sunum · ziyaretçi uç noktası. Bağlantı anahtarı YALNIZ POST gövdesinde gelir (URL'de değil): istek günlüğüne,
 * hata raporuna ve Referer'a girmez. Denetimlerin tümü veritabanı fonksiyonlarının içindedir (present_*; yalnız
 * service_role çalıştırır); burası ziyaretçi özetini hesaplar, kiracıyı doğrular ve ilan kartlarını ekler.
 * Müşteriye e-posta / SMS / WhatsApp GÖNDERİLMEZ.
 *
 * Geçiş uyumu: veritabanı güncellemesi (P4-1) ya da gizli anahtar henüz yoksa sunum eski uyum fonksiyonuyla SALT OKUNUR
 * döner (interactive: false); etkileşimli işlemler "unavailable" yanıtı alır.
 */
export const dynamic = 'force-dynamic';

/** 4000 karakterlik metin sınırının bayt karşılığı (Türkçe karakterler birden çok bayttır) */
const MAX_BODY_BYTES = 16_000;

type Json = Record<string, unknown>;
const reply = (data: Json, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' } });
const missingFunction = (e: { code?: string; message?: string } | null) => !!e && /PGRST202|42883|Could not find the function/.test(`${e.code} ${e.message}`);

interface RawItem {
  property_id: string | null;
  note: string | null;
  state?: ItemState;
  reaction?: 'like' | 'not_interested' | null;
}
interface RawOk {
  status: 'ok';
  organization_id: string;
  title: string;
  message: string | null;
  created_at: string;
  expires_at: string | null;
  agent_name?: string | null;
  items: RawItem[];
  removed?: number;
}
type Raw = RawOk | { status: 'revoked' | 'expired'; organization_id: string } | { status: string };

export async function POST(request: Request) {
  try {
    return await handle(request);
  } catch {
    // Ayrıntı (anahtar, gövde, hata iletisi) günlüğe ve yanıta yazılmaz
    return reply({ status: 'error' }, 500);
  }
}

async function handle(request: Request) {
  if (request.headers.get('origin') && !isSameOrigin(request)) return reply({ status: 'not_found' }, 403);
  let json: unknown;
  try {
    const text = await readBodyLimited(request, MAX_BODY_BYTES);
    if (text === null || text.length > 4000) return reply({ status: 'invalid_request' }, 400);
    json = JSON.parse(text);
  } catch {
    return reply({ status: 'invalid_request' }, 400);
  }
  // Bu yolda dil öneki yoktur; yalnız İngilizce sunum sayfası dilini bildirir
  const dil = (json as { dil?: unknown } | null)?.dil === 'en' ? 'en' : 'tr';
  const t = ceviriciSunucu(SUNUM, dil);
  const parsed = makePresentationBody(t).safeParse(json, { error: zodHatasi(ceviriciSunucu(DOGRULAMA, dil)) });
  if (!parsed.success) {
    // Anahtar biçimi bozuksa bulunamadı ile aynı yanıt; form hataları alan iletisiyle
    const body = json as { action?: unknown } | null;
    if (body?.action === 'appointment' && !parsed.error.issues.some((i) => i.path[0] === 'token' || i.path[0] === 'requestId' || i.path[0] === 'propertyId')) {
      return reply({ status: 'invalid_form', message: parsed.error.issues[0]?.message ?? t('hata.invalid_form') }, 400);
    }
    return reply({ status: 'not_found' });
  }
  const body = parsed.data;
  const tenant = await getTenantFromRequest();
  if (!tenant) return reply({ status: 'not_found' });

  const { visitor, userAgent, automated } = await requestVisitor();
  // Bağlantı önizlemeleri ve basit botlar hiçbir işlem yapamaz (kesin insan doğrulaması değildir)
  if (automated) return reply({ status: 'unavailable' });

  const service = createServiceClient();
  const interactive = !!service && presentationSecretReady();

  if (body.action === 'get') {
    let raw: Raw | null = null;
    let live = false;
    if (interactive) {
      const r = await service.rpc('present_get', { p_token: body.token, p_visitor: visitor });
      if (!r.error) {
        raw = r.data as unknown as Raw;
        live = true;
      } else if (!missingFunction(r.error)) return reply({ status: 'error' }, 500);
    }
    if (!raw) {
      const r = await createAnonClient().rpc('get_public_collection', { p_token: body.token });
      if (r.error) return reply({ status: 'error' }, 500);
      raw = (r.data ?? { status: 'not_found' }) as unknown as Raw;
    }
    // Başka bir ofisin sunumu bu alan adında açılamaz. Kapalı varsayılan: bulunan her sunum (ok / revoked / expired) kurum
    // kimliğini taşımalıdır; taşımıyorsa (ör. bu sürümden eski get_public_collection) ya da kurum farklıysa bulunamadı döner.
    const rawOrg = 'organization_id' in raw ? raw.organization_id : undefined;
    if (raw.status !== 'not_found' && raw.status !== 'rate_limited' && rawOrg !== tenant.id) return reply({ status: 'not_found' });
    if (raw.status !== 'ok') return reply({ status: ['revoked', 'expired', 'rate_limited'].includes(raw.status) ? raw.status : 'not_found' });
    const ok = raw as RawOk;
    const cards = await getPropertiesByIds(
      tenant.id,
      ok.items.map((i) => i.property_id).filter((id): id is string => !!id),
      dil,
    );
    const byId = new Map<string, PropertyCard>(cards.map((c) => [c.id, c]));
    const items = ok.items
      .map((i) => {
        const card = i.property_id ? (byId.get(i.property_id) ?? null) : null;
        const state: ItemState = i.state ?? (card ? stateOfStatus(card.status) : 'unavailable');
        return { state, note: state === 'unavailable' ? null : i.note, reaction: i.reaction ?? null, card: state === 'unavailable' ? null : card };
      })
      // Kartı yüklenemeyen ilan "yayında değil" olarak gösterilir (kimlik ve not dönmez)
      .map((i) => (i.card ? i : { state: 'unavailable' as ItemState, note: null, reaction: null, card: null }));
    const s = tenant.settings;
    return reply({
      status: 'ok',
      interactive: live,
      // Kısıtlı abonelikte herkese açık talep / randevu formları kapalıdır (mevcut kural)
      requestsOpen: live && tenant.siteState === 'open',
      title: ok.title,
      message: ok.message,
      createdAt: ok.created_at,
      expiresAt: ok.expires_at,
      agentName: ok.agent_name ?? null,
      office: { name: s.display_name, phone: s.phone ?? null },
      items,
      removed: ok.removed ?? 0,
    });
  }

  if (!interactive) return reply({ status: 'unavailable' });

  // Başka bir ofisin sunumuna bu alan adından işlem de gönderilemez (okumadaki kiracı denetimiyle aynı): önce salt okunur
  // çözümleme yapılır; kurum bu sitenin kurumu değilse bulunamadı yanıtı döner ve hiçbir olay yazılmaz.
  const owner = await service.rpc('present_get', { p_token: body.token, p_visitor: visitor });
  if (owner.error) return reply({ status: missingFunction(owner.error) ? 'unavailable' : 'error' }, missingFunction(owner.error) ? 200 : 500);
  const own = (owner.data ?? { status: 'not_found' }) as { status: string; organization_id?: string };
  if (own.status !== 'not_found' && own.status !== 'rate_limited' && own.organization_id !== tenant.id) return reply({ status: 'not_found' });
  if (own.status !== 'ok') return reply({ status: ['revoked', 'expired', 'rate_limited'].includes(own.status) ? own.status : 'not_found' });

  if (body.action === 'seen') {
    const r = await service.rpc('present_seen', { p_token: body.token, p_visitor: visitor });
    if (r.error) return reply({ status: missingFunction(r.error) ? 'unavailable' : 'error' }, missingFunction(r.error) ? 200 : 500);
    return reply({ status: (r.data as { status?: string } | null)?.status ?? 'error' });
  }
  if (body.action === 'view') {
    const r = await service.rpc('present_view', { p_token: body.token, p_visitor: visitor, p_property: body.propertyId });
    if (r.error) return reply({ status: missingFunction(r.error) ? 'unavailable' : 'error' }, missingFunction(r.error) ? 200 : 500);
    return reply({ status: (r.data as { status?: string } | null)?.status ?? 'error' });
  }
  if (body.action === 'feedback') {
    const r = await service.rpc('present_feedback', { p_token: body.token, p_visitor: visitor, p_property: body.propertyId, p_reaction: body.reaction });
    if (r.error) return reply({ status: missingFunction(r.error) ? 'unavailable' : 'error' }, missingFunction(r.error) ? 200 : 500);
    const d = (r.data ?? { status: 'error' }) as { status: string; reaction?: string | null };
    return reply({ status: d.status, reaction: d.reaction ?? null });
  }

  // Randevu isteği. Bal küpü doluysa sessizce "alındı" (bot bilgi edinmesin); talep açılmaz.
  if (body.trap) return reply({ status: 'ok', duplicate: false });
  const contact = requestContact(body.phone, body.email);
  if (!contact) return reply({ status: 'invalid_form', message: t('hata.contact_required') }, 400);
  const { ipHash } = await getRequestFingerprint();
  const r = await service.rpc('present_request_appointment', {
    p_token: body.token,
    p_visitor: visitor,
    p_request: body.requestId,
    p_property: body.propertyId as string,
    p_full_name: body.fullName,
    p_phone: body.phone,
    p_email: body.email,
    p_message: body.message,
    p_appointment_at: null as unknown as string,
    p_kvkk_consent: true,
    p_contact: contact,
    p_ip_hash: ipHash,
    p_user_agent: userAgent,
  });
  if (r.error) return reply({ status: missingFunction(r.error) ? 'unavailable' : 'error' }, missingFunction(r.error) ? 200 : 500);
  const d = (r.data ?? { status: 'error' }) as { status: string; duplicate?: boolean };
  if (dil !== 'tr' && d.status === 'ok' && !d.duplicate) {
    // Fonksiyon talep kimliğini döndürmez; istek kaydından okunur. Okunamazsa ya da yazılamazsa istek yine alınmıştır
    const { data: istek } = await service.from('collection_appointment_requests').select('lead_id').eq('id', body.requestId).eq('organization_id', tenant.id).maybeSingle();
    if (istek?.lead_id) await talepDiliniKaydet(service, tenant.id, istek.lead_id, dil, 'sunum');
  }
  return reply({ status: d.status, duplicate: d.duplicate ?? false });
}
