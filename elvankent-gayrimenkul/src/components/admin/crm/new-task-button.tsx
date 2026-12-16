'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TaskEditor, type TaskLinkPreset } from '@/components/admin/crm/task-editor';
import type { TaskListPermissions } from '@/components/admin/crm/task-list';
import { canCreateTask } from '@/modules/crm/task-actions';

/** "Yeni görev" düğmesi + düzenleyici (müşteri / talep / ilan sayfasında bağlantı hazır gelir) */
export function NewTaskButton({
  perms,
  preset,
  label = 'Yeni görev',
  variant = 'primary',
  size = 'md',
}: {
  perms: TaskListPermissions;
  preset?: TaskLinkPreset;
  label?: string;
  variant?: 'primary' | 'outline' | 'soft';
  size?: 'md' | 'sm';
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  // Veritabanı kuralı (leads.create + yazılabilir paket) VE sayfa düzeyi üst sınır
  if (!perms.write || !canCreateTask(perms.actor)) return null;
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <Plus aria-hidden /> {label}
      </Button>
      {open && (
        <TaskEditor
          key={key}
          open
          onClose={() => setOpen(false)}
          taskId={null}
          version={null}
          preset={preset}
          members={perms.members}
          actor={perms.actor}
          currentUserId={perms.currentUserId}
        />
      )}
    </>
  );
}
