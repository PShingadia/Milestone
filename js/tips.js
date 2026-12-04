/* Milestone · tips.js: one-time tips for things that are easy to miss now the app opens clean.
   The first tip not yet seen shows in a small card at the top of the map (Plan) or of the panel (Activity);
   "Got it" puts it away for good, and seen tips are remembered on the phone. Add a tip by adding a line to TIPS.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
const TIPS_KEY = 'milestone-tips';
const TIPS = {
  plan: [
    {id: 'tools', text: 'Your location, map layers and zoom are tucked under the button at the top right.'},
    {id: 'sheet', text: 'Drag the panel up to plan your trip, or tap Choose a start.'}
  ],
  act: [{id: 'activity', text: 'Activity keeps the walks and rides you’ve done. Tap Done it after a trip to log it here.'}]
};
const tipsSeen = () => {
  try {
    return JSON.parse(localStorage.getItem(TIPS_KEY)) || {};
  } catch (e) {
    return {};
  }
};
/* Shows the first unseen tip for the view you're on (Plan or Activity), or hides the card. */
function tipsShow() {
  let bar = $('#tipBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'tipBar';
    bar.className = 'tipbar';
    bar.setAttribute('role', 'status');
    document.body.appendChild(bar);
  }
  const seen = tipsSeen(),
    tip = TIPS[document.body.classList.contains('v-act') ? 'act' : 'plan'].find(t => !seen[t.id]);
  bar.hidden = !tip;
  if (!tip) return;
  bar.dataset.tip = tip.id;
  bar.innerHTML = `<p>${esc(tip.text)}</p><button type="button" data-tip-ok>Got it</button>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#vPlan, #vAct')) return setTimeout(tipsShow, 0);
  if (!e.target.closest('#tipBar [data-tip-ok]')) return;
  const s = tipsSeen();
  s[$('#tipBar').dataset.tip] = 1;
  try {
    localStorage.setItem(TIPS_KEY, JSON.stringify(s));
  } catch (err) {}
  tipsShow();
});
setTimeout(tipsShow, 600);
