// Front door. Wakes the chat server first, and sends people to the chat only once it is awake,
// so nobody ever sees the hosting company's loading page.
(function () {
  var base = (window.CHAT_URL || '').replace(/\/$/, '');
  if (!base) return;
  var readyAt = 0, polling = false, startedAt = Date.now(), target = null, overlay = null;
  var FRESH_MS = 4 * 60 * 1000;          // the server sleeps after about 15 quiet minutes
  var GIVE_UP_MS = 120 * 1000;           // if it never answers clearly, let the visitor go anyway

  var links = document.querySelectorAll('a[data-chat]');
  for (var i = 0; i < links.length; i++) links[i].href = base + links[i].getAttribute('data-chat');

  function check() {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    return fetch(base + '/healthz', { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.text(); })
      .then(function (t) { clearTimeout(timer); return t.trim() === 'ok'; })
      .catch(function () { clearTimeout(timer); return false; });
  }

  function go() { if (target) window.location.href = target; }

  function poll() {
    if (polling) return;
    polling = true;
    (function again() {
      check().then(function (ok) {
        if (ok) { readyAt = Date.now(); polling = false; if (overlay && target) go(); return; }
        if (overlay && target && Date.now() - startedAt > GIVE_UP_MS) { polling = false; go(); return; }
        setTimeout(again, 3000);
      });
    })();
  }

  function showOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.setAttribute('role', 'status');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(15,15,20,.92);color:#fff;text-align:center;font:18px/1.5 system-ui,sans-serif';
    overlay.innerHTML = '<div style="max-width:420px"><h2 style="margin:0 0 12px;font-size:24px">Getting the counselor room ready</h2>' +
      '<p style="margin:0 0 12px">The room rests when nobody is using it, so this can take up to a minute. You will go in automatically. Please keep this page open.</p>' +
      '<p style="margin:0 0 18px;font-size:16px;opacity:.85">If you need help right now, do not wait. <a href="help.html" style="color:#fff;text-decoration:underline">Find a helpline</a>.</p>' +
      '<button type="button" id="wake-cancel" style="font:inherit;padding:8px 18px;border-radius:999px;border:1px solid #fff;background:transparent;color:#fff;cursor:pointer">Cancel</button></div>';
    document.body.appendChild(overlay);
    document.getElementById('wake-cancel').onclick = function () { document.body.removeChild(overlay); overlay = null; target = null; };
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[data-chat]') : null;
    if (!a) return;
    if (Date.now() - readyAt < FRESH_MS) return;      // awake a moment ago: just go
    e.preventDefault();
    target = a.href; startedAt = Date.now(); showOverlay(); poll();
  });

  poll();  // start waking it the moment the page opens
})();
