/* Milestone · fold.js: every section below Plan your trip folds
   down to a one-line summary so the sheet stays short. Tap the header to open or close.
   Summaries are read from what each section has drawn, so the renderers don't need to know about folding.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const FOLD = {
  state: {},
  open: {check: false, poi: false, home: false, saved: false, ai: false, wx: false, route: true, trip: true, stay: true}
};
try {
  Object.assign(FOLD.open, JSON.parse(localStorage.getItem('milestone-fold') || '{}'));
} catch (e) {}
FOLD.open.ai = false; // Ask Claude always starts folded: it opens when you tap it
const foldTxt = q => {
  const e = typeof q === 'string' ? $(q) : q;
  return e ? e.textContent.trim() : '';
};
const FOLDSUM = {
  check() {
    const n = document.querySelectorAll('#checkCard .cklist li:not(.ok)').length,
      pv = [...document.querySelectorAll('#checkCard .surfleg span')].find(s => /tarmac/i.test(s.textContent));
    if (!$('#checkCard .cklist')) return 'Surface, road safety, weather and what to take';
    return (
      (n ? `${n} thing${n === 1 ? '' : 's'} to watch` : 'Nothing to worry about') +
      (pv ? ` · ${foldTxt(pv.querySelector('b'))} tarmac` : '')
    );
  },
  poi() {
    const add = $('#poiAdded');
    if (add && !add.hidden) {
      const n = [...add.querySelectorAll('.sinfo>b')].map(b => b.textContent.replace('★', '').trim());
      if (n.length) return '★ ' + n.join(', ') + ' · on your route';
    }
    const st = $('#stopSec');
    if (st && !st.hidden) {
      const b = $('#stopCard .item.first b'),
        bd = $('#stopCard .item.first .badge2');
      if (b) {
        const o = foldTxt(bd);
        return (
          '★ ' +
          foldTxt(b) +
          (/^open/i.test(o) ? ' · open when you arrive' : /^closed/i.test(o) ? ' · closed when you arrive' : '')
        );
      }
    }
    return 'Add a pub or café on the way';
  },
  home() {
    const from = $('#homeCard .leg b'),
      fare = $('#homeCard .fare'),
      bus = $('#busSec .item.first b');
    return (
      [
        from ? 'Train from ' + foldTxt(from) : '',
        bus ? 'bus ' + foldTxt(bus).replace(/^.*: /, '') : '',
        fare ? 'taxi ' + foldTxt(fare) : ''
      ]
        .filter(Boolean)
        .map((s, i) => (i ? s : s[0].toUpperCase() + s.slice(1)))
        .filter(Boolean)
        .join(' · ') || 'Trains, buses and taxis from where you finish'
    );
  },
  wx() {
    const b = $('#wxCard .wxnow b');
    if (!b) return 'Next 12 hours, the next 4 days and the driest time to go';
    const cond = ((b.nextSibling && b.nextSibling.textContent) || '').trim(),
      dry = $('#wxCard .wxtip b');
    return foldTxt(b) + (cond ? ' ' + cond : '') + (dry ? ' · driest ' + foldTxt(dry) : '');
  },
  ai() {
    return 'Tap to plan or change a route just by asking';
  },
  route() {
    const st = [...document.querySelectorAll('#stats .stat b')].map(b =>
      b.textContent
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^([\d.,]+)(mi|ft)$/, '$1 $2')
    );
    return st.length
      ? [foldTxt('#resTitle'), ...st.filter(x => x && x !== '–')].filter(Boolean).join(' · ')
      : 'Distance, climbing and time · send it to Komoot or follow it';
  },
  trip() {
    const live = $('#tripCard .tnums');
    if ($('#tripCard .tprog') && live)
      return foldTxt(live.children[0]) + ' done · ' + foldTxt(live.children[1]) + ' to go';
    const ds = [...document.querySelectorAll('#tripCard .daysplit span')];
    if (ds.length)
      return ds
        .slice(0, 2)
        .map(
          s =>
            foldTxt(s.querySelector('b')) +
            ' ' +
            foldTxt(s)
              .replace(foldTxt(s.querySelector('b')), '')
              .trim()
              .toLowerCase()
        )
        .join(' · ');
    const n = document.querySelectorAll('#tripCard .trow.stop').length,
      t = $('#tripCard .tnums b');
    return t
      ? foldTxt(t) + ' mi' + (n ? ` · ${n} stop${n === 1 ? '' : 's'}` : '')
      : 'Start, stops and finish with distances · updates as you go';
  },
  stay() {
    const y = $('#stayCard .stayyours .sinfo>b');
    if (y) return '🛏 ' + foldTxt(y) + ' tonight';
    const n = document.querySelectorAll('#stayCard .stayrow').length;
    return n
      ? `Pick where to stay · ${n} place${n === 1 ? '' : 's'} nearby`
      : 'Pubs with rooms, B&Bs and hotels at the end of Day 1';
  },
  saved() {
    const n = document.querySelectorAll('#savedList > *').length;
    return n ? `${n} route${n === 1 ? '' : 's'} kept to do again` : 'Routes you’ve kept to do again';
  }
};
/* Opens or closes a section; save remembers the choice. */
function foldSet(k, open, save) {
  const c = FOLD.state[k];
  if (!c) return;
  FOLD.open[k] = open;
  c.card.classList.toggle('folded', !open);
  c.head.setAttribute('aria-expanded', String(open));
  c.body.hidden = !open;
  if (save)
    try {
      localStorage.setItem('milestone-fold', JSON.stringify(FOLD.open));
    } catch (e) {}
}
function foldOpen(k) {
  foldSet(k, true, false);
}
/* Refreshes the one-line summary shown when a section is folded. */
function foldSum(k) {
  const c = FOLD.state[k];
  if (!c) return;
  const s = FOLDSUM[k]();
  if (c.sum.textContent !== s) c.sum.textContent = s;
}
[
  ['wx', '#wxSec'],
  ['route', '#resCard'],
  ['trip', '#tripSec'],
  ['stay', '#staySec'],
  ['check', '#checkSec'],
  ['poi', '#poiSec'],
  ['home', '#homeSec'],
  ['saved', '#savedSec'],
  ['ai', '#aiSec']
].forEach(([k, sel]) => {
  const card = $(sel + ' .card'),
    head = card && card.querySelector('.sechead');
  if (!head) return;
  const body = document.createElement('div');
  body.className = 'foldbody';
  while (head.nextSibling) body.appendChild(head.nextSibling);
  card.appendChild(body);
  card.classList.add('fold');
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.setAttribute('aria-controls', (body.id = sel.slice(1) + 'Body'));
  head.insertAdjacentHTML(
    'beforeend',
    '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'
  );
  const sum = head.querySelector('.secdesc');
  FOLD.state[k] = {card, head, body, sum};
  const tog = () => foldSet(k, !FOLD.open[k], true);
  head.addEventListener('click', tog);
  head.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      tog();
    }
  });
  let q = 0;
  new MutationObserver(() => {
    if (!q)
      q = requestAnimationFrame(() => {
        q = 0;
        foldSum(k);
      });
  }).observe(body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['hidden'],
    characterData: true
  });
  foldSet(k, !!FOLD.open[k], false);
  foldSum(k);
});
