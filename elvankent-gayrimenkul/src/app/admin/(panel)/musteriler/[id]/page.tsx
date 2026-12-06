import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { notFound } from 'next/navigation';
import { Archive, ArchiveRestore, Download, EyeOff, Mail, Phone, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { ActionButton, AutoSaveSelect } from '@/components/panel/action-controls';
import { CustomerEditForm } from '@/components/admin/crm/customer-form';
import { CustomerContacts, CustomerProfileForm, CustomerTags, DuplicateMerge, PurgeCustomerDialog } from '@/components/admin/crm/customer-profile';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { setCustomerDeleted } from '@/app/actions/admin-crm';
import { anonymizeCustomer, assignCustomer, setCustomerArchived } from '@/app/actions/admin-customers';
import { telHref, whatsappHref } from '@/lib/contact-links';
import { formatDate, formatDateTime, formatRelativeDate } from '@/lib/format';
import { one } from '@/lib/utils';
import { getAssignableMembers, getCustomerProfile, listTags } from '@/modules/crm/customers';
import { getMembers } from '@/modules/crm/admin-queries';
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUS_TONES,
  CUSTOMER_TYPE_LABELS,
  LEAD_INTENT_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_LABELS,
  LEAD_STATUS_TONES,
  LIFECYCLE_LABELS,
  LIFECYCLE_TONES,
} from '@/modules/crm/constants';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Müşteri' };

export default async function CustomerDetailPage({ params }: PageProps<'/admin/musteriler/[id]'>) {
  const ctx = await requirePagePermission('leads.read');
  const { id } = await params;
  const detail = await getCustomerProfile(ctx, id);
  if (!detail) notFound();
  const { customer, mode, leads, appointments, collections, contacts, tags, duplicates, lastActivityAt } = detail;
  const [allTags, assignable, members] = await Promise.all([
    mode.available ? listTags(ctx) : Promise.resolve([]),
    mode.available ? getAssignableMembers(ctx) : Promise.resolve([]),
    mode.available && customer.assignedTo ? getMembers(ctx) : Promise.resolve([]),
  ]);
  const anonymized = Boolean(customer.anonymizedAt);
  // Paket + abonelik: düzenleme yazılır kümeye bağlı (kısıtlıda kapalı); kişisel veri işlemleri her aşamada açık
  const writable = ctx.canUseFeature('crm.customers');
  const canEdit = ctx.can('leads.update') && writable && !anonymized;
  const canManagePrivacy = ctx.can('leads.delete');
  const tel = anonymized ? null : telHref(customer.phone);
  const wa = anonymized ? null : whatsappHref(customer.phone, `Merhaba ${customer.fullName.split(' ')[0]},`);
  const assigneeName = customer.assignedTo ? (members.find((m) => m.id === customer.assignedTo)?.name ?? 'Ekip üyesi') : null;
  const openLeads = leads.filter((l) => l.status !== 'closed' && l.status !== 'cancelled').length;

  return (
    <>
      <AdminPageHeader
        back={{ href: '/admin/musteriler', label: 'Müşteriler' }}
        title={customer.fullName}
        status={
          <span className="flex flex-wrap gap-1.5">
            {customer.stage && <Badge variant={LIFECYCLE_TONES[customer.stage]}>{LIFECYCLE_LABELS[customer.stage]}</Badge>}
            {customer.customerType && <Badge variant="neutral">{CUSTOMER_TYPE_LABELS[customer.customerType]}</Badge>}
            {customer.archivedAt && <Badge variant="neutral">Arşivde</Badge>}
            {anonymized && <Badge variant="warning">Anonimleştirildi</Badge>}
          </span>
        }
        description={`Kayıt: ${formatDate(customer.createdAt)}${customer.source ? ` · ${LEAD_SOURCE_LABELS[customer.source]}` : ''}`}
        actions={
          <>
            {tel && (
              <Button asChild variant="outline" size="sm">
                <a href={tel}>
                  <Phone /> Ara
                </a>
              </Button>
            )}
            {wa && (
              <Button asChild variant="whatsapp" size="sm">
                <a href={wa} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="size-4" /> WhatsApp
                </a>
              </Button>
            )}
            {!anonymized && customer.email && (
              <Button asChild variant="outline" size="sm">
                <a href={`mailto:${customer.email}`}>
                  <Mail /> E-posta
                </a>
              </Button>
            )}
          </>
        }
      />

      {anonymized && (
        <p role="status" className="mb-6 flex items-start gap-2.5 rounded-xl bg-warning-soft p-4 text-[13.5px] text-warning">
          <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          Bu müşterinin kişisel verileri {formatDate(customer.anonymizedAt!)} tarihinde anonimleştirildi. Talep ve randevuların tarih, durum ve kaynak bilgisi istatistik için korunur.
        </p>
      )}

      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Açık talep', value: `${openLeads} / ${leads.length}` },
          { label: 'Randevu', value: String(detail.appointmentCount) },
          { label: 'Son temas', value: lastActivityAt ? formatRelativeDate(lastActivityAt) : '—' },
          { label: 'Sorumlu', value: mode.available ? (assigneeName ?? 'Ortak havuz') : '—' },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs">
            <dt className="text-[12px] font-semibold text-muted-foreground">{s.label}</dt>
            <dd className="numeric mt-0.5 truncate text-[16px] font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          {duplicates.length > 0 && canManagePrivacy && (
            <Panel title="Olası kopya kayıtlar" description="Aynı telefon ya da e-posta ile kayıtlı müşteriler. Birleştirince bütün geçmiş bu kayıtta toplanır.">
              <ul className="divide-y divide-border">
                {duplicates.map((d) => (
                  <li key={d.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <Link href={`/admin/musteriler/${d.id}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold hover:underline">
                      {d.fullName}
                      <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">{formatDate(d.createdAt)}</span>
                    </Link>
                    {writable && <DuplicateMerge keepId={customer.id} keepName={customer.fullName} candidate={d} />}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title={`Talepler (${leads.length})`} bodyClassName="p-0 sm:p-0">
            {leads.length === 0 ? (
              <p className="px-6 py-5 text-sm text-muted-foreground">Talep yok.</p>
            ) : (
              <ul className="divide-y divide-border">
                {leads.map((l) => (
                  <li key={l.id}>
                    <Link href={`/admin/talepler/${l.id}`} className="flex min-h-14 items-center gap-4 px-5 py-3.5 hover:bg-surface-muted/50 sm:px-6">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold">{one(l.property)?.title ?? (l.intent ? LEAD_INTENT_LABELS[l.intent] : 'Genel talep')}</span>
                        <span className="block text-[12.5px] text-muted-foreground">
                          {LEAD_SOURCE_LABELS[l.source]} · {formatRelativeDate(l.created_at)}
                        </span>
                      </span>
                      <Badge variant={LEAD_STATUS_TONES[l.status]}>{LEAD_STATUS_LABELS[l.status]}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {appointments.length > 0 && (
            <Panel title="Randevular" bodyClassName="p-0 sm:p-0">
              <ul className="divide-y divide-border">
                {appointments.map((a) => (
                  <li key={a.id} className="flex min-h-14 items-center gap-4 px-5 py-3.5 sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="numeric block text-[14px] font-semibold">{formatDateTime(a.scheduled_at)}</span>
                      <span className="block truncate text-[12.5px] text-muted-foreground">{one(a.property)?.title ?? 'Genel görüşme'}</span>
                    </span>
                    <Badge variant={APPOINTMENT_STATUS_TONES[a.status]}>{APPOINTMENT_STATUS_LABELS[a.status]}</Badge>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {collections.length > 0 && (
            <Panel title="Paylaşılan seçkiler" bodyClassName="p-0 sm:p-0">
              <ul className="divide-y divide-border">
                {collections.map((c) => (
                  <li key={c.id}>
                    <Link href={`/admin/koleksiyonlar/${c.id}`} className="flex min-h-14 items-center gap-4 px-5 py-3.5 hover:bg-surface-muted/50 sm:px-6">
                      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.title}</span>
                      <span className="text-[12.5px] text-muted-foreground">{c.view_count} görüntülenme</span>
                      {c.revoked_at && <Badge variant="neutral">İptal</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <div className="space-y-6">
          {!anonymized && (
            <Panel title="Bilgiler">
              <CustomerEditForm
                id={customer.id}
                initial={{ full_name: customer.fullName, phone: customer.phone, email: customer.email, notes: customer.notes }}
                disabled={!canEdit}
              />
              {customer.kvkkConsentAt && (
                <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-success">
                  <ShieldCheck className="size-4" aria-hidden /> KVKK aydınlatma onayı: {formatDate(customer.kvkkConsentAt)}
                </p>
              )}
            </Panel>
          )}
          {mode.available && !anonymized && (
            <>
              <Panel title="Profil">
                <CustomerProfileForm
                  id={customer.id}
                  initial={{ stage: customer.stage, customerType: customer.customerType, preferredContact: customer.preferredContact, area: customer.area }}
                  disabled={!canEdit}
                />
              </Panel>
              {mode.canAssign && ctx.can('leads.update') && assignable.length > 0 && (
                <Panel title="Sorumlu danışman" description="Atama kısıtlı abonelikte de değiştirilebilir (kayıt devri).">
                  <AutoSaveSelect
                    label="Sorumlu"
                    value={customer.assignedTo}
                    allowEmpty
                    emptyLabel="Ortak havuz (atanmamış)"
                    options={assignable.map((m) => ({ value: m.id, label: m.name }))}
                    onSave={async (value) => {
                      'use server';
                      return assignCustomer(customer.id, value);
                    }}
                  />
                </Panel>
              )}
              <Panel title="Etiketler">
                <CustomerTags customerId={customer.id} tags={tags} allTags={allTags} canEdit={canEdit} />
              </Panel>
              <Panel title="Ek iletişim bilgileri">
                <CustomerContacts customerId={customer.id} contacts={contacts} canEdit={canEdit} />
              </Panel>
            </>
          )}
          {mode.available && !mode.seesAll && (
            <p className="flex items-start gap-2 text-[12.5px] text-muted-foreground">
              <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden /> Bu kaydı size atandığı için görüyorsunuz. Atama değişirse erişiminiz kalkar.
            </p>
          )}
          {(canManagePrivacy || ctx.can('data.export') || (mode.available && ctx.can('leads.update'))) && (
            <Panel title="Kayıt ve kişisel veri" variant="danger">
              <div className="flex flex-col gap-2">
                {ctx.can('data.export') && (
                  <Button asChild variant="outline" size="sm" className="justify-start">
                    <a href={`/api/admin/musteriler/${customer.id}/kisisel-veri`} download>
                      <Download /> Kişisel verileri indir (JSON)
                    </a>
                  </Button>
                )}
                {mode.available && ctx.can('leads.update') && !anonymized && (
                  <ActionButton
                    className="justify-start"
                    action={async () => {
                      'use server';
                      return setCustomerArchived(customer.id, !customer.archivedAt);
                    }}
                  >
                    {customer.archivedAt ? (
                      <>
                        <ArchiveRestore /> Arşivden çıkar
                      </>
                    ) : (
                      <>
                        <Archive /> Arşivle (listeden gizle)
                      </>
                    )}
                  </ActionButton>
                )}
                {mode.available && canManagePrivacy && !anonymized && (
                  <ActionButton
                    variant="danger-ghost"
                    className="justify-start"
                    confirm={{
                      title: 'Kişisel veriler anonimleştirilsin mi?',
                      description:
                        'Ad, telefon, e-posta, notlar, ek iletişim bilgileri, talep mesajları, görüşme notları ve randevu notları kalıcı olarak silinir; seçki bağlantıları iptal edilir. Talep ve randevuların tarih ve durum bilgisi istatistik için kalır. Geri alınamaz.',
                      confirmLabel: 'Anonimleştir',
                      destructive: true,
                    }}
                    action={async () => {
                      'use server';
                      return anonymizeCustomer(customer.id);
                    }}
                  >
                    <EyeOff /> Anonimleştir (KVKK)
                  </ActionButton>
                )}
                {canManagePrivacy && (
                  <ActionButton
                    variant="danger-ghost"
                    className="justify-start"
                    redirectTo="/admin/musteriler"
                    confirm={{ title: 'Müşteri çöp kutusuna taşınsın mı?', description: 'Müşteri kaydı listeden kaldırılır. Talepler geçmişte kalır.', confirmLabel: 'Sil' }}
                    action={async () => {
                      'use server';
                      return setCustomerDeleted(customer.id, true);
                    }}
                  >
                    <Trash2 /> Çöp kutusuna taşı
                  </ActionButton>
                )}
                {mode.available && ctx.role === 'owner' && <PurgeCustomerDialog id={customer.id} name={customer.fullName} />}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
