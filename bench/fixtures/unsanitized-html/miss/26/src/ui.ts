export const esc = (s: string) => { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; };
