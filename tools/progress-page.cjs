// The wiki's Game Progress Route (raw/Game_Progress_Route.html) as sections: [{ name, nth, lines }].
// A section is what stands between one <h3> of the route and the next; nth counts headings of the same name
// ("Liurnia of the Lakes West" stands twice). Lines are the page's paragraphs and list items as plain text.
const fs = require('node:fs');
const plain = s => s.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<\/(p|li|h\d|div|tr)>|<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;|’/g, "'").replace(/&quot;/g, '"').replace(/[ \t\r]+/g, ' ');
function progressPage(file) {
  const h = fs.readFileSync(file, 'utf8'), from = h.search(/<h2[^>]*>\s*(?:<[^>]+>\s*)*Elden Ring Game Progress Route/), to = h.indexOf('Popular Wikis', from);
  if (from < 0 || to < 0) throw Error(file + ': the route part of the page was not found');
  const heads = [...h.slice(from, to).matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map(m => ({ at: from + m.index, name: plain(m[1]).replace(/\s+/g, ' ').trim() })), seen = {};
  return heads.map((x, k) => ({ name: x.name, nth: seen[x.name] = (seen[x.name] || 0) + 1, lines: plain(h.slice(x.at, k + 1 < heads.length ? heads[k + 1].at : to)).split('\n').map(l => l.trim()).filter(Boolean).slice(1) }));
}
const sentencesOf = l => l.split(/(?<=[.!?])\s+/);
module.exports = { progressPage, sentencesOf };
