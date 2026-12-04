/* Milestone · phone.js: Phone feel: swipe to delete, keep the screen on, the pull-up panel.
   The app's scripts share one global scope; load order is set in index.html. */
'use strict';
/* ---- swipe a row left to reveal Delete ---- */
{
  let cur = null,
    x0 = 0,
    y0 = 0,
    dx = 0,
    mode = '',
    openEl = null,
    moved = false;
  const SWof = el => {
    const a = el && el.querySelector('.swipe-del');
    return a ? a.offsetWidth : 96;
  };
  const setX = (el, x, anim) => {
    const e = el.querySelector('.swipe-row');
    e.style.transition = anim ? 'transform .2s ease' : 'none';
    e.style.transform = x ? `translateX(${x}px)` : '';
    el.classList.toggle('open', x < 0);
  };
  const closeOpen = ex => {
    if (openEl && openEl !== ex) {
      setX(openEl, 0, true);
      openEl = null;
    }
  };
  document.addEventListener(
    'touchstart',
    e => {
      const s = e.target.closest('.swipe');
      if (!s || e.target.closest('.swipe-del')) return;
      cur = s;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      dx = 0;
      mode = '';
      moved = false;
      closeOpen(s);
    },
    {passive: true}
  );
  document.addEventListener(
    'touchmove',
    e => {
      if (!cur) return;
      const tx = e.touches[0].clientX - x0,
        ty = e.touches[0].clientY - y0;
      if (!mode) {
        if (Math.abs(tx) > 8 && Math.abs(tx) > Math.abs(ty) * 1.3) mode = 'h';
        else if (Math.abs(ty) > 8) mode = 'v';
      }
      if (mode !== 'h') return;
      e.preventDefault();
      moved = true;
      const SW = SWof(cur),
        base = cur === openEl ? -SW : 0;
      dx = Math.max(-SW * 1.3, Math.min(0, base + tx));
      setX(cur, dx, false);
    },
    {passive: false}
  );
  document.addEventListener('touchend', () => {
    if (!cur) return;
    const SW = SWof(cur);
    if (mode === 'h') {
      if (dx < -SW / 2) {
        setX(cur, -SW, true);
        openEl = cur;
      } else {
        setX(cur, 0, true);
        if (openEl === cur) openEl = null;
      }
    }
    const c = cur;
    cur = null;
    if (moved) {
      c.dataset.justSwiped = '1';
      setTimeout(() => delete c.dataset.justSwiped, 350);
    }
  });
  document.addEventListener(
    'click',
    e => {
      if (openEl && !e.target.closest('.swipe.open .swipe-del')) {
        const was = openEl;
        closeOpen();
        if (e.target.closest('.swipe') === was) {
          e.stopPropagation();
          e.preventDefault();
        }
      }
    },
    true
  );
  window.__swipe = {
    open: el => {
      closeOpen(el);
      setX(el, -SWof(el), true);
      openEl = el;
    }
  };
}

/* ---- keep the screen on while Follow me is running ---- */
let WAKE = null;
async function wakeOn() {
  try {
    if ('wakeLock' in navigator && !WAKE) {
      WAKE = await navigator.wakeLock.request('screen');
      WAKE.addEventListener('release', () => {
        WAKE = null;
      });
    }
  } catch (e) {}
}
function wakeOff() {
  try {
    if (WAKE) WAKE.release();
  } catch (e) {}
  WAKE = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && followId != null) wakeOn();
});

/* ---- phones: full-screen map with a pull-up panel ---- */
const SHEET = {on: false, state: 'peek', y: 0}; // opens lowered: map clear, panel pulled up when wanted
function sheetGeom() {
  const side = $('.side'),
    H = side.offsetHeight,
    vh = innerHeight;
  return {H, full: 0, mid: Math.max(0, H - Math.round(vh * 0.52)), peek: Math.max(0, H - 230)};
}
/* Moves the bottom sheet to 'peek', 'mid' or 'full'. */
function sheetTo(st, anim = true) {
  if (!SHEET.on) return;
  const g = sheetGeom(),
    side = $('.side');
  SHEET.state = st;
  SHEET.y = g[st];
  side.style.transition = anim ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none';
  side.style.transform = `translateY(${SHEET.y}px)`;
  side.classList.toggle('sheet-full', st === 'full');
  document.documentElement.style.setProperty('--sheetVis', g.H - SHEET.y + 'px');
  /* only a full panel scrolls: remember your place when it lowers, and go back there when it's full again */
  if (st !== 'full') {
    if (side.scrollTop > 0) SHEET.keep = side.scrollTop;
    side.scrollTop = 0;
  } else if (SHEET.keep) {
    const y = SHEET.keep;
    SHEET.keep = 0;
    requestAnimationFrame(() => (side.scrollTop = y));
  }
}
/* Sets up the draggable bottom sheet on phones. */
function sheetSetup() {
  const mob = matchMedia('(max-width:860px)').matches;
  SHEET.on = mob;
  document.body.classList.toggle('sheet-mode', mob);
  const dk = $('#dock');
  if (dk) {
    if (mob && dk.parentElement !== document.body) document.body.appendChild(dk);
    else if (!mob && dk.parentElement === document.body) {
      const n = $('.side > p.note:last-of-type');
      $('.side').insertBefore(dk, n && n.parentElement === $('.side') ? n : null);
    }
  }
  const top = $('.top');
  document.documentElement.style.setProperty('--toph', (top ? top.offsetHeight : 64) + 'px');
  if (mob) sheetTo(SHEET.state, false);
  else {
    const side = $('.side');
    side.style.transform = '';
    document.documentElement.style.removeProperty('--sheetVis');
  }
  setTimeout(() => {
    try {
      map.invalidateSize();
    } catch (e) {}
  }, 50);
}
addEventListener('resize', () => sheetSetup());
/* keep the map (and its search bar) below the header, whatever height the header ends up (fonts, notch, text size) */
function topH() {
  const t = $('.top');
  if (t) document.documentElement.style.setProperty('--toph', t.getBoundingClientRect().height + 'px');
}
try {
  new ResizeObserver(topH).observe($('.top'));
} catch (e) {}
if (document.fonts && document.fonts.ready)
  document.fonts.ready.then(() => {
    topH();
    if (SHEET.on) sheetTo(SHEET.state, false);
  });
addEventListener('load', topH);
{
  const side = $('.side');
  let y0 = 0,
    x0 = 0,
    base = 0,
    mode = '',
    t0 = 0,
    lastY = 0;
  side.addEventListener(
    'touchstart',
    e => {
      SHEET.touchAt = Date.now() + 1e9;
      if (!SHEET.on) return;
      y0 = lastY = e.touches[0].clientY;
      x0 = e.touches[0].clientX;
      base = SHEET.y;
      mode = '';
      t0 = Date.now();
    },
    {passive: true}
  );
  side.addEventListener(
    'touchmove',
    e => {
      if (!SHEET.on) return;
      const y = e.touches[0].clientY,
        dy = y - y0,
        dxx = e.touches[0].clientX - x0;
      if (!mode) {
        if (Math.abs(dy) < 6 && Math.abs(dxx) < 6) return;
        if (Math.abs(dxx) > Math.abs(dy)) mode = 'x';
        else if (e.target.closest('.sheet-grab')) mode = 'sheet';
        else if (SHEET.state !== 'full') mode = 'sheet';
        else if (side.scrollTop <= 0 && dy > 0) mode = 'sheet';
        else mode = 'scroll';
      }
      if (mode !== 'sheet') return;
      e.preventDefault();
      lastY = y;
      const g = sheetGeom();
      SHEET.y = Math.max(0, Math.min(g.H - 90, base + dy));
      side.style.transition = 'none';
      side.style.transform = `translateY(${SHEET.y}px)`;
    },
    {passive: false}
  );
  side.addEventListener('touchend', () => {
    SHEET.touchAt = Date.now() + 900;
    if (!SHEET.on || mode !== 'sheet') return;
    const g = sheetGeom(),
      v = (lastY - y0) / Math.max(1, Date.now() - t0);
    const order = ['full', 'mid', 'peek'];
    let st = order.reduce((b, k) => (Math.abs(g[k] - SHEET.y) < Math.abs(g[b] - SHEET.y) ? k : b), 'mid');
    if (v > 0.5) st = order[Math.min(2, order.indexOf(SHEET.state) + 1)];
    else if (v < -0.5) st = order[Math.max(0, order.indexOf(SHEET.state) - 1)];
    if (SHEET.state === 'peek' && v > 0.4 && last && last.data) {
      mapMode(true);
      return;
    }
    sheetTo(st);
  });
  $('.sheet-grab').addEventListener('click', () =>
    sheetTo(SHEET.state === 'full' ? 'mid' : SHEET.state === 'mid' ? 'full' : 'mid')
  );
  side.addEventListener(
    'scroll',
    () => {
      if (!SHEET.on) return;
      const y = side.scrollTop,
        user = Date.now() < (SHEET.touchAt || 0);
      if (user && y > SHEET.lastS + 10 && y > 80) document.body.classList.add('dock-hide');
      else if (y < SHEET.lastS - 10 || y < 40) dockShow();
      if (side.scrollTop + side.clientHeight >= side.scrollHeight - 40) dockShow();
      SHEET.lastS = y;
    },
    {passive: true}
  );
  SHEET.lastS = 0;
}
// existing "scroll to the map / to a section" calls become panel moves on phones
{
  const orig = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) {
    if (SHEET.on) {
      if (this.id === 'map' || this.closest('.mapwrap')) {
        sheetTo('peek');
        return;
      }
      if (this.closest('.side')) {
        SHEET.keep = 0;
        if (SHEET.state !== 'full') sheetTo('full');
        const el = this;
        return setTimeout(() => orig.call(el, o), 300);
      }
    }
    return orig.call(this, o);
  };
  const os = window.scrollTo.bind(window);
  window.scrollTo = function (a, b) {
    if (SHEET.on) {
      SHEET.keep = 0;
      sheetTo('mid');
      return;
    }
    return os(a, b);
  };
  const fb = L.Map.prototype.fitBounds;
  L.Map.prototype.fitBounds = function (b, o) {
    o = Object.assign({}, o || {});
    if (SHEET.on && SHEET.state !== 'full') {
      const g = sheetGeom(),
        vis = g.H - g[SHEET.state === 'peek' ? 'peek' : 'mid'],
        br = L.point(o.paddingBottomRight || o.padding || [30, 30]);
      o.paddingBottomRight = [br.x, br.y + vis];
      if (!o.paddingTopLeft) o.paddingTopLeft = o.padding || [30, 110];
      delete o.padding;
    }
    return fb.call(this, b, o);
  };
}
/* ---- map only: once a route is planned, the header, panel and button slide away and the whole screen is map.
   Happens when you pan the map, swipe the panel right down, or start the route; "Show plan" brings it all back. ---- */
function mapMode(on) {
  if (!SHEET.on) on = false;
  if (on && !(last && last.data)) return;
  const was = document.body.classList.contains('mapmode');
  if (was === !!on) return;
  document.body.classList.toggle('mapmode', !!on);
  const b = $('#mapBack');
  if (on) {
    const mi = last.km ? (last.km / KM).toFixed(1) + ' mi · ' : '';
    b.lastChild.textContent = GOSTATE === 'going' ? mi + 'Log it when you’re back' : mi + 'Show plan';
    b.hidden = false;
    $('#mapStop').hidden = GOSTATE !== 'going';
    try {
      mapTools(false);
    } catch (e) {}
  } else {
    b.hidden = true;
    $('#mapStop').hidden = true;
    sheetTo('mid');
  }
  setTimeout(() => {
    try {
      map.invalidateSize({pan: false});
    } catch (e) {}
  }, 320);
}
$('#mapBack').addEventListener('click', () => {
  const going = GOSTATE === 'going';
  mapMode(false);
  if (going)
    setTimeout(() => {
      try {
        openDone();
      } catch (e) {}
    }, 300);
});
window.__sheet = {
  to: sheetTo,
  get state() {
    return SHEET.state;
  }
};
sheetSetup();
