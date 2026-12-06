/* milestone · errors.js: catches anything that breaks on the phone and reports it.
   Loaded before the app's other scripts. Problems are kept on the phone (last 30) and, once you're signed in,
   saved to your Supabase account (collection "errors") so they can be reviewed. View them in Momentum › ⚙ › App problems. */
(function () {
  'use strict';
  var APP = 'milestone',
    KEY = APP + '-errors',
    VERSION = '2026-11-30';
  var seen = {},
    sent = 0,
    queue = [],
    sender = null;
  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '[]');
    } catch (e) {
      return [];
    }
  }
  function save(a) {
    try {
      localStorage.setItem(KEY, JSON.stringify(a.slice(-30)));
    } catch (e) {}
  }
  function where() {
    try {
      var v = document.querySelector('[aria-pressed=true][id^=v], nav .active, .tab.active');
      return (location.hash || '') + (v ? ' ' + (v.textContent || '').trim().slice(0, 20) : '');
    } catch (e) {
      return '';
    }
  }
  function record(msg, src, stack) {
    msg = String(msg || 'Unknown error').slice(0, 300);
    if (/ResizeObserver loop|Script error\.?$/.test(msg)) return; // harmless browser noise
    var k = msg + '|' + src;
    if (seen[k] || sent >= 20) return;
    seen[k] = 1;
    sent++;
    var r = {
      id: APP + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      app: APP,
      version: VERSION,
      at: new Date().toISOString(),
      message: msg,
      source: String(src || '')
        .replace(location.origin, '')
        .slice(0, 160),
      stack: String(stack || '')
        .replace(new RegExp(location.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')
        .slice(0, 800),
      page: where(),
      online: navigator.onLine,
      standalone: !!(window.navigator.standalone || matchMedia('(display-mode: standalone)').matches),
      device: navigator.userAgent.replace(/Mozilla\/5\.0 |\(KHTML, like Gecko\) /g, '').slice(0, 140)
    };
    var a = load();
    a.push(r);
    save(a);
    queue.push(r);
    flush();
  }
  function flush() {
    if (!sender || !queue.length) return;
    var batch = queue.splice(0);
    Promise.resolve()
      .then(function () {
        return sender(batch);
      })
      .catch(function () {
        queue = batch.concat(queue).slice(-20);
      });
  }
  window.addEventListener('error', function (e) {
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) return; // missing image etc.
    record(
      e.message || (e.error && e.error.message),
      (e.filename || '') + ':' + (e.lineno || 0) + ':' + (e.colno || 0),
      e.error && e.error.stack
    );
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason || {};
    if (r && r.name === 'AbortError') return;
    record('Unhandled: ' + (r.message || String(r)), '', r.stack);
  });
  window.ErrorLog = {
    report: function (msg, err) {
      record(msg + (err && err.message ? ': ' + err.message : ''), '', err && err.stack);
    },
    list: load,
    clear: function () {
      save([]);
    },
    setSender: function (fn) {
      sender = fn;
      flush();
      setInterval(() => {
        if (!document.hidden) flush(); // sent when the app is showing, not in the background
      }, 60000);
    }
  };
})();
