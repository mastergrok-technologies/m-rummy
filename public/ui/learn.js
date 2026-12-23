/** Learn Rummy page (Figma "Learn Rummy"). Static teaching content; app.js opens the tutorial steps. */
const mini = (rank, suit, red) => `<span class="learn-card${red ? ' red' : ''}"><b>${rank}</b><i>${suit}</i></span>`;
/** Tutorial step indexes in public/tutorial.js: 0 welcome, 1 pure sequence, 4 penalty scoring. */
export const learnSteps = Object.freeze({ tutorial: 0, sequences: 1, scoring: 4 });

export function learnMarkup() {
  return `<div class="learn-cards">
    <article class="learn-card-tile learn-scoring"><span class="learn-gauge" aria-hidden="true"><svg viewBox="0 0 64 36" width="64" height="36"><path d="M6 32a26 26 0 0 1 13-22.5" fill="none" stroke="#f0503c" stroke-width="9"/><path d="M21 8.5a26 26 0 0 1 22 0" fill="none" stroke="#f6c343" stroke-width="9"/><path d="M45 9.5A26 26 0 0 1 58 32" fill="none" stroke="#3cc28a" stroke-width="9"/><path d="M32 32l12-14" stroke="#27245d" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="32" r="3.5" fill="#27245d"/></svg></span><div><p class="learn-kicker">Keep it low</p><h3>How penalty points are counted</h3><p class="learn-sub">Face cards, jokers, drops and the 80-point cap.</p></div><button type="button" class="learn-action" data-learn-step="${learnSteps.scoring}" aria-label="Learn penalty scoring">Learn scoring</button></article>
    <article class="learn-card-tile learn-tutorial"><span class="learn-art" aria-hidden="true">${mini('A', '♠')}${mini('A', '♥', true)}${mini('A', '♦', true)}</span><div><p class="learn-kicker">Tutorial to learn</p><h3>How to play Rummy</h3><p class="learn-sub">Six short steps with practice questions.</p></div><button type="button" class="learn-action" data-learn-step="${learnSteps.tutorial}" aria-label="Start the How to play tutorial">Start</button></article>
    <article class="learn-card-tile learn-sequences"><span class="learn-art" aria-hidden="true">${mini('3', '♥', true)}${mini('4', '♥', true)}${mini('5', '♥', true)}</span><div><p class="learn-kicker">Get the basics</p><h3>Create sets and sequences to ace your gameplay</h3></div><button type="button" class="learn-action" data-learn-step="${learnSteps.sequences}" aria-label="Try sets and sequences">Try now</button></article>
  </div>
  <button type="button" class="learn-rules" data-learn-rules><span>Read the full house rules</span><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6"/></svg></button>
  <p class="learn-note">Practice uses teaching cards only. Your live hands and timers are never touched.</p>`;
}
