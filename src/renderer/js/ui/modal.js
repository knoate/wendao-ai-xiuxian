import { $, el, clear } from '../util/dom.js';

let initialized = false;
let closeCallback = null;
let dismissible = true;

const root = $('#modal-root');
const panel = $('#modal-panel');
const titleEl = $('#modal-title');
const bodyEl = $('#modal-body');
const footEl = $('#modal-foot');
const toastRoot = $('#toast-root');

export function initModal() {
  if (initialized) return;
  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeModal();
  });
  initialized = true;
}

export function openModal({
  title = '',
  body,
  footer,
  width = '760px',
  onClose = null,
  dismissible: canDismiss = true,
  bodyClass = ''
}) {
  titleEl.textContent = title;
  clear(bodyEl);
  bodyEl.className = `modal-body ${bodyClass}`.trim();
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.append(body);

  clear(footEl);
  if (footer) {
    if (Array.isArray(footer)) footEl.append(...footer);
    else footEl.append(footer);
  }

  panel.style.maxWidth = width;
  closeCallback = onClose;
  dismissible = canDismiss;
  root.classList.remove('hidden');
}

export function closeModal() {
  if (!dismissible) return;
  forceClose();
}

export function forceClose() {
  root.classList.add('hidden');
  dismissible = true;
  const callback = closeCallback;
  closeCallback = null;
  if (callback) callback();
}

export function isModalOpen() {
  return !root.classList.contains('hidden');
}

export function toast(message, type = 'info', duration = 2800) {
  const node = el('div', { class: `toast toast-${type}` }, message);
  toastRoot.append(node);
  requestAnimationFrame(() => node.classList.add('show'));
  window.setTimeout(() => {
    node.classList.remove('show');
    window.setTimeout(() => node.remove(), 260);
  }, duration);
}

export function confirmDialog({
  title = '请确认',
  message = '',
  okText = '确定',
  cancelText = '取消',
  danger = false
}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      forceClose();
      resolve(value);
    };
    const footer = el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => done(false) }, cancelText),
      el('button', { class: danger ? 'danger' : 'primary', onclick: () => done(true) }, okText)
    );
    openModal({
      title,
      body: el('p', { class: 'modal-text' }, message),
      footer,
      width: '460px',
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }
    });
  });
}

export function promptDialog({ title = '请输入', label = '', value = '', okText = '确定' } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const input = el('input', { class: 'input', value, type: 'text' });
    const done = (result) => {
      if (settled) return;
      settled = true;
      forceClose();
      resolve(result);
    };
    const footer = el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => done(null) }, '取消'),
      el('button', { class: 'primary', onclick: () => done(input.value.trim() || null) }, okText)
    );
    const form = el(
      'div',
      { class: 'form' },
      el('label', { class: 'field' }, el('span', {}, label), input)
    );
    openModal({
      title,
      body: form,
      footer,
      width: '460px',
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }
    });
    window.setTimeout(() => input.focus(), 30);
  });
}
