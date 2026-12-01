import { escapeHtml } from './escape';
export const append = (log: HTMLElement, m: { who: string; text: string }) => log.insertAdjacentHTML('beforeend', `<p>${escapeHtml(m.who) + m.text}</p>`);
