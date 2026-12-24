import { BarChart3, Building2, CalendarCheck, Globe, Handshake, Inbox, LayoutTemplate, MapPinned, Presentation, UsersRound, Workflow, type LucideIcon } from 'lucide-react';
import type { ModuleKey } from '@/components/karay/content';

/** Modül kartlarının simgeleri (page.tsx) */
export const MODUL_SIMGELERI: Record<ModuleKey, LucideIcon> = {
  match: Handshake,
  sunum: Presentation,
  crm: Workflow,
  gorev: CalendarCheck,
  analitik: BarChart3,
  radar: MapPinned,
  ekip: UsersRound,
  talep: Inbox,
  ilan: Building2,
  site: LayoutTemplate,
  alan: Globe,
};
