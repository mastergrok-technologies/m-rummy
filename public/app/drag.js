/** Dragging cards to rearrange the hand or discard, with pointer and touch input. */
import { discardBlocker, gameplayGuidance, insertionIndex, looseCardIds, moveCardInHand, reconcileGroups } from '../board-state.js';
import { S, app, saveGroups, toast } from './core.js';
import { discardCard, liftGhost } from './card-motion.js';
import { renderRoom } from './table.js';
import { syncControls } from './sync.js';
import { showFromDrop } from './events.js';

// Hand drag, with Pointer Events so touch, mouse and pen all work. A mouse or pen drag starts once the card has
// moved more than 8px. On the game table a finger lifts a card just as fast: the page never scrolls there, so only
// a sideways swipe through a hand wider than the screen still scrolls. In that case, and on every other page, hold
// the card for 180ms first. A quick tap still selects. While dragging, a lifted copy follows the pointer and a
// marker shows where the card will land. A drop reorders a fan, moves the card into another group, Ungrouped or a
// new group (+), discards it on Discard or the open pile when that is legal, or goes to Declare (the declaration
// flow). Both places also catch a card let go just outside them. Anything else snaps the card back. Polls during a
// drag keep the hand panel (renderRoom).
export const DRAG_SLOP = 8, TOUCH_HOLD = 180, DROP_REACH = 32;
export const calmMotion = () => document.documentElement.classList.contains('quiet-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const holdingCard = () => !!S.cardDrag && ['armed', 'drag'].includes(S.cardDrag.mode);
export const preventTouchScroll = event => { if (holdingCard() && event.cancelable) event.preventDefault(); };
/** A drag discard follows the Discard button's rules for that one card, plus the pending and connection guards. */
export const dragDiscardLegal = cardId => !!S.state && !S.busy && S.connection === 'connected' && gameplayGuidance(S.state, new Set([cardId])).canDiscard;
export const handCard = id => app.querySelector(`.hand-scroll [data-card="${CSS.escape(id)}"]`);
/** Light up every place that takes the held card now: Declare, Discard and the open pile. */
export const markDropPlaces = ready => { for (const el of app.querySelectorAll('.open-pile, .discard-zone, .show-zone')) el.classList.toggle('discard-ready', ready); };
/** A hand that fits the screen has nothing to scroll, so its cards lift in any direction (touch-action in CSS). */
export const markHandFit = () => { const hand = app.querySelector('.hand-scroll'); if (hand && !holdingCard()) hand.classList.toggle('fits', hand.scrollWidth <= hand.clientWidth + 1); };
const liftsAtOnce = drag => app.classList.contains('gameplay-page') && (!!drag.source.closest('.hand-scroll.fits') || Math.abs(drag.y - drag.y0) > Math.abs(drag.x - drag.x0));
/** Declare or Discard when the pointer is on it or within DROP_REACH of it, whichever is nearer. Your hand and the decks never count as near. */
function nearbyPlace(x, y) {
  let best = null, reach = DROP_REACH;
  for (const el of app.querySelectorAll('.show-zone, .discard-zone')) {
    const box = el.getBoundingClientRect(), away = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
    if (box.width && away <= reach) { best = el; reach = away; }
  }
  return best;
}
/** What lies under the pointer: a hand position (with the marker's place), Discard or the open pile, or Declare. Reads only. */
export function dragTarget(drag, x, y) {
  const under = document.elementFromPoint(x, y);
  const zone = under?.closest('#player-hand-panel [data-group], .show-zone, .discard-zone, .open-pile') || (under?.closest('#player-hand-panel, .pile') ? null : nearbyPlace(x, y));
  if (!zone) return null;
  if (zone.classList.contains('discard-zone')) return { kind: drag.discard ? 'discard' : 'blocked', zone };
  if (zone.classList.contains('open-pile')) return drag.discard ? { kind: 'discard', zone } : null;
  if (zone.dataset.action === 'show') return { kind: 'show', zone };
  const key = zone.dataset.group;
  if (key === 'new') return { kind: 'hand', zone, drop: { group: 'new' } };
  const cards = [...zone.querySelectorAll('.cards [data-card]')].filter(el => el.dataset.card !== drag.cardId);
  const rects = cards.map(el => el.getBoundingClientRect()), index = insertionIndex(rects, x);
  const fan = rects[0] || zone.querySelector('.cards')?.getBoundingClientRect();
  const marker = fan && { x: index < rects.length ? rects[index].left : rects.length ? rects[rects.length - 1].right : fan.left, top: fan.top, height: fan.height || 48 };
  return { kind: 'hand', zone, marker, drop: { group: key === 'loose' ? 'loose' : Number(key), before: cards[index]?.dataset.card ?? null, after: cards[index - 1]?.dataset.card ?? null } };
}
export function dragFrame() {
  if (!S.cardDrag || S.cardDrag.mode !== 'drag') return;
  S.cardDrag.frame = 0;
  const { ghost, marker, x, y, offset } = S.cardDrag;
  // Near either end of a hand wider than the screen, keep scrolling while the card is held there.
  const hand = app.querySelector('.hand-scroll'), edge = hand?.getBoundingClientRect();
  const step = edge && hand.scrollWidth > hand.clientWidth && y >= edge.top - 24 && y <= edge.bottom + 24 ? (x < edge.left + 32 ? -10 : x > edge.right - 32 ? 10 : 0) : 0;
  if (step) hand.scrollLeft += step;
  const target = dragTarget(S.cardDrag, x, y);
  // Writes only from here: transforms on fixed elements, so the hand never reflows while you drag.
  ghost.style.transform = `translate3d(${x - offset.x}px, ${y - offset.y}px, 0)${S.cardDrag.calm ? '' : ' rotate(-4deg) scale(1.06)'}`;
  if (target?.zone !== S.cardDrag.target?.zone) { S.cardDrag.target?.zone.classList.remove('drop-target'); if (target && target.kind !== 'blocked') target.zone.classList.add('drop-target'); }
  marker.hidden = !target?.marker;
  if (target?.marker) { marker.style.height = `${target.marker.height}px`; marker.style.transform = `translate3d(${target.marker.x - 2}px, ${target.marker.top}px, 0)`; }
  S.cardDrag.target = target;
  if (step) S.cardDrag.frame = requestAnimationFrame(dragFrame);
}
export function scheduleDragFrame() { if (S.cardDrag?.mode === 'drag' && !S.cardDrag.frame) S.cardDrag.frame = requestAnimationFrame(dragFrame); }
export function startCardDrag() {
  clearTimeout(S.cardDrag.timer);
  const source = handCard(S.cardDrag.cardId), panel = document.querySelector('#player-hand-panel');
  if (!source || !panel) { endCardDrag(false); return; }
  const rect = source.getBoundingClientRect(), ghost = liftGhost(source), marker = document.createElement('div');
  marker.className = 'drop-marker'; marker.hidden = true; marker.setAttribute('aria-hidden', 'true');
  Object.assign(S.cardDrag, { mode: 'drag', ghost, marker, calm: calmMotion(), discard: dragDiscardLegal(S.cardDrag.cardId), offset: { x: S.cardDrag.x0 - rect.left, y: S.cardDrag.y0 - rect.top } });
  document.body.append(ghost, marker);
  source.classList.remove('drag-armed'); source.classList.add('drag-source'); panel.classList.add('dragging');
  markDropPlaces(S.cardDrag.discard);
  try { document.documentElement.setPointerCapture(S.cardDrag.pointerId); } catch { /* The pointer may already be gone. */ }
  dragFrame();
}
/** A drop that does nothing: the lifted card glides back to its place (or just disappears with reduced motion). */
export function snapBack(ghost, calm, cardId) {
  if (!ghost) return;
  const home = handCard(cardId)?.getBoundingClientRect();
  if (calm || !home) { ghost.remove(); return; }
  ghost.classList.replace('drag-ghost', 'drag-return');
  ghost.style.transform = `translate3d(${home.left}px, ${home.top}px, 0)`;
  ghost.addEventListener('transitionend', () => ghost.remove(), { once: true });
  setTimeout(() => ghost.remove(), 260);
}
export function endCardDrag(drop) {
  if (!S.cardDrag) return;
  const drag = S.cardDrag; S.cardDrag = null;
  const { cardId, mode: dragMode, ghost, marker, pointerId, x, y } = drag;
  clearTimeout(drag.timer); cancelAnimationFrame(drag.frame);
  drag.source?.removeEventListener('touchmove', preventTouchScroll);
  // Measure the drop while the new-group zone is still shown and the lifted card is out of the way.
  const target = dragMode === 'drag' && drop ? dragTarget(drag, x, y) : null;
  marker?.remove();
  for (const el of document.querySelectorAll('.drop-target, .drag-source, .drag-armed, .discard-ready')) el.classList.remove('drop-target', 'drag-source', 'drag-armed', 'discard-ready');
  document.querySelector('#player-hand-panel')?.classList.remove('dragging');
  try { if (document.documentElement.hasPointerCapture(pointerId)) document.documentElement.releasePointerCapture(pointerId); } catch { /* Already released. */ }
  if (dragMode === 'pending' || dragMode === 'scroll' || !S.state) { ghost?.remove(); if (drag.stale && S.state) renderRoom(); return; }
  S.cardDragEndedAt = performance.now();
  // A touch hold released without moving is a tap.
  if (dragMode === 'armed') {
    if (drop && S.state.hand.some(c => c.id === cardId)) S.selected.has(cardId) ? S.selected.delete(cardId) : S.selected.add(cardId);
    renderRoom(); if (drop) handCard(cardId)?.focus({ preventScroll: true }); return;
  }
  if (target?.kind === 'discard' && dragDiscardLegal(cardId)) { if (drag.stale) renderRoom(); discardCard(cardId, ghost); return; }
  if (target?.kind === 'blocked') toast(discardBlocker(S.state, new Set([cardId])) || 'Wait for the table to update, then discard.', true);
  if (target?.kind === 'show') { ghost.remove(); showFromDrop(cardId); return; }
  const next = target?.kind === 'hand' && S.state.hand.some(c => c.id === cardId) ? moveCardInHand(S.groups, looseCardIds(S.state.hand, S.groups, S.looseOrder), cardId, target.drop) : null;
  if (next) {
    ghost.remove(); S.groups = reconcileGroups(next.groups, S.state.hand); S.looseOrder = looseCardIds(S.state.hand, S.groups, next.loose);
    saveGroups(); renderRoom(); return;
  }
  if (drag.stale) renderRoom();
  snapBack(ghost, drag.calm, cardId);
}

/** Listeners and start-up work for this module, run once by app.js in the original order. */
export function install() {
  app.addEventListener('pointerdown', event => {
    // A drag whose pointer never ended (lost touch, app switch) must not linger or drop later.
    if (S.cardDrag && S.cardDrag.pointerId !== event.pointerId) endCardDrag(false);
    const source = event.target.closest?.('#player-hand-panel .hand-scroll [data-card]');
    if (!source || source.disabled || S.cardDrag || !S.state || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const touch = event.pointerType === 'touch';
    S.cardDragEndedAt = -Infinity; // a fresh press owns the next click
    S.cardDrag = { cardId: source.dataset.card, pointerId: event.pointerId, touch, source, mode: 'pending', x0: event.clientX, y0: event.clientY, x: event.clientX, y: event.clientY };
    if (!touch) return;
    // Touch events stay with the card touched first, so it vetoes scrolling itself once the card is held.
    source.addEventListener('touchmove', preventTouchScroll, { passive: false });
    S.cardDrag.timer = setTimeout(() => { if (S.cardDrag?.mode === 'pending') { S.cardDrag.mode = 'armed'; S.cardDrag.source.classList.add('drag-armed'); } }, TOUCH_HOLD);
  });
  window.addEventListener('pointermove', event => {
    if (!S.cardDrag || event.pointerId !== S.cardDrag.pointerId) return;
    S.cardDrag.x = event.clientX; S.cardDrag.y = event.clientY;
    if (Math.hypot(S.cardDrag.x - S.cardDrag.x0, S.cardDrag.y - S.cardDrag.y0) > DRAG_SLOP) {
      // An early touch move may be the browser's scroll (liftsAtOnce); otherwise a held touch, a mouse or a pen lifts the card.
      if (S.cardDrag.mode === 'pending' && S.cardDrag.touch && !liftsAtOnce(S.cardDrag)) { clearTimeout(S.cardDrag.timer); S.cardDrag.mode = 'scroll'; }
      else if (['pending', 'armed'].includes(S.cardDrag.mode)) startCardDrag();
    }
    if (S.cardDrag?.mode === 'drag') { event.preventDefault(); scheduleDragFrame(); }
  });
  window.addEventListener('pointerup', event => { if (S.cardDrag && event.pointerId === S.cardDrag.pointerId) endCardDrag(true); });
  window.addEventListener('pointercancel', event => { if (S.cardDrag && event.pointerId === S.cardDrag.pointerId) endCardDrag(false); });
  // Leaving the page may swallow the end of the gesture, so abort instead of waiting for it.
  document.addEventListener('visibilitychange', () => { if (document.hidden) endCardDrag(false); });
  window.addEventListener('blur', () => endCardDrag(false));
  window.addEventListener('pagehide', () => endCardDrag(false));
  // Turning the phone moves every target, so a drag in progress is cancelled, not dropped.
  window.addEventListener('orientationchange', () => endCardDrag(false));
  window.addEventListener('resize', () => { if (S.cardDrag?.mode === 'drag') endCardDrag(false); markHandFit(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && holdingCard()) { event.preventDefault(); endCardDrag(false); } });
  // Once a card is held, the page must not scroll under the finger.
  app.addEventListener('touchmove', preventTouchScroll, { passive: false });
  app.addEventListener('contextmenu', event => { if (S.cardDrag && event.target.closest?.('.hand-scroll')) event.preventDefault(); });
  // The click that ends a drag or a held tap is not another tap.
  app.addEventListener('click', event => {
    if (performance.now() - S.cardDragEndedAt < 350 && event.target.closest?.('.hand-scroll')) { event.stopImmediatePropagation(); event.preventDefault(); }
  }, true);
  document.addEventListener('input', event => {
    if (['chat-input', 'dialog-chat-input'].includes(event.target.id)) {
      S.chatDraft = event.target.value;
      for (const input of document.querySelectorAll('#chat-input, #dialog-chat-input')) if (input !== event.target) input.value = S.chatDraft;
      syncControls();
    }
  });
}
