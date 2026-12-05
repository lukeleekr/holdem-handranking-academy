const SUITS = {
  '♥': { name: '하트', color: 'red', path: 'M12 22 2.8 12.9a6 6 0 0 1 8.5-8.5l.7.7.7-.7a6 6 0 0 1 8.5 8.5Z' },
  '♦': { name: '다이아몬드', color: 'red', path: 'M12 1 21.5 12 12 23 2.5 12Z' },
  '♠': { name: '스페이드', color: 'black', path: 'M12 1c3 4.4 10 8.8 10 13a5.2 5.2 0 0 1-9.1 3.4l2.6 5.6h-7l2.6-5.6A5.2 5.2 0 0 1 2 14c0-4.2 7-8.6 10-13Z' },
  '♣': { name: '클로버', color: 'black', path: 'M12 1a5 5 0 0 1 4 8 5.1 5.1 0 1 1-2.8 8.5l2.5 5.5H8.3l2.5-5.5A5.1 5.1 0 1 1 8 9a5 5 0 0 1 4-8Z' }
};

export function suitName(symbol) {
  return SUITS[symbol].name;
}

export function suitIcon(symbol) {
  const { color, path } = SUITS[symbol];
  return `<svg class="card-suit suit-${color}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg><span class="card-suit-text">${symbol}</span>`;
}

export const escapeText = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

export function coloredCards(text) {
  return escapeText(text).replace(/([♥♦♠♣])[\uFE0E\uFE0F]?/gu, (_, symbol) => suitIcon(symbol));
}
