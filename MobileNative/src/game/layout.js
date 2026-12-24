/** Where everything on the table sits, for any screen. One source for drawing, dropping and flying cards. */
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function tableLayout(width, height, insets = { top: 0, right: 0, bottom: 0, left: 0 }) {
  const edge = 8, left = insets.left + edge, right = width - insets.right - edge, inner = right - left;
  const top = insets.top + 6, bottom = height - Math.max(insets.bottom, 8);
  const cardHeight = clamp((bottom - top) * 0.31, 76, 150), cardWidth = Math.min(cardHeight * 0.7, inner / 6);
  const hand = { x: left, y: bottom - cardHeight, width: inner, height: cardHeight };
  const bar = { x: left, y: top, width: inner, height: 46 };
  // Group names, and raised (selected) cards, use the space between the tools and the hand.
  const tools = { x: left, y: hand.y - 22 - 46, width: inner, height: 46 };
  const felt = { x: left, y: bar.y + bar.height + 6, width: inner };
  felt.height = tools.y - 6 - felt.y;
  const zoneWidth = clamp(inner * 0.2, 84, 190), pad = 8;
  const zone = x => ({ x, y: felt.y + pad, width: zoneWidth, height: felt.height - pad * 2 });
  const declare = zone(felt.x + pad), discard = zone(felt.x + felt.width - pad - zoneWidth);
  const between = discard.x - declare.x - zoneWidth;
  const pileHeight = clamp(felt.height - 40, 48, 128), pileWidth = Math.min(pileHeight * 0.7, between / 3.8), space = pileWidth * 0.32;
  const pileX = declare.x + zoneWidth + (between - pileWidth * 3 - space * 2) / 2, pileY = felt.y + (felt.height - pileHeight - 18) / 2;
  const pile = i => ({ x: pileX + i * (pileWidth + space), y: pileY, width: pileWidth, height: pileWidth / 0.7 });
  return { bar, felt, declare, discard, joker: pile(0), stock: pile(1), open: pile(2), tools, hand, cardWidth, cardHeight };
}
