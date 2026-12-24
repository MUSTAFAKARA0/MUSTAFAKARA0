import type { Ceviri } from '@/i18n/cekirdek';
import type { ROLLER } from '@/i18n/tr/panel/roller';

const en = {
  'rol.owner': 'Owner',
  'rol.admin': 'Admin',
  'rol.agent': 'Agent',
  'rol.editor': 'Editor',
  'rol.viewer': 'Viewer',
  'rolAciklama.owner': 'All permissions, plus subscription and ownership.',
  'rolAciklama.admin': 'Manages users, settings and all content (not the subscription).',
  'rolAciklama.agent': 'Adds and publishes listings; manages clients, leads and appointments.',
  'rolAciklama.editor': 'Prepares listings and content; submits them for approval.',
  'rolAciklama.viewer': 'Can view only; cannot make changes.',
} satisfies Ceviri<typeof ROLLER>;
export default en;
