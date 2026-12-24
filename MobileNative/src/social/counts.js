/** Friend requests and table invites waiting for you. */
export const socialCount = social => (Number(social?.requests) || 0) + liveInvites(social?.invites).length;
export const liveInvites = (invites, now = Date.now()) => (Array.isArray(invites) ? invites : []).filter(invite => invite.expiresAt > now);
/** "Online", "Away" or "Offline"; anything unknown is offline. */
export const presenceName = presence => ({ online: 'Online', away: 'Away' })[presence] || 'Offline';
