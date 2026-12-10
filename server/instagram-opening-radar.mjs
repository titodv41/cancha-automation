// Pure helpers for the Instagram opening radar (report only): find recent public posts from club accounts that look
// like a tryout or a call for players. Nothing here publishes, comments or messages anyone.
const SIGNALS = [
  /\btry\s?-?outs?\b/i, /\bopen\s+(trials?|tryouts?|practice|talent)\b/i, /\btalent\s+id\b/i, /\bid\s+camp\b/i, /\bcombine\b/i,
  /\blooking\s+for\s+(players?|a\s+(keeper|goalkeeper|striker|defender|midfielder|winger))\b/i, /\bplayers?\s+wanted\b/i, /\brecruit(ing|ment)\b/i,
  /\bpruebas?\b/i, /\bconvocatoria\b/i, /\bbuscamos\s+(jugador|arquer|portero)/i, /\bse\s+buscan?\s+jugador/i, /\bvisorias?\b/i, /\btryout\b/i,
];
// Youth programs are not adult openings; they are flagged so they are never listed in the adults-only app.
const YOUTH = /\b(u-?(?:[4-9]|1[0-8])\b|born\s+(?:in\s+)?20(?:0[89]|1\d)|20(?:0[89]|1\d)\s*-\s*20(?:0\d|1\d)|ages?\s+\d{1,2}\s*(?:-|to)\s*1[0-7]\b|boys|girls|ecnl|mls\s+next|academy\s+tryouts?)/i;
const HANDLE = /^[a-z0-9._]{1,30}$/;
export const validHandle = h => typeof h === 'string' && HANDLE.test(h);
export function signals(caption = '') { return SIGNALS.filter(r => r.test(caption)).map(r => caption.match(r)[0].toLowerCase()); }
export const youth = (caption = '') => YOUTH.test(caption);
export function mentions(caption = '') {
  return [...new Set([...String(caption).matchAll(/(?:^|[^\w.])@([a-z0-9._]{2,30})/gi)].map(m => m[1].toLowerCase().replace(/\.+$/, '')).filter(validHandle))];
}
// Only recent posts count: an old tryout post is not an opening.
export function candidates(club, media = [], now = new Date(), maxAgeDays = 60) {
  const cutoff = now.getTime() - maxAgeDays * 864e5;
  return media.filter(m => m?.permalink && Date.parse(m.timestamp) >= cutoff).map(m => ({ club: club.club, handle: club.handle,
    permalink: m.permalink, postedAt: m.timestamp, matched: signals(m.caption), youth: youth(m.caption), caption: String(m.caption || '').slice(0, 1500) }))
    .filter(c => c.matched.length);
}
// Business discovery field list: profile name/bio (to confirm it is a soccer club), captions, dates and links.
// No follower counts or other account metrics.
export const discoveryFields = handle => `business_discovery.username(${handle}){username,name,biography,media.limit(30){caption,timestamp,permalink}}`;
// Unconfirmed handles (Nov 24): a handle we could not confirm by search is only used when the account's own display
// name or bio (never the username, which is the guess itself) contains every distinctive word of the club's name.
const GENERIC = new Set(['fc', 'sc', 'cf', 'club', 'futbol', 'football', 'soccer', 'the', 'de', 'del', 'team', 'first', 'esp', 'ii']);
export function nameMatches(club = '', ...texts) {
  const words = String(club).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w && !GENERIC.has(w));
  if (!words.length) return false;
  const hay = texts.join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
  return words.every(w => hay.includes(w));
}
// Club feed (Dec 7): the latest public posts of each confirmed club account, shown on the club's page in the Cancha
// app as a short excerpt with a link to the post. No images are copied; youth-program posts are left out (adults-only
// app); a post is tagged 'match' or 'tryout' only from the club's own words.
const MATCH = /\b(match\s?day|full\s?-?time|final\s+score|vs\.?|final\s+del\s+partido|resultado\s+final)\b|🆚|\b\d{1,2}\s*[-–]\s*\d{1,2}\b|\d\uFE0F?\u20E3\s*[-–]\s*\d\uFE0F?\u20E3/i;
// Posts about minors or kids' programs stay out of the adults-only app, even from clubs with an adult first team.
const MINORS = /\b(1[0-7]|[5-9])[- ]?(year|yr)s?[- ]old\b|\blittle\s+(feet|ones|stars)\b|\bkids?\b|\bni[ñn][oa]s\b|\bpeque[ñn]/i;
// Excerpt text: no hashtags, @mentions, bare usernames or links (tagged players, photographers, sponsors' handles), and no
// '. .' spacer lines. A bare username is a lowercase token with a letter plus a digit, '_', '.' or '/' (vinny11610, soto.iso).
export function cleanCaption(caption = '') {
  return String(caption || '').replace(/#[\p{L}\p{N}_]+/gu, '').replace(/@[\w.]+/g, '')
    .split(/\s+/).filter(w => { const t = w.replace(/[.,!?:;]+$/, ''); return !/^(?=[a-z0-9_./:-]*[a-z])(?=.*[\d_./])[a-z0-9_./:-]+$/.test(t) || /^\d{1,2}(am|pm)$/.test(t); }).join(' ')
    .replace(/(^|\s)[.·•](?=\s|$)/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/([,.!?])[,.]+/g, '$1').replace(/\s+/g, ' ').trim();
}
export function clubFeed(media = [], now = new Date(), maxAgeDays = 45, limit = 3) {
  const cutoff = now.getTime() - maxAgeDays * 864e5;
  return media.filter(m => m?.permalink && /^https:\/\/www\.instagram\.com\//.test(m.permalink) && Date.parse(m.timestamp) >= cutoff && !youth(m.caption) && !MINORS.test(m.caption || ''))
    .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
    .map(m => {
      const text = cleanCaption(m.caption);
      return { permalink: m.permalink, postedAt: m.timestamp, kind: signals(m.caption).length ? 'tryout' : MATCH.test(m.caption || '') ? 'match' : 'post',
        excerpt: text.length > 140 ? text.slice(0, 139).replace(/\s+\S*$/, '') + '…' : text };
    })
    // A post needs some words to be worth showing (not just an emoji).
    .filter(p => (p.excerpt.match(/\p{L}/gu) || []).length >= 12).slice(0, limit);
}
