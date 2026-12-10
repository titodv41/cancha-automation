import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { candidates, signals, validHandle, discoveryFields, mentions, youth } from '../server/instagram-opening-radar.mjs';
const now = new Date('2026-11-18T12:00:00Z'), club = { club: 'River Miami FC', handle: 'rivermiamifc' };
test('tryout and player-call posts are recognised in English and Spanish', () => {
  assert.ok(signals('OPEN TRYOUTS this Saturday 8am').length);
  assert.ok(signals('Pruebas abiertas para la temporada 2027').length);
  assert.ok(signals('We are looking for a goalkeeper').length);
  assert.ok(signals('Buscamos jugadores para primera').length);
  assert.equal(signals('Great win 3-1 tonight, thanks fans').length, 0);
});
test('only recent matching posts become candidates', () => {
  const media = [
    { caption: 'Open tryouts Dec 5', timestamp: '2026-11-10T00:00:00+0000', permalink: 'https://www.instagram.com/p/a/' },
    { caption: 'Tryouts', timestamp: '2026-06-01T00:00:00+0000', permalink: 'https://www.instagram.com/p/old/' },
    { caption: 'Match day', timestamp: '2026-11-15T00:00:00+0000', permalink: 'https://www.instagram.com/p/b/' },
  ];
  const out = candidates(club, media, now);
  assert.deepEqual(out.map(c => c.permalink), ['https://www.instagram.com/p/a/']);
  assert.equal(out[0].club, 'River Miami FC');
});
test('handles are validated and no account metrics are requested', () => {
  assert.ok(validHandle('bocajrs_miami_f.c_'));
  assert.ok(!validHandle('bad handle}{'));
  assert.doesNotMatch(discoveryFields('x'), /followers|media_count|like_count|comments/);
  for (const c of JSON.parse(readFileSync('config/club-instagram-handles.json', 'utf8')).clubs) assert.ok(validHandle(c.handle), c.handle);
});
test('league posts surface club handles and youth tryouts are flagged', () => {
  assert.deepEqual(mentions('Congrats @RiverMiamiFC and @bocajrs_miami_f.c_. on the win! email a@b.com'), ['rivermiamifc', 'bocajrs_miami_f.c_']);
  assert.ok(youth('Academy tryouts for U12-U17, born 2010-2014'));
  assert.ok(!youth('Open tryouts for our first team, 18 and older'));
});

import { nameMatches } from '../server/instagram-opening-radar.mjs';
test('an unconfirmed handle is used only when the account names the club (display name or bio, never the username)', () => {
  assert.equal(nameMatches('Dade County FC', 'Dade County FC', ''), true);
  assert.equal(nameMatches('Hodler Miami FC', 'Hodler Miami', ''), true);
  assert.equal(nameMatches('Hodler Miami FC', 'Hodler FC', 'Doral'), false, 'missing Miami');
  assert.equal(nameMatches('117 FC Academy', '117 FC', 'Academy in Miami'), true);
  assert.equal(nameMatches('Plantation FC', 'Plantation Fútbol Club', ''), true);
  assert.equal(nameMatches('ASA Primera', 'Some bakery', 'Fresh bread daily'), false);
  assert.equal(nameMatches('United Stars', 'United Stars FC Miami', ''), true);
  assert.equal(nameMatches('FC', 'FC', ''), false, 'no distinctive words, never matches');
  assert.equal(nameMatches('Florida Island United', 'FIU Panthers', 'Florida International'), false);
  assert.equal(nameMatches('Empire SC', '', ''), false, 'an empty profile never matches');
});

test('club feed: latest adult posts as links with short excerpts, tagged from the club\'s own words', async () => {
  const { clubFeed } = await import('../server/instagram-opening-radar.mjs');
  const now = new Date('2026-12-07T12:00:00Z');
  const media = [
    { permalink: 'https://www.instagram.com/p/a/', timestamp: '2026-12-06T10:00:00+0000', caption: 'MATCHDAY vs River Miami FC, 8 PM #upsl #miami' },
    { permalink: 'https://www.instagram.com/p/b/', timestamp: '2026-12-05T10:00:00+0000', caption: 'Open tryouts this Saturday for our first team' },
    { permalink: 'https://www.instagram.com/p/c/', timestamp: '2026-12-04T10:00:00+0000', caption: 'U-14 boys tryouts' },
    { permalink: 'https://www.instagram.com/p/d/', timestamp: '2026-12-03T10:00:00+0000', caption: 'x'.repeat(300) },
    { permalink: 'https://www.instagram.com/p/e/', timestamp: '2026-09-01T10:00:00+0000', caption: 'old news' },
    { permalink: 'https://evil.example/p/f/', timestamp: '2026-12-06T11:00:00+0000', caption: 'not instagram' },
  ];
  const feed = clubFeed(media, now);
  assert.deepEqual(feed.map(p => p.permalink), ['https://www.instagram.com/p/a/', 'https://www.instagram.com/p/b/', 'https://www.instagram.com/p/d/']);
  assert.equal(feed[0].kind, 'match'); assert.equal(feed[1].kind, 'tryout'); assert.equal(feed[2].kind, 'post');
  assert.equal(feed[0].excerpt, 'MATCHDAY vs River Miami FC, 8 PM');
  assert.ok(feed[2].excerpt.length <= 141 && feed[2].excerpt.endsWith('…'));
});

test('club feed: no posts about minors, no emoji-only posts, match only with a real match signal', async () => {
  const { clubFeed } = await import('../server/instagram-opening-radar.mjs');
  const now = new Date('2026-12-07T12:00:00Z'), at = d => `2026-12-0${d}T10:00:00+0000`, url = id => `https://www.instagram.com/p/${id}/`;
  const feed = clubFeed([
    { permalink: url('a'), timestamp: at(6), caption: 'Donato, a 17-year-old midfielder, is on trial abroad' },
    { permalink: url('b'), timestamp: at(6), caption: '🥇' },
    { permalink: url('c'), timestamp: at(5), caption: 'Great players aren’t made on game day. Hard work every session.' },
    { permalink: url('d'), timestamp: at(4), caption: 'FULLTIME Miami United FC 3 - 1 Miami FC U20. Season closed with a win' },
    { permalink: url('e'), timestamp: at(3), caption: 'Little feet, big dreams at our Saturday school' },
  ], now);
  assert.deepEqual(feed.map(p => [p.permalink.split('/')[4], p.kind]), [['c', 'post'], ['d', 'match']]);
});

test('club feed captions drop tagged usernames, links and spacer dots but keep scores and sentences', async () => {
  const { cleanCaption } = await import('../server/instagram-opening-radar.mjs');
  assert.equal(cleanCaption('2 ⚽️ = Perfect Comeback 🙌 . . _juanmunera . . vinny11610 📸 #upsl'), '2 ⚽️ = Perfect Comeback 🙌 📸');
  assert.equal(cleanCaption('Thank you, best_quality_concrete , for believing @club.x'), 'Thank you, for believing');
  assert.equal(cleanCaption('Caímos 3-4 en penales. Kickoff 8pm vs U20.'), 'Caímos 3-4 en penales. Kickoff 8pm vs U20.');
  assert.equal(cleanCaption('youtube.com/miamisportingtv'), '');
});
