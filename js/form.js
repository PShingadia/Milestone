/* Milestone · form.js: Plan your trip: the choices, their hints, and saving and restoring them.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const tripHints = {
  round: 'A loop that brings you back to where you started.',
  half: 'Go out half the distance, then come back the same way.',
  full: 'Go the whole distance one way, then get a train, bus or taxi home.',
  to: 'Go to a place you choose. The distance is however far it is.'
};
const PRE = [3, 5, 10, 15, 20, 30, 50];
$('#presets').innerHTML = PRE.map(n => `<button type="button" data-m="${n}">${n} mi</button>`).join('');
function setMiles(m) {
  m = clamp(Math.round(+m || 1), 1, 150);
  $('#miles').value = m;
  $('#milesR').value = Math.min(100, m);
  summary();
  save();
}
const diffHints = {
  any: 'No preference: just the best match for distance.',
  easy: 'Flattest route I can find.',
  mod: 'Some hills, nothing too steep for long.',
  hard: 'Hilliest route I can find for the distance.'
};
/* the start cleared with ×, kept (and saved) so choosing a new start after clearing still counts as a new outing */
let START_GONE = null;
/* Nights on To a place, one way, two days: a night on the way (Day 2 carries on to the destination). The other
   nights are worked out by the trip model (src/trip.ts) and chosen in Your trip (src/itinerary.ts). */
const STAYWAYON = () => Planner.nightOnWay();
/* Refreshes the Plan card after any change: the start prompt, what shows for the choices made and the two
   one-line summaries (Planner.ui in src/setup.ts), and saves the options. */
function summary() {
  startUi();
  $('#psum').classList.toggle('need', !start);
  Planner.ui();
}
/* Keeps the Plan form consistent after any option changes: shows or hides blocks, updates hints and the summary, saves. */
function syncUI() {
  // a café or pub asked for by Ask Claude goes halfway unless the route ends somewhere else (see #askStops)
  if (val('trip') !== 'full') for (const n of ['cafeWhere', 'pubWhere']) setRadio(n, 'half');
  summary();
  const t = val('trip');
  $('#tripHint').textContent = tripHints[t];
  const d = val('diff'),
    b = BANDS[val('act')][d];
  $('#diffHint').textContent =
    diffHints[d] +
    (d !== 'any'
      ? ` Aiming for ${d === 'hard' ? 'over ' + b[0] : d === 'easy' ? 'under ' + b[1] : b[0] + '–' + b[1]} ft of climbing per mile.`
      : '');
  $('#retBox').hidden = t !== 'full';
  const TO = t === 'to';
  $('#leaveHint').textContent = TO
    ? 'Used for your arrival time' + (val('toback') === 'one' ? ' and trains home.' : '.')
    : 'Used for pub and café opening times, the weather for your hours and sunset' +
      (val('trip') === 'full' ? ', and train times home.' : '.');
  $('#toBlk').hidden = !TO;
  $('#distBlk').hidden = TO;
  // To a place: roughly how far it is goes where the miles would be (Planner.ui in src/setup.ts)
  $('#distToBlk').hidden = !TO;
  $('#diffBlk').hidden = TO;
  $('#dirBlk').hidden = TO;
  $('#styleHint').textContent =
    val('tostyle') === 'scenic'
      ? 'Up to about a third longer, to use paths, tracks and quiet lanes.'
      : 'The best walking or cycling way there, not just the shortest.';
  $('#backHint').textContent =
    val('toback') === 'back'
      ? 'Comes back a different way where it can.'
      : 'Ends there, with trains, buses and taxis home.';
  save();
}
function save() {
  try {
    localStorage.setItem(
      'milestone',
      JSON.stringify({
        dest: typeof DEST !== 'undefined' ? DEST : null,
        gone: START_GONE,
        tostyle: val('tostyle'),
        toback: val('toback'),
        leave2: $('#leave2In').value,
        stayWay: typeof STAYWAY !== 'undefined' ? STAYWAY : null,
        act: val('act'),
        trip: val('trip'),
        ret: val('ret'),
        diff: val('diff'),
        country: $('#country').checked,
        miles: $('#miles').value,
        start,
        label: $('#startIn').value
      })
    );
  } catch (e) {}
  try {
    btnUi();
  } catch (e) {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem('milestone') || 'null');
    if (!s) return;
    if (s.gone) START_GONE = s.gone;
    if (s.country) $('#country').checked = true;
    if (s.dest)
      setTimeout(() => {
        try {
          setDest(s.dest);
        } catch (e) {}
      }, 0);
    // saved before two-day trips moved to src/setup.ts: "stay" meant there and back, "stay one way" one way
    if (/^stay/.test(s.toback || '')) s.toback = s.toback === 'stay' ? 'back' : 'one';
    for (const n of ['act', 'trip', 'ret', 'diff', 'tostyle', 'toback']) {
      const el = document.querySelector(`input[name=${n}][value="${s[n]}"]`);
      if (el) el.checked = true;
    }
    if (s.stayWay) STAYWAY = s.stayWay;
    if (s.leave2) $('#leave2In').value = s.leave2;
    if (s.miles) setMiles(s.miles);
    else if ('miles' in s) $('#miles').value = '';
    if (s.start) setStart(s.start, s.label);
  } catch (e) {}
}
function fmtTime(h) {
  const m = Math.round((h * 60) / 5) * 5;
  return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
}


/* More options: everything beyond start and distance. Folded, it lists what's set so nothing applies unseen. */
function moreOpen(open) {
  $('#moreBody').hidden = !open;
  $('#moreBtn').setAttribute('aria-expanded', String(open));
  $('#moreBlk').classList.toggle('open', open);
}
$('#moreBtn').addEventListener('click', () => moreOpen($('#moreBody').hidden));
