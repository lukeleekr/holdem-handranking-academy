// Each hand keeps its own streak across rounds and training modes.
const KEY = 'hra-review-v1';
export const TARGET = 3;

// An omitted cell affects the round score only. It cannot break a streak.
export function markedAnswers(cells, selections, expected) {
  return cells.filter(x => selections.has(x.h)).map(x => [x.h, expected(x)]);
}

export function createReview(hands, legacy, onStorageError) {
  const records = new Map();
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(KEY));
  } catch {
    onStorageError();
  }
  for (const hand of hands) {
    const entry = saved?.[hand];
    if (Number.isSafeInteger(entry?.errors) && entry.errors >= 0 &&
        Number.isSafeInteger(entry.streak) && entry.streak >= 0) {
      records.set(hand, entry);
      continue;
    }
    // Only spaced repetition used to persist results. Its step resets on errors.
    const old = legacy?.[hand];
    const errors = old && Number.isSafeInteger(old.n) && Number.isSafeInteger(old.c)
      && old.c >= 0 && old.n >= old.c ? old.n - old.c : 0;
    const streak = Number.isSafeInteger(old?.step) ? Math.max(0, old.step) : 0;
    records.set(hand, {errors, streak: Math.min(streak, TARGET)});
  }

  function grade(results) {
    let changed = false;
    for (const [hand, correct] of results) {
      const row = records.get(hand);
      if (!row) continue;
      if (!correct) row.errors++;
      row.streak = correct ? Math.min(TARGET, row.streak + 1) : 0;
      changed = true;
    }
    if (!changed) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(records)));
    } catch {
      onStorageError();
    }
  }

  function pending(minErrors, pairsOnly) {
    return hands.filter(hand => {
      const {errors, streak} = records.get(hand);
      return (!pairsOnly || hand.length === 2) && errors >= minErrors && streak < TARGET;
    }).sort((a, b) => records.get(b).errors - records.get(a).errors);
  }

  return {grade, pending, get: hand => records.get(hand)};
}
