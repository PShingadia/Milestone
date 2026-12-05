/* Milestone · startup.js: wires up the Plan card’s buttons and inputs, then restores your last choices and draws.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
$('#milesR').addEventListener('input', e => setMiles(e.target.value));
$('#miles').addEventListener('change', e => setMiles(e.target.value));
$('#minus').addEventListener('click', () => setMiles(+$('#miles').value - 1));
$('#plus').addEventListener('click', () => setMiles(+$('#miles').value + 1));
$('#presets').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) setMiles(b.dataset.m);
});
document.querySelectorAll('input[type=radio]').forEach(r => r.addEventListener('change', syncUI));
$('#country').addEventListener('change', () => {
  summary();
  save();
});
$('#leaveIn').addEventListener('change', syncUI);
$('#leave2In').addEventListener('change', syncUI);
$('#leaveNow').addEventListener('click', () => {
  // now means today, straight away
  $('#leaveDay').value = '';
  $('#leaveIn').value = '';
  syncUI();
});
$('#psum').addEventListener('click', () => {
  const c = $('#planCard');
  c.classList.remove('collapsed');
  $('#psum').setAttribute('aria-expanded', 'true');
  c.scrollIntoView({block: 'start', behavior: 'smooth'});
});
$('#goBtn').addEventListener('click', goClick);
$('#newBtn').addEventListener('click', newRoute);
$('#againBtn').addEventListener('click', () => plan({again: true}));
$('#startIn').addEventListener('input', () => btnUi());
$('#gpxBtn').addEventListener('click', gpx);
$('#saveBtn').addEventListener('click', toggleSave);
$('#clrBtn').addEventListener('click', clearAll);
$('#shareBtn').addEventListener('click', shareGpx);
$('#followBtn').addEventListener('click', follow);
{
  const d = new Date(),
    h = d.getHours();
  $('#greet').textContent =
    `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'} · ${d.toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'})}`;
}
setRadio('poi', 'off');
load();
syncUI();
renderSaved();
if ($('#startIn').value) $('#clrBtn').hidden = false;
