/* A stand-in for the Leaflet map library, used only by the tests.
   The tests check the app's logic and screens, not the map drawing, so every map call is accepted and does nothing.
   A few calls return real values where the app reads them (zoom level, centre, DOM containers). */
(function () {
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
        if (k === 'getCenter') return () => ({lat: 51.3, lng: -0.75});
        if (k === 'getBounds') return () => stub();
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
