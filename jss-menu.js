/* Menu keys: arrow keys move between the buttons you can see, Enter or Space presses, Escape goes back.
   Mouse, light gun and touch work as before; controllers use jss-pad.js. Set window.JSS_MENU = { playing: () => bool, back: () => bool }. */
(function () {
  if (window.JSS_MENU_ON) return; window.JSS_MENU_ON = 1;
  function M() { return window.JSS_MENU || window.JSS_PAD || {} }
  function seen(e) {
    if (e.disabled || !e.getClientRects().length) return false; var r = e.getBoundingClientRect(), c = getComputedStyle(e);
    if (r.width < 4 || c.visibility === 'hidden' || c.pointerEvents === 'none') return false;
    var x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) { var s = e.closest('.scroll'); return !!s && s.getClientRects().length > 0 }
    var h = document.elementFromPoint(x, y); return !!h && (e === h || e.contains(h) || h.contains(e));
  }
  function list() { return Array.prototype.filter.call(document.querySelectorAll('button,[role=button],a.btn'), seen) }
  addEventListener('keydown', function (e) {
    var k = e.key; if (e.altKey || e.ctrlKey || e.metaKey || (M().playing && M().playing())) return;
    if (k === 'Escape' && !e.repeat && window.JSS_MENU && JSS_MENU.back && JSS_MENU.back()) { e.preventDefault(); e.stopImmediatePropagation(); return }
    var dx = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, dy = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0; if (!dx && !dy) return;
    var L = list(); if (!L.length) return; e.preventDefault(); var cur = document.activeElement;
    if (L.indexOf(cur) < 0) { (L.filter(function (b) { return b.hasAttribute('data-first') })[0] || L[0]).focus(); return }
    var sc = cur.closest('.scroll'); if (sc && dy && sc.scrollHeight > sc.clientHeight + 4) { sc.scrollTop += dy * 90 }
    var a = cur.getBoundingClientRect(), best = null, bs = 1e9;
    L.forEach(function (b) { if (b === cur) return; var r = b.getBoundingClientRect(), px = r.left + r.width / 2 - a.left - a.width / 2, py = r.top + r.height / 2 - a.top - a.height / 2, al = px * dx + py * dy; if (al <= 4) return;
      /* gap between the two boxes sideways, so a wide button still leads to the one above or below it */
      var off = dx ? Math.max(0, Math.max(a.top, r.top) - Math.min(a.bottom, r.bottom)) : Math.max(0, Math.max(a.left, r.left) - Math.min(a.right, r.right)); if (dx && off > 40) return;
      var s = al + off * 2 + (dx ? Math.abs(py) : Math.abs(px)) * .3; if (s < bs) { bs = s; best = b } });
    if (best) best.focus();
  }, true);
})();
