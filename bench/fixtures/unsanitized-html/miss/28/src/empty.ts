export function empty(el: HTMLElement) {
  el.innerHTML = `
    <div class="empty">
      <h2>No projects yet</h2>
      <p>Create one to get started.</p>
    </div>`;
}
