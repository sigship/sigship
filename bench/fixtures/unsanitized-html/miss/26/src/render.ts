import { esc } from './ui';
export function card(el: HTMLElement, user: { name: string; bio: string }) {
  el.innerHTML = `<h2>${esc(user.name)}</h2><p>${esc(user.bio)}</p>`;
}
