import { defineFamily } from '@/site-factory/types';

// Tasarım ailesi paketi: yalnızca veri. Sözleşme: src/site-factory/catalog/index.ts (APEX + SIGNATURE, 17.12.2026)
export default defineFamily({
  id: 'apex-kurumsal',
  name: 'Modern Kurumsal',
  description: 'Beyaz zemin, mavi vurgular ve düzenli ilan ızgarası. Sade arama, rakam şeridi ve net iletişim bölümü.',
  audience: 'Kurumsal ve çok danışmanlı ofisler',
  theme: 'kurumsal',
  palette: 'apex-corporate',
  style: { hero: 'split', headerLayout: 'classic', card: 'elevated', cardLayout: 'standard', footerLayout: 'structured', motion: 'subtle' },
  home: ['hero', 'stats', 'latest', 'categories', 'regions', 'owner_cta', 'contact'],
});
