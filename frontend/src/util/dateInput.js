// Typed dates for the report filters (TA-style polish by Member C). People type DD/MM/YYYY in one go,
// the backend wants YYYY-MM-DD. Every function here is pure: text in, text out.

const LIMITS = [2, 2, 4]; // digits allowed in the day, the month and the year

/**
 * Keeps only digits and slashes, and puts the slashes in while you type from the start:
 * '30112026' -> '30/11/2026', '301' -> '30/1'.
 * Once slashes are there, every part stays where it is, so a digit fixed in the day or the month never
 * pushes the other parts around: '3/11/2026' stays '3/11/2026' until you type the missing digit.
 */
export const formatTyping = (raw) => {
  const parts = String(raw).replace(/[^\d/]/g, '').split('/').slice(0, 3);
  if (parts.length === 1) { // typed from scratch, or pasted as digits only: cut it into day, month, year
    const digits = parts[0].slice(0, 8);
    return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
  }
  const last = parts.length - 1;
  if (last < 2 && parts[last].length > LIMITS[last]) { // a third digit in the month goes on to the year
    parts.push(parts[last].slice(LIMITS[last]));
    parts[last] = parts[last].slice(0, LIMITS[last]);
  }
  return parts.map((part, index) => part.slice(0, LIMITS[index])).join('/');
};

/**
 * Reads a typed date. Empty is fine (that end of the range stays open).
 * Returns { iso: 'YYYY-MM-DD' } for a real date, or { error } for anything else (half typed, 31/02/2026, ...).
 */
export const parseTypedDate = (text) => {
  if (text === '') return { iso: '' };
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!match) return { error: 'Type a full date like 30/11/2026.' };
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  // new Date('2026-02-31') rolls over to March, so the day is written back and compared with what was typed
  const real = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso;
  return real ? { iso } : { error: 'That date does not exist. Check the day and month.' };
};

/** '2026-11-30' -> '30/11/2026' (used to show the active filter). */
export const isoToTyped = (iso) => iso.split('-').reverse().join('/');