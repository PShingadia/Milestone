/* A stand-in for the Leaflet map library, used only by the tests.
   The tests check the app's logic and screens, not the map drawing, so every map call is accepted and does nothing.
   A few calls return real values where the app reads them (zoom level, centre, DOM containers). setView moves a
   small model of the view (about a phone screen at street zoom) and counts each move in window.__mapMoves, so the
   battery tests can see how often Follow me moves the map. */
(function () {
  const VIEW = {lat: 51.3, lng: -0.75};
  window.__mapMoves = 0;
  const bounds = (dLat, dLng) => ({
    pad: f => bounds(dLat * (1 + 2 * f), dLng * (1 + 2 * f)),
    contains: ll => {
      const lat = ll.lat ?? ll[0],
        lng = ll.lng ?? ll[1];
      return Math.abs(lat - VIEW.lat) <= dLat && Math.abs(lng - VIEW.lng) <= dLng;
    }
  });
  const stub = () => {
    const f = function () {
      return p;
    };
    const p = new Proxy(f, {
      get(t, k) {
        if (k === Symbol.toPrimitive) return () => 0;
        if (k === 'then') return undefined; // not a promise
        if (k === 'getZoom') return () => 12;
        if (k === 'getContainer') return () => document.createElement('div');
        if (k === 'create')
          return (tag, cls, parent) => {
            const e = document.createElement(tag);
            e.className = cls || '';
            if (parent && parent.appendChild) parent.appendChild(e);
            return e;
          };
        if (k === 'getCenter') return () => ({lat: VIEW.lat, lng: VIEW.lng});
        if (k === 'getBounds') return () => bounds(0.011, 0.0086);
        if (k === 'setView')
          return ll => {
            VIEW.lat = ll.lat ?? ll[0];
            VIEW.lng = ll.lng ?? ll[1];
            window.__mapMoves++;
            return p;
          };
        if (k === 'length') return 0;
        return stub();
      },
      apply() {
        return stub();
      }
    });
    return p;
  };
  window.L = stub();
})();
