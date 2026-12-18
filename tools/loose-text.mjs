// Much of the wiki's walkthrough prose is not in <p> or <li> at all: it sits as bare text between the pictures, right
// inside a <div>. wrapLoose() puts every such run of text into a <p data-loose> so the parsers that walk "h2, h3, p, li"
// see it like any other paragraph. A <br> ends a run.
const INLINE = new Set(['a', 'b', 'i', 'em', 'strong', 'span', 'u', 'font', 'small', 'sup', 'sub', 'code', 's']);
export function wrapLoose($, root) {
  let made = 0;
  const boxes = [root.get(0), ...root.find('div').toArray()];
  for (const box of boxes) {
    let run = [];
    const flush = () => {
      const text = run.map(n => $(n).text()).join('').replace(/\s+/g, ' ').trim();
      if (text.length >= 40) { $(run).wrapAll('<p data-loose="1"></p>'); made++; }
      run = [];
    };
    for (const n of [...box.childNodes]) {
      const inline = n.type === 'text' || n.type === 'tag' && INLINE.has(n.name) && !$(n).find('img, div, p, li, table, h2, h3').length;
      if (inline) run.push(n); else if (run.length) flush();
    }
    if (run.length) flush();
  }
  return made;
}
