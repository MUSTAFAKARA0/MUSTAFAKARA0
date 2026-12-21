'use client';

import { useEffect } from 'react';
import '@/lib/zod-tr';
import { validationMessageTr, type ValiditySnapshot } from '@/lib/form-validation-tr';

/**
 * KT-09 · Tarayıcının İngilizce doğrulama kabarcığını kapatır; aynı hata Türkçe olarak alanın hemen altında gösterilir
 * (role="alert", aria-describedby, aria-invalid) ve ilk hatalı alana odaklanılır. Kök düzende bir kez bağlanır; `noValidate`
 * olan ve kendi mesajını gösteren formlar etkilenmez (onlarda `invalid` olayı hiç oluşmaz).
 */
const MARK = 'data-kt09-error';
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
 * Mesajın yerleşeceği yer: onay kutusu/seçenek düğmesinde etiketin ardı; alanın yanında mutlak konumlu simge/düğme varsa
 * (açılır liste oku, şifre göster/gizle) kaplayıcının ardı: simge alanla birlikte kalır, mesajla aşağı kaymaz.
 */
function anchorOf(el: Control): Element {
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return el.closest('label') ?? el;
  const parent = el.parentElement;
  if (parent && parent.children.length > 1 && parent.classList.contains('relative')) return parent;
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
  if (!node) return;
  const id = node.id;
  node.remove();
  el.removeAttribute(MARK);
  el.removeAttribute('aria-invalid');
  const rest = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((x) => x && x !== id);
  if (rest.length) el.setAttribute('aria-describedby', rest.join(' '));
  else el.removeAttribute('aria-describedby');
}

export function FormValidationTr() {
  useEffect(() => {
    let focusPending = false;
    const onInvalid = (e: Event) => {
      if (!isControl(e.target)) return;
      const el = e.target;
      // Yerel kabarcık kapatılır; yerine Türkçe, alan altında mesaj
      e.preventDefault();
      const msg = validationMessageTr(snapshot(el));
      if (msg) setError(el, msg);
      // Tarayıcı kabarcığı kapatılınca ilk hatalı alana odağı biz veririz
      if (!focusPending) {
        focusPending = true;
        el.focus({ preventScroll: false });
        window.setTimeout(() => {
          focusPending = false;
        }, 0);
      }
    };
    const onEdit = (e: Event) => {
      if (!isControl(e.target) || !e.target.hasAttribute(MARK)) return;
      if (e.target.validity.valid) clearError(e.target);
      else {
        const msg = validationMessageTr(snapshot(e.target));
        if (msg) setError(e.target, msg);
      }
    };
    document.addEventListener('invalid', onInvalid, true);
    document.addEventListener('input', onEdit, true);
    document.addEventListener('change', onEdit, true);
    return () => {
      document.removeEventListener('invalid', onInvalid, true);
      document.removeEventListener('input', onEdit, true);
      document.removeEventListener('change', onEdit, true);
    };
  }, []);
  return null;
}
