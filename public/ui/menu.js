/** Side menu drawer (Figma "Side menu"). The caller owns the dialog, focus and every action. */
import { avatarSource } from './avatars.js';
import { socialCount } from './friends.js';

const svg = body => `<svg class="menu-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
export const menuIcons = Object.freeze({
  account: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>'),
  friends: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.8"/><path d="M16 14.2c3.2-.4 5.5 1.7 5.5 4.8"/>'),
  leaderboard: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  stats: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>'),
  history: svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7v5l3 2"/>'),
  rounds: svg('<rect x="3" y="5" width="11" height="15" rx="1.5"/><path d="M17 7l3 .8-3.4 12.6-5-1.3"/><path d="M6.5 9.5h4M6.5 13h4"/>'),
  learn: svg('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M10.5 9.5v5l4-2.5z" fill="currentColor"/><path d="M7 3h10"/>'),
  rules: svg('<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 12.5h7M8.5 16h5"/>'),
  feedback: svg('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/>'),
  phone: svg('<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><path d="M11 18.5h2"/>'),
  signOut: svg('<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 16l-4-4 4-4M6 12h10"/>'),
  chevron: '<svg class="menu-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6"/></svg>',
});
/** Only features that exist: no wallet, referrals, premium or KYC. */
export const menuItems = Object.freeze([
  ['account', 'My Account'],
  ['friends', 'Friends'],
  ['stats', 'Stats & badges'],
  ['history', 'Points history'],
  ['rounds', 'My rounds'],
  ['leaderboard', 'Leaderboard'],
  ['learn', 'Learn Rummy'],
  ['rules', 'Rules & how to play'],
  ['feedback', 'Suggestion Box'],
  ['phone', 'Add to home screen'],
]);

export function menuMarkup(account, esc) {
  const avatar = avatarSource(account.avatar);
  const portrait = avatar ? `<img src="${avatar}" alt="" width="52" height="52">` : `<span>${esc(String(account.name || '?').slice(0, 1).toUpperCase())}</span>`;
  return `<div class="menu-shell"><header class="menu-head"><span class="menu-avatar">${portrait}</span><div class="menu-identity"><strong>${esc(account.name)}</strong><span>@${esc(account.username)}</span></div><button type="button" class="menu-close" data-close="menu-dialog" aria-label="Close menu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
    <nav class="menu-list" aria-label="Menu">${menuItems.map(([key, label]) => { const badge = key === 'friends' ? socialCount(account.social) : 0; return `<button type="button" data-menu="${key}">${menuIcons[key]}<span>${label}</span>${badge ? `<span class="menu-badge" aria-label="${badge} new">${badge}</span>` : ''}${menuIcons.chevron}</button>`; }).join('')}</nav>
    <div class="menu-foot"><p>Free to play · Points have no cash value</p><button type="button" class="menu-sign-out" data-menu="sign-out">${menuIcons.signOut}<span>Sign out</span></button></div></div>`;
}
