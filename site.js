// Front door. Wakes the chat server quietly while the visitor reads, so the chat is ready sooner.
// The chat page itself lives here too, so visitors never see the hosting company's loading page.
(function () {
  var base = (window.CHAT_URL || '').replace(/\/$/, '');
  if (!base) return;
  fetch(base + '/healthz', { cache: 'no-store', mode: 'no-cors' }).catch(function () {});
})();
