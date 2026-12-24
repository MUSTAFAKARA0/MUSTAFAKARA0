import type { Ceviri } from '@/i18n/cekirdek';
import type { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';

const en = {
  'ozellik.crm.leads': 'Lead management',
  'ozellik.crm.customers': 'Client records and notes',
  'ozellik.crm.appointments': 'Appointment management',
  'ozellik.crm.stages_standard': 'Standard sales stages',
  'ozellik.crm.requests': 'Structured client search criteria',
  'ozellik.crm.stats_basic': 'Basic CRM statistics',
  'ozellik.crm.collections': 'Presentations (listings shared with a client)',
  'ozellik.crm.kanban': 'Kanban CRM',
  'ozellik.crm.stages_custom': 'Custom sales stages',
  'ozellik.crm.timeline': 'Client timeline',
  'ozellik.crm.tasks': 'Tasks and reminders',
  'ozellik.crm.calendar_advanced': 'Advanced calendar',
  'ozellik.notify.morning_digest': 'Morning summary email',
  'ozellik.analytics.engagement': 'Visitor engagement analytics',
  'ozellik.analytics.conversion': 'Sales conversion analysis',
  'ozellik.analytics.agent_performance': 'Agent performance analysis',
  'ozellik.analytics.demand': 'Demand Radar: demand analysis by area',
  'ozellik.reports.team': 'Team and office reports',
  'ozellik.export.advanced': 'Advanced operational export',
  'ozellik.pdf.brochure': 'PDF brochure',
  'ozellik.domain.custom': 'Custom domain',
  'ozellik.match.core': 'KARAYS Match',
  'ozellik.org.demo': 'Demo / synthetic test office',
  paketteYok: '{ad} is not included in your plan.',
  kisitli: 'Your subscription is restricted: you cannot add new records. You can still view, export and delete your records, and edit them unless editing has been locked as well.',
  ofisEtkinDegil: 'This office account is not active.',
  simdiOlmaz: 'This action is not available right now.',
} satisfies Ceviri<typeof OZELLIKLER>;
export default en;
