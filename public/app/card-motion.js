/** Cards in flight: the lifted copy of a card, and the short glides that answer a draw or a discard at once. */
import { S, app } from './core.js';
import { action } from './sync.js';
import { calmMotion, handCard, snapBack } from './drag.js';

export const GLIDE_MS = 170;
/** A lifted copy of a card, fixed over the page. It keeps the card's own size, and is hidden from assistive tech. */
export function liftGhost(source) {
  const width = source.offsetWidth, height = source.offsetHeight, ghost = source.cloneNode(true);
  ghost.removeAttribute('data-card'); ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true'); ghost.tabIndex = -1;
  ghost.classList.remove('drag-armed', 'selected', 'in-flight'); ghost.classList.add('drag-ghost');
  ghost.style.width = `${width}px`; ghost.style.height = `${height}px`;
  ghost.style.setProperty('--w', `${width}px`); ghost.style.setProperty('--h', `${height}px`);
  return ghost;
}
/** Glide a ghost onto a box, shrinking or growing to fit it. Resolves when it lands. */
function glide(ghost, from, to) {
  const at = box => `translate3d(${box.left + box.width / 2 - ghost.offsetWidth / 2}px, ${box.top + box.height / 2 - ghost.offsetHeight / 2}px, 0) scale(${box.width / (ghost.offsetWidth || 1)})`;
  ghost.classList.replace('drag-ghost', 'drag-settle');
  const start = from ? at(from) : ghost.style.transform;
  ghost.style.transform = at(to);
  return ghost.animate([{ transform: start }, { transform: at(to) }], { duration: GLIDE_MS, easing: 'cubic-bezier(.2, .8, .3, 1)' }).finished.catch(() => { /* Cancelled: it is removed next. */ });
}
/** Discard one card. It leaves the hand and lands on the open pile straight away; if the table refuses, it comes back. */
export async function discardCard(cardId, ghost = null) {
  const source = handCard(cardId), pile = app.querySelector('.open-pile')?.getBoundingClientRect(), calm = calmMotion();
  if (S.busy || S.connection !== 'connected' || !source) { snapBack(ghost, calm, cardId); return false; }
  let landing = null;
  if (calm || !pile) { ghost?.remove(); ghost = null; }
  else {
    const from = ghost ? null : source.getBoundingClientRect();
    if (!ghost) { ghost = liftGhost(source); document.body.append(ghost); }
    landing = glide(ghost, from, pile);
  }
  source.classList.add('in-flight');
  const sent = await action('discard', { cardId });
  if (!sent) {
    handCard(cardId)?.classList.remove('in-flight');
    ghost?.classList.replace('drag-settle', 'drag-ghost'); snapBack(ghost, calm, cardId);
    return false;
  }
  await landing; ghost?.remove();
  return true;
}
/** Draw from a pile. The pile answers the tap at once, and the new card glides from it to its place in your hand. */
export async function drawCard(pile) {
  const from = pile.getBoundingClientRect(), held = new Set(S.state.hand.map(c => c.id));
  pile.classList.add('picking');
  const sent = await action('draw', { source: pile.dataset.draw });
  pile.classList.remove('picking');
  const drawn = sent && S.state?.hand.find(c => !held.has(c.id)), card = drawn && handCard(drawn.id);
  if (!card || calmMotion()) return sent;
  card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  const ghost = liftGhost(card); document.body.append(ghost); card.classList.add('in-flight');
  await glide(ghost, from, card.getBoundingClientRect());
  ghost.remove(); handCard(drawn.id)?.classList.remove('in-flight');
  return sent;
}
