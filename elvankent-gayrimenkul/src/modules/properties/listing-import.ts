import 'server-only';
import { createHash } from 'node:crypto';
import { fetchAll } from '@/lib/supabase/fetch-all';
import { readOrThrow } from '@/lib/supabase/read';
import { orgCanWrite } from '@/modules/crm/tasks';
import { toCsv } from '@/modules/export/csv';
import { IMPORT_MAX_BYTES, type ImportColumnValues, type ImportPreview, type ImportRow } from '@/modules/properties/listing-import-view';
import { getTaxonomy, neighborhoodsOfDistrict } from '@/modules/properties/taxonomy';
import { ActionError, assertNoDbError } from '@/platform/actions';
import type { OrgContext } from '@/platform/auth/session';
import { SITE_ONLY_ADDRESS_MESSAGE } from '@/platform/features/site-only';
import type { TablesInsert } from '@/types/supabase';
import { basliklar, gerekenIlceler, kabulEdilenler, planla, SAYFALAR } from '@/../scripts/excel-kurallar.mjs';
import { csvMetni, csvOku, Dur, PANEL_SINIR, xlsxOku } from '@/../scripts/excel-oku.mjs';
import { slugify } from '@/lib/slug';

/**
 * Panelden Excel / CSV ile ilan alma. Dosya okuma ve satır kuralları komut satırı aktarımıyla AYNI dosyalardadır
 * (scripts/excel-oku.mjs, excel-kurallar.mjs); burada yalnız panelin veri okuması, önizleme ve yazma vardır.
 *
 * Yazma kullanıcının kendi oturumuyla yapılır: ofis ayrımı, yetki, paket sınırı ve abonelik kuralını veritabanı da uygular. İlanların
 * hepsi tek komutla yazılır; biri reddedilirse hiçbiri kalmaz. Müşteri sayfası hiç açılmaz; tanınmayan sütunların değeri taşınmaz.
 */

type Satirlar = { no: number; hucreler: Map<number, { t: string; v: string | number }>; gizli?: boolean }[];
type Kayit = Pick<
  TablesInsert<'properties'>,
  | 'title' | 'description' | 'listing_type' | 'price' | 'currency' | 'city_id' | 'district_id' | 'neighborhood_id' | 'gross_m2' | 'net_m2'
  | 'room_count' | 'living_room_count' | 'building_age' | 'floor' | 'total_floors'
> & { id: string; property_type_id: number; category: TablesInsert<'properties'>['category']; address: string | null };
interface Bulgu { sutun: string; m: string }
interface PlanSatiri {
  no: number;
  portfoy?: string;
  h: Record<string, { t: string; v: string | number }>;
  hatalar: Bulgu[];
  uyarilar: Bulgu[];
  sonuc: ImportRow['result'];
  neden?: string;
  kayit?: Kayit;
}

export interface ImportOptions {
  /** Listede olmayan mahalle boş bırakılsın */
  skipNeighborhood: boolean;
}

export interface ImportPlan {
  preview: ImportPreview;
  records: { row: number; slug: string; record: Kayit }[];
}

function dosyaOku(buf: Buffer): { satirlar: Satirlar; notlar: string[]; bicim: 'xlsx' | 'csv' } {
  if (buf.length > IMPORT_MAX_BYTES) throw new Dur(`dosya çok büyük (en fazla ${IMPORT_MAX_BYTES >> 20} MB)`);
  const imza = buf.subarray(0, 4).toString('hex');
  if (imza === 'd0cf11e0') throw new Dur('eski Excel biçimi (.xls) ya da şifreli dosya; Excel\'de "Excel Çalışma Kitabı (.xlsx)" olarak, şifresiz kaydedin');
  if (!imza.startsWith('504b')) {
    const notlar = csvMetni(buf, { sinir: PANEL_SINIR, turkce: true }).kodlama === 'utf-8' ? [] : ['Dosya Türkçe Windows (1254) yazısı olarak okundu; başlıklardaki ğ, ş, ı, İ harflerinin doğru göründüğüne bakın.'];
    return { satirlar: csvOku(buf, { sinir: PANEL_SINIR, turkce: true }) as Satirlar, notlar, bicim: 'csv' };
  }
  const sayfalar = xlsxOku(buf, PANEL_SINIR);
  const adi = (k: 'ilan' | 'musteri') => sayfalar.filter((s) => slugify(s.ad) === slugify(SAYFALAR[k].ad));
  const ilan = adi('ilan');
  if (ilan.length > 1) throw new Dur('"İlanlar" sayfası birden çok');
  const sayfa = ilan[0] ?? (sayfalar.length === 1 && !adi('musteri').length ? sayfalar[0] : undefined);
  if (!sayfa) throw new Dur('dosyada "İlanlar" adlı sayfa yok');
  const digerleri = sayfalar.filter((s) => s !== sayfa).map((s) => s.ad.slice(0, 60));
  return {
    satirlar: sayfa.satirlar() as Satirlar,
    notlar: digerleri.length ? [`Okunmayan sayfalar: ${digerleri.slice(0, 10).join(', ')}. Bu ekran yalnız ilan alır.`] : [],
    bicim: 'xlsx',
  };
}

const benzer = (x: { title: string; price?: number | null; currency?: string | null; listing_type: string }) =>
  JSON.stringify([slugify(x.title), x.price ?? null, x.price ? x.currency : null, x.listing_type]);

/** Dosyayı okur ve ofisin şu anki hâline göre denetler. HİÇBİR ŞEY YAZMAZ; önizleme ve onay aynı işlevi kullanır. */
export async function planListingImport(ctx: OrgContext, buf: Buffer, options: ImportOptions): Promise<ImportPlan> {
  try {
    const { satirlar, notlar, bicim } = dosyaOku(buf);
    basliklar('ilan', satirlar[0]); // eksik sütun, veritabanına gidilmeden söylenir
    const [taxonomy, existing, canWrite] = await Promise.all([
      getTaxonomy(),
      fetchAll((a, b) =>
        ctx.supabase.from('properties').select('id, reference_no, slug, title, price, currency, listing_type, deleted_at').eq('organization_id', ctx.org.id).order('id').range(a, b),
      ),
      orgCanWrite(ctx),
    ]);
    assertNoDbError(existing.error);
    const ilceler: number[] = gerekenIlceler(satirlar, { iller: taxonomy.cities, ilceler: taxonomy.districts });
    const mahalleler: Awaited<ReturnType<typeof neighborhoodsOfDistrict>> = [];
    for (let i = 0; i < ilceler.length; i += 10) mahalleler.push(...(await Promise.all(ilceler.slice(i, i + 10).map(neighborhoodsOfDistrict))).flat());

    const etkin = existing.data.filter((x) => !x.deleted_at);
    const sinir = ctx.plan.limits.properties;
    const plan = planla(
      { ilan: satirlar },
      {
        ofis: { id: ctx.org.id },
        paket: { sinir, kullanilan: etkin.length },
        tipler: taxonomy.propertyTypes,
        iller: taxonomy.cities,
        ilceler: taxonomy.districts,
        mahalleler,
        semtler: mahalleler.flatMap((m) => m.aliases.map((a) => ({ neighborhood_id: m.id, slug: a.slug }))),
        ilanlar: existing.data.map((x) => ({ id: x.id, silinmis: Boolean(x.deleted_at) })),
        uyeler: [],
        musteriler: [],
        kisiselVeriSilinen: [],
      },
      {
        simdi: new Date(),
        mahallesizKabul: options.skipNeighborhood,
        mahallesizIpucu: 'boş bırakmak için "Listede olmayan mahalleyi boş bırak" seçeneğini işaretleyin',
        adresYasak: ctx.siteOnly ? SITE_ONLY_ADDRESS_MESSAGE : null,
        copIpucu: 'yeniden almak için ofis sahibi ya da yönetici ilanı çöp kutusundan kalıcı olarak silmeli ya da geri yükleyip panelden düzeltmeli',
        iletisimDenetle: true,
      },
    );
    const rows = plan.satirlar as unknown as PlanSatiri[];

    // Portföy numarası başka olan ya da panelden elle girilmiş aynı ilan kesin bilinemez: yalnız uyarılır
    const paneldeki = new Map(etkin.map((x) => [benzer(x), x.reference_no]));
    const dosyadaki = new Map<string, number>();
    for (const s of rows) {
      if (s.sonuc !== 'yeni' || !s.kayit) continue;
      const k = benzer(s.kayit);
      const ref = paneldeki.get(k);
      const no = dosyadaki.get(k);
      if (ref) s.uyarilar.push({ sutun: '', m: `panelde aynı başlık ve fiyatla bir ilan var (${ref}); yinelenen olabilir` });
      else if (no) s.uyarilar.push({ sutun: '', m: `${no}. satırla aynı başlık ve fiyat; yinelenen olabilir` });
      else dosyadaki.set(k, s.no);
    }

    const counts = plan.sayilar.ilan as ImportPreview['counts'];
    const blocked: string[] = [];
    if (!canWrite) blocked.push('Aboneliğiniz yeni kayda kapalı olduğu için ilan eklenemez.');
    if (counts.sinir) blocked.push(`Paketinizin ilan sınırı aşılıyor: ${counts.sinir} ilana yer yok. Dosyadan ilan çıkarın, eski ilanları silin ya da paketinizi yükseltin.`);
    const records = rows.filter((s) => s.sonuc === 'yeni' && s.kayit).map((s) => ({ row: s.no, slug: '', record: s.kayit! }));
    assignSlugs(records, existing.data.map((x) => x.slug));
    return {
      records,
      preview: {
        office: ctx.org.name,
        format: bicim,
        counts,
        limit: { max: sinir, used: etkin.length },
        notes: [...notlar, ...(plan.notlar as string[]).map((n) => `${n.replace('İlanlar: aktarılmayan', 'Alınmayan').replace(/^İlanlar: /, '')}.`)],
        blocked,
        rows: rows.map((s) => ({
          no: s.no,
          ref: s.portfoy ?? '',
          title: s.h.title?.t === 'metin' ? String(s.h.title.v).trim().slice(0, 120) : '',
          result: s.sonuc,
          messages: [
            ...(s.neden ? [{ column: '', text: s.neden, warning: false }] : []),
            ...(s.sonuc === 'hata' ? s.hatalar.map((x) => ({ column: x.sutun, text: x.m, warning: false })) : []),
            ...(s.sonuc === 'yeni' ? s.uyarilar.map((x) => ({ column: x.sutun, text: x.m, warning: true })) : []),
          ],
        })),
        // Onayda sunucu dosyayı baştan denetler; sonuç kullanıcının gördüğünden farklıysa yazmaz (yetki vermez, yalnız değişikliği yakalar)
        stamp: createHash('sha256').update(JSON.stringify([ctx.org.id, options.skipNeighborhood, rows.map((s) => [s.no, s.sonuc, s.kayit ?? null])])).digest('hex'),
      },
    };
  } catch (error) {
    if (error instanceof Dur) throw new ActionError(`Dosya alınamadı: ${error.message}.`, 'file_rejected');
    throw error;
  }
}

/**
 * Aynı başlıklı ilanlara ilk seferde ayrı site adresi verir. Boş bırakılsa veritabanı da benzersiz yapar ama her ilan için sırayla
 * "-2, -3 …" dener: aynı başlıklı birkaç yüz ilanda tek komut süre sınırını aşar.
 */
function assignSlugs(records: ImportPlan['records'], used: string[]): void {
  const taken = new Set(used);
  for (const r of records) {
    const base = slugify(r.record.title) || 'ilan';
    r.slug = taken.has(base) ? `${base.slice(0, 110).replace(/-+$/, '')}-${r.record.id.slice(0, 8)}` : base;
    taken.add(r.slug);
  }
}

/** Açık adres ayrı ve gizli tablodadır */
function listingColumns(record: Kayit): Omit<Kayit, 'address'> {
  const { address, ...columns } = record;
  void address;
  return columns;
}

const satirNo = (rows: number[]) => `${rows.slice(0, 50).join(', ')}${rows.length > 50 ? ' …' : ''}`;

/**
 * Yazılmayan satırlar iki türlüdür: ilan bu ofiste var (aynı anda gelen başka onay ekledi) ya da kimliği bu ofisin göremediği bir
 * kayıtta kullanılıyor. İkincisinde ilan panelde YOKTUR; satır numarasıyla söylenir. Kimlik portföy numarasından türediği için
 * numarayı değiştirmek yeter.
 */
async function explainMissing(ctx: OrgContext, missing: ImportPlan['records']): Promise<{ concurrent: number; lost: string | null }> {
  if (!missing.length) return { concurrent: 0, lost: null };
  const own = await fetchAll((a, b) => ctx.supabase.from('properties').select('id').eq('organization_id', ctx.org.id).order('id').range(a, b));
  // İlanlar yazıldı: neden okunamadıysa istek başarısız sayılmaz, yalnız eksik sayısı söylenir
  if (own.error) return { concurrent: 0, lost: `${missing.length} ilan eklenmedi. Nedenini görmek için dosyayı yeniden yükleyin.` };
  const ids = new Set(own.data.map((x) => x.id));
  const lost = missing.filter(({ record }) => !ids.has(record.id)).map((r) => r.row);
  return {
    concurrent: missing.length - lost.length,
    lost: lost.length ? `Şu satırlar eklenemedi: ${satirNo(lost)}. Bu satırların portföy numarasını değiştirip (ör. sonuna bir harf ekleyip) dosyayı yeniden yükleyin.` : null,
  };
}

/**
 * Planı taslak ilan olarak yazar. `added` gerçekten yazılan sayıdır: aynı anda gelen ikinci onay aynı ilanı yeniden yazmaz.
 * Onaylanandan az ilan yazıldıysa nedeni `warning` ile döner; hiçbiri yazılamadıysa hata fırlatır.
 */
export async function writeListingImport(ctx: OrgContext, records: ImportPlan['records']): Promise<{ added: number; warning?: string }> {
  const { data: settings } = await readOrThrow('Ofis ayarları', ctx.supabase.from('organization_settings').select('default_location_precision').eq('organization_id', ctx.org.id).maybeSingle());
  const precision = settings?.default_location_precision ?? 'approximate';
  const { data, error } = await ctx.supabase
    .from('properties')
    .upsert(
      records.map(({ record, slug }) => ({
        ...listingColumns(record),
        organization_id: ctx.org.id,
        location_precision: precision,
        slug,
        // İlan numarasını veritabanı üretir; durum sabittir: bu ekran hiçbir zaman yayınlamaz
        reference_no: '',
        status: 'draft' as const,
        created_by: ctx.user.id,
      })),
      { onConflict: 'id', ignoreDuplicates: true },
    )
    .select('id');
  assertNoDbError(error);
  const written = new Set((data ?? []).map((x) => x.id));
  const { concurrent, lost } = await explainMissing(ctx, records.filter(({ record }) => !written.has(record.id)));
  if (lost && !written.size && !concurrent) throw new ActionError(lost, 'listing_not_added');
  const warnings = [concurrent ? `${concurrent} ilan aynı anda gelen başka bir onayla zaten eklenmişti.` : null, lost];
  const result = () => ({ added: written.size, warning: warnings.filter(Boolean).join(' ') || undefined });
  const addresses = records.filter(({ record }) => record.address && written.has(record.id));
  if (!addresses.length) return result();
  const write = () =>
    ctx.supabase.from('property_locations').upsert(
      addresses.map(({ record }) => ({ property_id: record.id, organization_id: ctx.org.id, address: record.address, precision })),
      { onConflict: 'property_id' },
    );
  let res = await write();
  if (res.error) res = await write();
  if (!res.error) return result();
  console.error('[ilan-aktar] açık adresler yazılamadı', { code: res.error.code });
  warnings.push(`Taslaklar eklendi ama açık adresler yazılamadı. Şu satırların adresini ilanın Konum adımında elle girin: ${satirNo(addresses.map((a) => a.row))}.`);
  return result();
}

/** Seçmeli sütunlarda kabul edilen değerler (yükleme ekranındaki liste) */
export async function listingImportValues(): Promise<ImportColumnValues[]> {
  const { propertyTypes } = await getTaxonomy();
  return (kabulEdilenler(propertyTypes) as { sutun: string; degerler: string[] }[]).map((x) => ({ column: x.sutun, values: x.degerler }));
}

/** Boş şablon. Örnek satır yüklenirse atlanır; kipte açık adres sütunu ve örnek satır yoktur. */
export function listingImportTemplate(siteOnly: boolean): string {
  const columns = Object.entries(SAYFALAR.ilan.sutunlar as Record<string, { ad: string }>)
    .filter(([key]) => !siteOnly || key !== 'address')
    .map(([key, s]) => ({ key, label: s.ad }));
  const example = {
    portfoy: 'P-1001', tur: 'Satılık', tip: 'Daire', title: 'Etimesgut Elvankent satılık 3+1 daire', price: 4500000, currency: 'TRY', il: 'Ankara', ilce: 'Etimesgut', mahalle: 'Elvankent',
    address: 'Kurgu Sk. No:12', gross_m2: 145, net_m2: 120, room_count: 3, living_room_count: 1, building_age: 5, floor: 3, total_floors: 8,
    description: 'Örnek satırdır, yüklenirse atlanır. Kendi ilanlarınızı alt satırlara yazın.', durum: 'Yayında',
  };
  return toCsv(columns, siteOnly ? [] : [example]);
}
