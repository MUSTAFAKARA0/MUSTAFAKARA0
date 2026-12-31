'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { EMBED_ERRORS, embedRef, listingEmbed, type EmbedKind } from '@/modules/properties/embeds';
import { useEditor } from './editor-context';
import { StepSection } from './fields';

const FIELDS = {
  video: { name: 'video_ref', label: 'Video bağlantısı', hint: 'YouTube ya da Vimeo', placeholder: 'https://www.youtube.com/watch?v=…', remove: 'Videoyu kaldır' },
  tour: { name: 'tour_ref', label: 'Sanal tur bağlantısı', hint: 'Matterport', placeholder: 'https://my.matterport.com/show/?m=…', remove: 'Sanal turu kaldır' },
} as const;

/** Fotoğraflar adımının altı. Sütunlar bekleyen geçişle gelir (20270624000001); yoksa bölüm hiç çıkmaz */
export function ListingLinks({ hidden }: { hidden: boolean }) {
  const { values, readOnly } = useEditor();
  if (values.video_ref === undefined || values.tour_ref === undefined) return null;
  if (readOnly && !values.video_ref && !values.tour_ref) return null;
  return (
    <div hidden={hidden} className="mt-8 border-t border-border pt-7">
      <StepSection title="Video ve sanal tur" description="Bağlantıyı yapıştırın; ilan sayfasında fotoğrafların altında ayrı bir bölüm olur. Ziyaretçi tıklamadan dış siteye bağlanılmaz.">
        <div className="space-y-5">
          <LinkField kind="video" />
          <LinkField kind="tour" />
        </div>
      </StepSection>
    </div>
  );
}

/** Kabul edilmeyen bağlantı Fotoğraflar adımında kalır; öteki adımlarda da görünür olsun: bu hâliyle kayıt ve yayın durur */
export function ListingLinksWarning() {
  const { values, readOnly } = useEditor();
  const bad = readOnly ? [] : (['video', 'tour'] as const).filter((kind) => values[FIELDS[kind].name] && !listingEmbed(kind, values[FIELDS[kind].name]));
  if (!bad.length) return null;
  return (
    <p role="alert" className="mb-6 rounded-xl bg-warning-soft px-4 py-3 text-[13.5px] font-medium text-warning">
      Fotoğraflar adımındaki {bad.map((kind) => FIELDS[kind].label.toLocaleLowerCase('tr')).join(' ve ')} kabul edilmedi. O adıma dönüp düzeltin ya da silin; o zamana kadar ilandaki değişiklikler kaydedilmez.
    </p>
  );
}

function LinkField({ kind }: { kind: EmbedKind }) {
  const { values, set, errors, readOnly } = useEditor();
  const { name, label, hint, placeholder, remove } = FIELDS[kind];
  const id = useId();
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const current = listingEmbed(kind, values[name]);
  const rejected = Boolean(values[name]) && !current;

  // Ekle / Kaldır düğmesi yerini öteki görünüme bırakınca odak kaybolmaz
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    box.current?.querySelector<HTMLElement>(current ? 'button' : 'input')?.focus();
  }, [current]);

  function add(focus: boolean) {
    const typed = text.trim();
    if (!typed) return;
    const ref = embedRef(kind, typed);
    // Kabul edilmeyen yazı da düzenleyicinin değeridir: kayıt şeması reddeder; kayıt göstergesi, yayın ve çıkış uyarısı bunu bilir
    set(name, ref ?? typed);
    if (!ref) return;
    moveFocus.current = focus;
    setText('');
  }

  if (current) {
    return (
      <div ref={box} className="rounded-xl border border-border px-4 py-3">
        <p className="text-[13px] font-semibold text-foreground/85">{label}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <a href={current.page} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline">
            <ExternalLink className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{current.page}</span>
          </a>
          {!readOnly && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                moveFocus.current = true;
                set(name, null);
              }}
            >
              <Trash2 /> {remove}
            </Button>
          )}
        </div>
        {errors[name] && <p role="alert" className="mt-1.5 text-[13px] font-medium text-danger">{errors[name]}</p>}
      </div>
    );
  }
  if (readOnly) return null;
  const shown = rejected ? EMBED_ERRORS[kind] : errors[name];
  return (
    <div
      ref={box}
      // Yapıştırıp başka yere geçen de eklemiş sayılır: yazılan bağlantı sessizce kaybolmaz
      onBlur={(e) => {
        if (!rejected && !e.currentTarget.contains(e.relatedTarget)) add(false);
      }}
    >
      <Field label={label} htmlFor={id} error={shown} hint={hint} optional>
        <div className="flex gap-2">
          <Input
            id={id}
            type="url"
            inputMode="url"
            autoComplete="off"
            maxLength={500}
            value={text}
            placeholder={placeholder}
            aria-invalid={Boolean(shown)}
            aria-describedby={shown ? `${id}-error` : `${id}-hint`}
            onChange={(e) => {
              setText(e.target.value);
              if (rejected) set(name, null);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              add(true);
            }}
            className="min-w-0"
          />
          <Button variant="outline" className="shrink-0" disabled={!text.trim()} onClick={() => add(true)} aria-label={`${label} ekle`}>
            <Plus /> Ekle
          </Button>
        </div>
      </Field>
    </div>
  );
}
