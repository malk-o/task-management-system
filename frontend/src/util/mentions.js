// US17 (Member D): small pure helpers for the @mention suggestions in the comment box.

export const MAX_COMMENT_LENGTH = 2000;

/**
 * If the caret is right after "@" plus some letters, returns where that "@" starts and what was typed.
 *   mentionQueryAt('Hi @sa', 6) -> { start: 3, query: 'sa' }
 *   mentionQueryAt('mona@giu.edu', 12) -> null   (an e-mail address is not a mention)
 */
export function mentionQueryAt(text, caret) {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([A-Za-z0-9_]*)$/.exec(before);
  if (!match) return null;
  return { start: caret - match[2].length - 1, query: match[2] };
}

/** The members whose first name or full name starts with what was typed, ignoring case. */
export function filterMentionable(people, query) {
  const needle = query.toLowerCase();
  return people.filter((person) => person.handle.toLowerCase().startsWith(needle)
    || person.name.toLowerCase().startsWith(needle));
}

/** Replaces "@sa" with "@Sara " and returns the new text and where the caret goes. */
export function insertMention(text, start, caret, handle) {
  const inserted = `@${handle} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

/** The validation message for a comment, or '' when it is fine. */
export function commentError(text) {
  if (text.trim() === '') return 'Write something before posting.';
  if (text.trim().length > MAX_COMMENT_LENGTH) return `A comment can be at most ${MAX_COMMENT_LENGTH} characters.`;
  return '';
}