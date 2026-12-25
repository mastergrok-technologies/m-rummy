// Made-up pages in the shapes of server/accounts.php, stats.php and round-log.php, for the practice server.
const id = n => n.toString(16).padStart(32, '0'), hour = 3600000, start = Date.now(), card = (suit, rank, pack = 1) => ({ id: `${pack}-${suit}-${rank}`, suit, rank });
const hand = ['S4', 'S5', 'S6', 'H9', 'H10', 'H11', 'H12', 'C7', 'D7', 'H7', 'D2', 'D3', 'D4'].map(c => card(c[0], Number(c.slice(1))));
const groups = [['pure', 0, 3], ['pure', 3, 7], ['set', 7, 10], ['sequence', 10, 13]].map(([type, from, to]) => ({ type, ids: hand.slice(from, to).map(c => c.id) }));
const rounds = Array.from({ length: 27 }, (_, i) => {
  const won = i % 3 === 0, dropped = i % 5 === 1, practice = i % 4 === 2, pool = i % 6 === 5, penalty = won ? 0 : dropped ? 20 : 34, delta = practice || pool ? 0 : won ? 54 : -penalty;
  return { id: id(i + 1), time: start - i * 5 * hour, room: '48213', round: 27 - i, mode: pool ? 'pool' : 'points', target: pool ? 101 : 0, deal: pool ? 2 : 0, winnerName: won ? 'Asha' : 'Priya', reason: 'declaration', won, players: 3, practice, penalty, total: 60 + i, dropped, delta, earned: Math.max(0, delta), gameOver: false, gameWinnerName: '', wonGame: false };
});
const detail = round => ({ ...round, indicator: card('C', 1), groups, scores: [{ name: round.winnerName, you: round.won, winner: true }, { name: round.won ? 'Priya' : 'Asha', you: !round.won, winner: false }, { name: 'Ravi Kumar', you: false, winner: false }].map((s, i) => ({ ...s, bot: false, penalty: i ? round.penalty || 34 : 0, total: 60 + i, dropped: !!i && round.dropped, hand: i ? hand.map(c => ({ ...c, id: `${i}${c.id}` })) : hand })) });
const history = [{ id: 'daily:me:1', type: 'daily', amount: 300, streak: 3, balance: 10340, time: start - hour }, ...rounds.filter(r => r.delta).map(r => ({ id: `round:${r.id}:me`, type: r.won ? 'win' : 'loss', amount: r.delta, balance: 10040, time: r.time, room: r.room, round: r.round, opponents: 2, match: { winner: r.winnerName, reason: r.reason, penalty: r.penalty, totalPenalty: r.total } })),
  { id: 'game:9:me', type: 'loss', amount: -84, balance: 10000, time: start - 200 * hour, room: '77120', round: 6, opponents: 2, game: { mode: 'pool', target: 101, deals: 6, winner: 'Ravi Kumar', totalPenalty: 84, eliminated: 0, left: false } }, { id: 'signup:me', type: 'signup', amount: 10000, balance: 10000, time: start - 300 * hour }];
const badge = (key, title, detail, ago) => ({ key, title, detail, earnedAt: ago ? start - ago * hour : null });
const stats = { since: start - 300 * hour, played: 27, won: 9, winRate: 33, dropped: 5, declared: 9, streak: 1, bestStreak: 3, lowestPenalty: 8, biggestWin: 54, gamesWon: 0, modes: { points: { played: 23, won: 9 }, pool: { played: 4, won: 0 }, deals: { played: 0, won: 0 } },
  badges: [badge('first_win', 'First win', 'Win any round.', 290), badge('friendly', 'Friendly', 'Make your first friend.', 200), badge('streak_5', 'On a roll', 'Win 5 rounds in a row.'), badge('champion', 'Champion', 'Win a whole Pool or Deals game.')] };

export function samplePage(route, query, name) {
  const offset = Number(query.get('offset') || 0);
  if (route === 'profile') { const kind = query.get('filter') || 'all', found = history.filter(e => kind === 'all' || e.type === kind || (kind === 'signup' && e.type === 'daily')); return { stats, history: found.slice(offset, offset + 20), historyTotal: found.length, historyOffset: offset, historyFilter: kind }; }
  if (route === 'rounds') return query.has('id') ? detail(rounds.find(r => r.id === query.get('id'))) : { rounds: rounds.slice(offset, offset + 20), total: rounds.length, offset };
  const me = { rank: null, name, avatar: null, earned: 0, wins: 0, you: true };
  if (query.get('period') === 'week') return { period: 'week', entries: [['Priya', 2, 420, 6], ['Ravi Kumar', 4, 310, 5]].slice(0, query.get('friends') ? 1 : 2).map(([who, avatar, earned, wins], i) => ({ rank: i + 1, name: who, avatar, earned, wins, you: false })), me, ranked: 2 };
  const mine = { ...me, rank: 2, earned: 486, wins: 9 };
  return { period: 'all', entries: [{ rank: 1, name: 'Priya', avatar: 2, earned: 1240, wins: 21, you: false }, mine], me: mine, ranked: 2 };
}
