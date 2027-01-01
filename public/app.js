/**
 * M Rummy browser app: the entry module. Each feature lives in public/app/*.js (see docs/frontend-modules.md);
 * this file installs their listeners in a fixed order, starts polling and boots the session.
 */
import { install as installCore } from './app/core.js';
import { install as installTable } from './app/table.js';
import { install as installEvents } from './app/events.js';
import { install as installDrag } from './app/drag.js';
import { install as installPanels } from './app/panels.js';
import { install as installHome } from './app/home.js';
import { install as installAccount } from './app/account.js';
import { install as installAccountSecurity } from './app/account-security.js';
import { install as installGames } from './app/games.js';
import { install as installSocial } from './app/social.js';
import { install as installInvites } from './app/invites.js';
import { install as installDialogs } from './app/dialogs.js';
import { install as installNotice } from './app/notice.js';
import { pollDelay } from './board-state.js';
import { createVoice } from './voice.js';
import { S, app, request, toast } from './app/core.js';
import { poll, setConnection, voiceChanged } from './app/sync.js';
import { setAccount } from './app/home.js';
import { restoreTables, updateClock } from './app/table.js';

// Listener order matters where two handlers share a target (dialog close focus, document clicks): keep it.
for (const install of [installCore, installTable, installEvents, installDrag, installPanels, installHome, installAccount, installAccountSecurity, installGames, installSocial, installInvites, installDialogs, installNotice]) install();

async function boot() {
  app.setAttribute('aria-busy', 'true');
  try {
    S.session = await request('/api/session');
    S.voice ||= createVoice({ request, csrf: () => S.session?.csrf || '', onChange: voiceChanged, myId: () => S.voiceMe });
    setAccount(S.session.account || null);
    await restoreTables();
    setConnection('connected');
  } catch (e) { app.innerHTML = '<div class="boot-error"><h1>The table is taking a moment.</h1><p>Check your connection and reload to try again.</p><button class="button primary" id="retry">Try again</button></div>'; document.querySelector('#retry').onclick = boot; toast(e.message, true); }
  finally {
    document.body.classList.remove('is-booting');
    app.removeAttribute('aria-busy');
  }
}
const keepPolling = () => setTimeout(() => poll().finally(keepPolling), pollDelay(S.state)); keepPolling();
setInterval(updateClock, 500);
document.addEventListener('visibilitychange', () => {
  if (!S.account && !S.state && !S.tables.length) return;
  if (!document.hidden) setConnection('syncing');
  poll();
});
window.addEventListener('offline', () => setConnection('reconnecting'));
window.addEventListener('online', () => { if (S.state || S.tables.length) { setConnection('syncing'); poll(); } });
boot();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* Live browser play remains available without installation support. */ });
}

