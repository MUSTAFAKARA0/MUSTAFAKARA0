'use client';

import { LogOut } from 'lucide-react';
import { signOutPlatform } from '@/app/actions/auth';
import { confirmSessionLeave } from '@/components/common/dirty-guard';
import { reachServer, TRY_AGAIN } from '@/components/common/reach-server';
import { toast } from '@/components/ui/toast';

/** Konsol çıkışı: kaydedilmemiş değişiklik varsa önce sorar */
export function SignOutButton() {
  return (
    <form
      action={async () => {
        if (!(await confirmSessionLeave())) return;
        const res = await reachServer(async () => {
          await signOutPlatform();
          return { ok: true, data: null };
        }, TRY_AGAIN);
        if (!res.ok) toast.error(res.error);
      }}
    >
      <button type="submit" aria-label="Çıkış" className="k-ib">
        <LogOut className="size-4" aria-hidden /> <span className="k-lbl">Çıkış</span>
      </button>
    </form>
  );
}
