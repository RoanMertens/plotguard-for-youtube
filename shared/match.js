function normalise(text) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function findMatch(fields, keywords) {
  const padded = fields.map((field) => ` ${normalise(field)} `);
  const found = (name) => {
    const words = normalise(name);
    return Boolean(words) && padded.some((field) => field.includes(` ${words} `) || field.includes(` ${words.replaceAll(' ', '')} `));
  };
  for (const { term, aliases = [], linked = [] } of keywords) {
    if ([term, ...aliases].some(found)) return term;
    // A linked name (a main character, a franchise word) is too common alone: "jason" isn't GTA 6,
    // but "jason" with "lucia" or "gta" is.
    if (new Set(linked.filter(found).map(normalise)).size >= 2) return term;
  }
  return null;
}

function activeKeywords(keywords, now) {
  return keywords.filter((keyword) => keyword.expires == null || now < keyword.expires);
}

function expiryFor(period, now, untilDate) {
  if (period === 'forever') return null;
  if (period === 'date') {
    const [year, month, day] = untilDate.split('-').map(Number);
    return new Date(year, month - 1, day + 1).getTime();
  }
  const end = new Date(now);
  end.setDate(end.getDate() + Number(period));
  return end.getTime();
}

const BACKUP_APP = 'spoiler-shield';
const BACKUP_PERIODS = ['forever', '7', '30', '90', '180', 'date'];

function backupText(keywords) {
  return JSON.stringify({ app: BACKUP_APP, version: 1, keywords }, null, 2);
}

// A backup file can come from anywhere, so each keyword is rebuilt from the fields we know and
// their types, never stored as it arrived.
function cleanKeyword(raw) {
  if (typeof raw?.term !== 'string' || !raw.term.trim()) return null;
  const strings = (list) => (Array.isArray(list) ? list : [])
    .filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim());
  const keyword = {
    term: raw.term.trim(),
    aliases: strings(raw.aliases),
    linked: strings(raw.linked),
    note: typeof raw.note === 'string' ? raw.note : '',
    period: BACKUP_PERIODS.includes(raw.period) ? raw.period : 'forever',
    expires: Number.isFinite(raw.expires) ? raw.expires : null,
  };
  if (typeof raw.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.until)) keyword.until = raw.until;
  if (raw.mode === 'all' || raw.mode === 'spoilers') keyword.mode = raw.mode;
  return keyword;
}

function importKeywords(existing, text) {
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {}
  if (backup?.app !== BACKUP_APP || !Array.isArray(backup.keywords)) {
    throw new Error('This file is not a Spoiler Shield keyword backup');
  }
  const keywords = [...existing];
  const known = new Set(existing.map((keyword) => keyword.term.toLowerCase()));
  let added = 0;
  for (const raw of backup.keywords) {
    const keyword = cleanKeyword(raw);
    if (!keyword || known.has(keyword.term.toLowerCase())) continue;
    known.add(keyword.term.toLowerCase());
    keywords.push(keyword);
    added++;
  }
  return { keywords, added, skipped: backup.keywords.length - added };
}

if (typeof module === 'object') module.exports = { findMatch, activeKeywords, expiryFor, backupText, importKeywords };
