'use client';

import { LogOut } from 'lucide-react';
import { signOutPlatform } from '@/app/actions/auth';
import { confirmSessionLeave } from '@/components/common/dirty-guard';

/** Konsol çıkışı: kaydedilmemiş değişiklik varsa önce sorar */
export function SignOutButton() {
  return (
    <form
      action={async () => {
        if (await confirmSessionLeave()) await signOutPlatform();
      }}
    >
      <button type="submit" aria-label="Çıkış" className="k-ib">
        <LogOut className="size-4" aria-hidden /> <span className="k-lbl">Çıkış</span>
      </button>
    </form>
  );
}
