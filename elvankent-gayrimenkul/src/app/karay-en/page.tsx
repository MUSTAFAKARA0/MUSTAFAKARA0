import KarayPage from '@/app/karay/page';
import { setLocale } from '@/i18n/sunucu';

export default async function KarayEnPage() {
  setLocale('en');
  return KarayPage();
}
