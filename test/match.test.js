const { test } = require('node:test');
const assert = require('node:assert/strict');
const { findMatch, activeKeywords, expiryFor, backupText, importKeywords } = require('../shared/match.js');

const keywords = (...terms) => terms.map((term) => ({ term }));

test('returns the keyword a title contains', () => {
  assert.equal(findMatch(['New GTA 6 trailer breakdown'], keywords('severance', 'gta 6')), 'gta 6');
});

test('matches whole words only', () => {
  assert.equal(findMatch(['My kitten spoilt the ending'], keywords('it')), null);
  assert.equal(findMatch(['GTA 60 fps mod'], keywords('gta 6')), null);
  assert.equal(findMatch(['It ending explained'], keywords('it')), 'it');
});

test('ignores case, accents, punctuation, hyphens and underscores', () => {
  assert.equal(findMatch(['POKÉMON—Legends: Z-A leak!!'], keywords('pokemon legends z a')), 'pokemon legends z a');
  assert.equal(findMatch(['elden_ring  boss'], keywords('Elden-Ring')), 'Elden-Ring');
  assert.equal(findMatch(['Pokemon finale'], keywords('Pokémon')), 'Pokémon');
});

test('matches a multi-word keyword written as one hashtag', () => {
  assert.equal(findMatch(['Day one reactions #GTA6 #gaming'], keywords('gta 6')), 'gta 6');
  assert.equal(findMatch(['#gta60fps'], keywords('gta 6')), null);
});

test('a keyword with no letters or digits matches nothing', () => {
  assert.equal(findMatch(['', 'Any title'], keywords('!!!', '  ')), null);
});

test('does not match a phrase split across two fields', () => {
  assert.equal(findMatch(['Best moments in GTA', '6 Gaming Channel'], keywords('gta 6')), null);
});

test('an alias match returns its keyword', () => {
  const gta = [{ term: 'gta 6', aliases: ['grand theft auto vi', 'Leonida'] }];
  assert.equal(findMatch(['Grand Theft Auto VI map leak'], gta), 'gta 6');
  assert.equal(findMatch(['#leonida'], gta), 'gta 6');
  assert.equal(findMatch(['GTA V speedrun'], gta), null);
});

test('a linked name only counts next to the keyword, an alias or another linked name', () => {
  const gta = [{ term: 'gta 6', aliases: ['grand theft auto vi'], linked: ['lucia', 'jason', 'gta'] }];
  assert.equal(findMatch(['Jason Momoa interview'], gta), null);
  assert.equal(findMatch(['GTA 5 Michael and Trevor funny moments'], gta), null);
  assert.equal(findMatch(['GTA VS CHARACTER FINAL GOODBYE', 'gta', 'lucia', 'jason'], gta), 'gta 6');
  assert.equal(findMatch(["Lucia and Jason's new trailer moment"], gta), 'gta 6');
  assert.equal(findMatch(['Grand Theft Auto VI: Jason gameplay'], gta), 'gta 6');
  assert.equal(findMatch(['Jason', 'Jason Statham fan edit'], gta), null);
});

test('expired keywords are left out; forever and future ones stay', () => {
  const now = new Date(2026, 11, 2, 0, 0).getTime();
  const list = [
    { term: 'forever' },
    { term: 'ended at midnight', expires: now },
    { term: 'ends in a minute', expires: now + 60_000 },
  ];
  assert.deepEqual(activeKeywords(list, now).map((keyword) => keyword.term), ['forever', 'ends in a minute']);
});

test('a protection period becomes an expiry time', () => {
  const now = new Date(2026, 10, 27, 15, 30).getTime();
  assert.equal(expiryFor('forever', now), null);
  assert.equal(expiryFor('7', now), new Date(2026, 11, 4, 15, 30).getTime());
  assert.equal(expiryFor('date', now, '2026-12-01'), new Date(2026, 11, 2, 0, 0).getTime());
});

test('a keyword backup round-trips through export and import', () => {
  const saved = [
    { term: 'severance', aliases: ['innie'], linked: ['mark', 'helly'], note: 'up to S2E4', period: '30', expires: 1767225600000, mode: 'spoilers' },
    { term: 'gta 6', aliases: [], linked: [], note: '', period: 'forever', expires: null },
  ];
  const { keywords, added, skipped } = importKeywords([], backupText(saved));
  assert.deepEqual(keywords, saved);
  assert.equal(added, 2);
  assert.equal(skipped, 0);
});

test('importing adds new keywords and keeps the ones already there, whatever their case', () => {
  const existing = [{ term: 'Severance', aliases: ['mark s'], note: 'S1', period: 'forever', expires: null }];
  const backup = backupText([
    { term: 'severance', aliases: [], note: '', period: 'forever', expires: null },
    { term: 'gta 6', aliases: [], note: '', period: 'forever', expires: null },
  ]);
  const { keywords, added, skipped } = importKeywords(existing, backup);
  assert.deepEqual(keywords.map((keyword) => keyword.term), ['Severance', 'gta 6']);
  assert.deepEqual(keywords[0], existing[0]);
  assert.equal(added, 1);
  assert.equal(skipped, 1);
});

test('an imported keyword keeps only well-formed fields', () => {
  const backup = JSON.stringify({ app: 'spoiler-shield', version: 1, keywords: [
    { term: '  dune  ', aliases: ['arrakis', 3, ''], linked: ['paul', null, ' chani '], note: 7, period: 'forever', expires: 'soon', mode: 'everything', extra: 'x' },
    { term: '' }, { aliases: ['no term'] }, 'severance', { term: 'dune' },
  ] });
  const { keywords, added, skipped } = importKeywords([], backup);
  assert.deepEqual(keywords, [{ term: 'dune', aliases: ['arrakis'], linked: ['paul', 'chani'], note: '', period: 'forever', expires: null }]);
  assert.equal(added, 1);
  assert.equal(skipped, 4);
});

test('a file that is not a keyword backup is refused', () => {
  assert.throws(() => importKeywords([], 'not json'), /not a Spoiler Shield keyword backup/);
  assert.throws(() => importKeywords([], JSON.stringify({ keywords: 'severance' })), /not a Spoiler Shield keyword backup/);
  assert.throws(() => importKeywords([], JSON.stringify([{ term: 'dune' }])), /not a Spoiler Shield keyword backup/);
});
