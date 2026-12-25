/** A message from the admin page to every player: shown on the home page until this browser's player closes it. */
let shown = null, closed = null;
const seen = () => { try { return localStorage.getItem('mr-notice'); } catch { return null; } };
export function showNotice(notice) {
  const box = document.querySelector('#notice');
  shown = notice && notice.id !== seen() && notice.id !== closed ? notice : null;
  if (!shown) { box.hidden = true; return; }
  if (!box.hidden && box.dataset.id === shown.id) return;
  box.dataset.id = shown.id; box.querySelector('strong').textContent = shown.title; box.querySelector('p').textContent = shown.body; box.hidden = false;
}
export function install() {
  document.querySelector('[data-notice-close]').addEventListener('click', () => {
    closed = shown?.id;
    try { localStorage.setItem('mr-notice', shown?.id || ''); } catch { /* It comes back on the next visit. */ }
    document.querySelector('#notice').hidden = true;
  });
}
