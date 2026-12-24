'use client';

import { useEffect } from 'react';
import { useT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { validationMessageTr, type ValiditySnapshot } from '@/lib/form-validation-tr';

/**
 * KT-09 · Tarayıcının İngilizce doğrulama kabarcığını kapatır; aynı hata Türkçe olarak alanın hemen altında gösterilir
 * (role="alert", aria-describedby, aria-invalid) ve ilk hatalı alana odaklanılır. Kök düzende bir kez bağlanır; `noValidate`
 * olan ve kendi mesajını gösteren formlar etkilenmez (onlarda `invalid` olayı hiç oluşmaz).
 */
const MARK = 'data-kt09-error';
const NODE = 'data-kt09-node';
const SUMMARY = 'data-kt09-summary';
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isControl(t: EventTarget | null): t is Control {
  return t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;
}

function snapshot(el: Control): ValiditySnapshot {
  const v = el.validity;
  const input = el instanceof HTMLInputElement ? el : null;
  const text = el instanceof HTMLSelectElement ? null : el;
  return {
    tag: el instanceof HTMLSelectElement ? 'select' : el instanceof HTMLTextAreaElement ? 'textarea' : 'input',
    type: input?.type ?? '',
    valueMissing: v.valueMissing,
    typeMismatch: v.typeMismatch,
    tooShort: v.tooShort,
    tooLong: v.tooLong,
    patternMismatch: v.patternMismatch,
    rangeUnderflow: v.rangeUnderflow,
    rangeOverflow: v.rangeOverflow,
    stepMismatch: v.stepMismatch,
    badInput: v.badInput,
    customError: v.customError,
    value: el.value,
    minLength: text?.minLength ?? -1,
    maxLength: text?.maxLength ?? -1,
    min: input?.min ?? '',
    max: input?.max ?? '',
    title: el.title ?? '',
    customMessage: v.customError ? el.validationMessage : '',
  };
}

/**
 * Mesajın yerleşeceği yer: seçenek düğmesi grubunda grubun (fieldset) sonu, onay kutusunda etiketin ardı; alanın yanında mutlak
 * konumlu simge/düğme varsa (açılır liste oku, şifre göster/gizle) kaplayıcının ardı: simge alanla birlikte kalır, mesajla kaymaz.
 */
function anchorOf(el: Control): Element {
  if (el instanceof HTMLInputElement && el.type === 'radio') return el.closest('fieldset') ?? el.closest('label') ?? el;
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return el.closest('label') ?? el;
  const parent = el.parentElement;
  if (parent && parent.children.length > 1 && parent.classList.contains('relative')) return parent;
  return el;
}

/** Aynı formda aynı adı taşıyan seçenek düğmeleri tek grup sayılır: hata ilk üyeye yazılır ve temizlenir */
function ownerOf(el: Control): Control {
  if (el instanceof HTMLInputElement && el.type === 'radio' && el.name && el.form) {
    const group = Array.from(el.form.elements).filter((x): x is HTMLInputElement => x instanceof HTMLInputElement && x.type === 'radio' && x.name === el.name);
    return group[0] ?? el;
  }
  return el;
}

function errorNode(el: Control): HTMLElement | null {
  const id = el.getAttribute(MARK);
  return id ? document.getElementById(id) : null;
}

function setError(el: Control, message: string) {
  let node = errorNode(el);
  if (!node) {
    const id = `kt09-${Math.random().toString(36).slice(2, 10)}`;
    node = document.createElement('p');
    node.id = id;
    node.setAttribute('role', 'alert');
    node.setAttribute(NODE, '');
    node.className = 'mt-1.5 text-[13px] font-medium text-danger';
    anchorOf(el).insertAdjacentElement('afterend', node);
    el.setAttribute(MARK, id);
    const described = el.getAttribute('aria-describedby');
    el.setAttribute('aria-describedby', described ? `${described} ${id}` : id);
  }
  node.textContent = message;
  el.setAttribute('aria-invalid', 'true');
}

function clearError(el: Control) {
  const node = errorNode(el);
  el.removeAttribute(MARK);
  el.removeAttribute('aria-invalid');
  if (!node) return;
  const id = node.id;
  node.remove();
  const rest = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== id);
  if (rest.length) el.setAttribute('aria-describedby', rest.join(' '));
  else el.removeAttribute('aria-describedby');
}

function labelOf(el: Control, t: T<typeof DOGRULAMA.tr>): string {
  const l = el.labels?.[0]?.textContent?.trim();
  return l || el.getAttribute('aria-label') || el.name || t('adsizAlan');
}

/** Bayat işaretleri süpürür: geçerli ya da devre dışı alanların mesajı, sahipsiz mesaj düğümleri ve işaretsiz özetler silinir */
function sweep() {
  for (const el of Array.from(document.querySelectorAll<Control>(`[${MARK}]`))) {
    if (el.disabled || el.validity.valid) clearError(el);
  }
  for (const n of Array.from(document.querySelectorAll<HTMLElement>(`[${NODE}]`))) {
    if (!document.querySelector(`[${MARK}="${n.id}"]`)) n.remove();
  }
  for (const s of Array.from(document.querySelectorAll<HTMLElement>(`[${SUMMARY}]`))) {
    const form = s.closest('form');
    if (!form || !form.querySelector(`[${MARK}]`)) s.remove();
  }
}

function clearSummary(form: HTMLFormElement | null) {
  form?.querySelectorAll(`[${SUMMARY}]`).forEach((n) => n.remove());
}

export function FormValidationTr() {
  const t = useT(DOGRULAMA);
  useEffect(() => {
    let batch = false;
    const onInvalid = (e: Event) => {
      if (!isControl(e.target)) return;
      const el = e.target;
      // Yerel kabarcık kapatılır; yerine Türkçe, alan altında mesaj (radyo grubu tek mesaj)
      e.preventDefault();
      const owner = ownerOf(el);
      const msg = validationMessageTr(snapshot(owner), t);
      if (msg) setError(owner, msg);
      // Tarayıcı kabarcığı kapatılınca ilk hatalı alana odağı biz veririz
      if (!batch) {
        batch = true;
        clearSummary(el.form);
        owner.focus();
        // Görünmeyen alan odak alamaz: gönderim sessizce durmasın, formun başına görünür özet
        if (document.activeElement !== owner && el.form) {
          const p = document.createElement('p');
          p.setAttribute('role', 'alert');
          p.setAttribute(SUMMARY, '');
          p.className = 'mb-3 rounded-xl bg-danger-soft px-4 py-3 text-[13px] font-medium text-danger';
          p.textContent = t('gorunmeyenAlan', { alan: labelOf(owner, t) });
          el.form.prepend(p);
        }
        window.setTimeout(() => {
          batch = false;
          sweep();
        }, 0);
      }
    };
    const onEdit = (e: Event) => {
      if (!isControl(e.target)) return;
      const owner = ownerOf(e.target);
      if (owner.hasAttribute(MARK)) {
        if (owner.validity.valid) clearError(owner);
        else {
          const msg = validationMessageTr(snapshot(owner), t);
          if (msg) setError(owner, msg);
        }
      }
      clearSummary(e.target.form);
      sweep();
    };
    // Sıfırlama ve geçerli gönderim: formdaki eski mesajlar kalmasın
    const onFormReset = (e: Event) => {
      if (!(e.target instanceof HTMLFormElement)) return;
      e.target.querySelectorAll<Control>(`[${MARK}]`).forEach(clearError);
      clearSummary(e.target);
      sweep();
    };
    // Alan DOM'dan kalkarsa, devre dışı kalırsa ya da kısıtı değişirse bayat mesaj silinir (yalnız işaret varken çalışır)
    const observer = new MutationObserver(() => {
      if (document.querySelector(`[${MARK}],[${NODE}]`)) sweep();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'required', 'min', 'max', 'minlength', 'maxlength', 'pattern', 'type'],
    });
    document.addEventListener('invalid', onInvalid, true);
    document.addEventListener('input', onEdit, true);
    document.addEventListener('change', onEdit, true);
    document.addEventListener('reset', onFormReset, true);
    document.addEventListener('submit', onFormReset, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('invalid', onInvalid, true);
      document.removeEventListener('input', onEdit, true);
      document.removeEventListener('change', onEdit, true);
      document.removeEventListener('reset', onFormReset, true);
      document.removeEventListener('submit', onFormReset, true);
    };
  }, [t]);
  return null;
}
