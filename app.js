// Everything here lives in browser memory only. No cookies, no localStorage. Text only.
(() => {
  const $ = (id) => document.getElementById(id);
  const socket = io(window.CHAT_URL || undefined, { transports: ['polling', 'websocket'] }); // CHAT_URL is set only on the GitHub copy
  const state = {
    mode: 'seek', identity: 'anon', cpref: 'any', cgender: 'any',
    inChat: false, 
    onDuty: false,                   // true while this browser is a counselor on duty
    counselorsOnDuty: 0, counselorsFree: 0,
  };
  const MASK = '[xxxxxxx]';

  const screens = ['start', 'wait', 'chat', 'ended'];
  function show(name) {
    screens.forEach((s) => $('screen-' + s).classList.toggle('hidden', s !== name));
  }
  const goHome = () => show('start');

  const IDENTITY_HELP = {
    anon: 'Your counselor will not know who you are. Names, places and contacts are blacked out.',
    known: 'Your counselor sees your name, and any contact you add. Your messages are not blacked out. Nothing is saved.',
  };
  const known = () => state.identity === 'known';
  function applyChoices() {
    $('panel-seek').classList.toggle('hidden', state.mode !== 'seek');
    $('panel-join').classList.toggle('hidden', state.mode !== 'join');
    for (const id of ['age-block', 'seek-counselor', 'start-error']) $(id).classList.toggle('hidden', state.mode === 'join');
    $('known-fields').classList.toggle('hidden', !known());
    $('identity-help').textContent = IDENTITY_HELP[state.identity];
    refreshEnter();
  }

  // ---------- start screen ----------
  function refreshEnter() {
    // The button works only while a counselor is on duty, and the page says what it is waiting for.
    const why = !socket.connected ? 'Connecting. Please wait a moment.'
      : state.counselorsOnDuty === 0 ? 'You can connect only when a counselor is on duty, and none is on duty right now. Please try again a little later. If you need help now, a helpline is open any time.'
      : known() && !$('k-name').value.trim() ? 'Type your name above, or choose Anonymous.'
      : !$('age').checked ? 'Tick the box to confirm you are 18 or older.' : '';
    $('seek-counselor').disabled = !!why;
    $('seek-why').textContent = why;
    $('c-go').disabled = !(socket.connected && $('c-code').value.trim() && $('c-ok').checked);
  }
  function setConn(ok) {
    $('conn').classList.toggle('hidden', ok);
    $('again').disabled = !ok;
    refreshEnter();
  }
  document.querySelectorAll('.choices').forEach((group) => {
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      state[group.dataset.group] = b.dataset.value;
      group.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      refreshEnter();
    });
  });
  document.querySelectorAll('.choices').forEach((g) => g.addEventListener('click', applyChoices));
  $('k-name').addEventListener('input', refreshEnter);
  $('age').addEventListener('change', refreshEnter);
  $('c-code').addEventListener('input', refreshEnter);
  $('c-ok').addEventListener('change', refreshEnter);

  function waitScreen(text, showHelp) {
    $('wait-text').textContent = text;
    $('wait-help').classList.toggle('hidden', !showHelp);
    show('wait');
  }

  function seekCounselor() {
    $('start-error').textContent = '';
    socket.emit('seek_counselor', { pref: state.cpref, known: known(), name: $('k-name').value, contact: $('k-contact').value }, (res) => {
      if (res && res.ok) return waitScreen('Waiting for a counselor. Counselors volunteer their time, so this can take a few minutes.', true);
      show('start');
      $('start-error').textContent = (res && res.error) || 'Could not connect. Try again.';
    });
  }
  $('seek-counselor').addEventListener('click', seekCounselor);

  // ---------- counselor duty ----------
  function goOnDuty() {
    $('c-error').textContent = '';
    socket.emit('counselor_on', { number: $('c-code').value.trim(), gender: state.cgender }, (res) => {
      if (res && res.ok) { state.onDuty = true; return dutyWait(); }
      $('c-error').textContent = (res && res.error) || 'Could not go on duty. Try again.';
    });
  }
  function dutyWait() {
    waitScreen('You are on duty. Waiting for someone who asked for a counselor. Thank you for being here.', false);
    $('cancel').textContent = 'Go off duty';
  }
  $('c-go').addEventListener('click', goOnDuty);

  $('again').addEventListener('click', () => {
    resetChat();
    if (state.onDuty) { socket.emit('counselor_ready'); return dutyWait(); }
    seekCounselor();
  });
  $('home').addEventListener('click', () => {
    resetChat();
    if (state.onDuty) { leaveDuty(); }
    goHome();
  });
  $('cancel').addEventListener('click', () => {
    if (state.onDuty) { leaveDuty(); return goHome(); }
    socket.emit('leave_queue');
    goHome();
  });
  function leaveDuty() {
    socket.emit('counselor_off');
    state.onDuty = false;
    $('cancel').textContent = 'Cancel';
    $('c-error').textContent = '';
  }

  // ---------- chat helpers ----------
  const log = $('log');

  function resetChat() {
    log.replaceChildren(); // wipe every message from the page
    $('text').value = '';
    $('typing').classList.add('hidden');
    $('report-modal').classList.add('hidden');
    state.inChat = false;
  }

  function scrollDown() { log.scrollTop = log.scrollHeight; }

  function addSystem(text) {
    const d = document.createElement('div');
    d.className = 'msg system';
    d.textContent = text;
    log.appendChild(d);
    scrollDown();
  }

  // Gentle, private nudge (runs only in the sender's browser, nothing is sent or stored).
  // English, Swahili and a few Luganda phrases. Add phrases in your community's languages to
  // EXTRA_CRISIS_PHRASES (lowercase), ideally with native speakers.
  const EXTRA_CRISIS_PHRASES = [];
  const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const CRISIS = new RegExp('\\b(?:' + [
    'suicid\\w*', 'kill (?:myself|me)', 'end (?:my life|it all)', 'want to die',
    "(?:don'?t|do not) want to (?:live|be here|exist)", 'better off dead', 'take my (?:own )?life',
    'self[- ]?harm', 'hurt myself', 'nataka kufa', 'nataka kujiua', 'najiua', 'sitaki kuishi', 'njagala (?:o)?kufa',
  ].concat(EXTRA_CRISIS_PHRASES.map(escapeRe)).join('|') + ')\\b', 'i');
  function addSupportNote() {
    const d = document.createElement('div');
    d.className = 'msg system';
    d.appendChild(document.createTextNode('What you feel matters. If you are thinking about ending your life, please also reach someone trained to listen. '));
    const a = document.createElement('a');
    a.href = '/help.html'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Find a helpline';
    a.className = 'notelink';
    d.appendChild(a);
    log.appendChild(d);
    scrollDown();
  }

  // Build text with textContent only (never innerHTML) and draw redactions as solid bars.
  function addMessage(text, mine) {
    const d = document.createElement('div');
    // In a counselor chat, a seeker sees the other side labelled as the counselor.
    const fromCounselor = !mine && !state.onDuty;
    d.className = 'msg ' + (mine ? 'mine' : 'theirs') + (fromCounselor ? ' counselor' : '');
    text.split(MASK).forEach((part, i, arr) => {
      d.appendChild(document.createTextNode(part));
      if (i < arr.length - 1) {
        const r = document.createElement('span');
        r.className = 'redacted';
        r.textContent = MASK;
        r.setAttribute('aria-label', 'redacted');
        d.appendChild(r);
      }
    });
    log.appendChild(d);
    scrollDown();
  }

  function endScreen(text) {
    resetChat();
    $('ended-text').textContent = text;
    if (state.onDuty) {
      $('again').textContent = 'I am ready for the next person';
      $('home').textContent = 'Go off duty';
    } else {
      $('again').textContent = 'Talk to a counselor again';
      $('home').textContent = 'Change my answers';
    }
    show('ended');
  }

  // ---------- sending ----------
  let typingTimer = null;
  $('text').addEventListener('input', () => {
    socket.emit('typing', true);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => socket.emit('typing', false), 1500);
  });
  $('composer').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('text').value.trim();
    if (!v || !state.inChat) return;
    socket.emit('message', v);
    if (!state.onDuty && CRISIS.test(v)) addSupportNote();
    socket.emit('typing', false);
    $('text').value = '';
  });
  $('skip').addEventListener('click', () => {
    socket.emit('skip');
    if (state.onDuty) return endScreen('You ended the chat. Nothing was kept. Take a moment if you need one.');
    endScreen('The chat has ended. Nothing was kept.');
  });

  $('followup').addEventListener('click', () => socket.emit('followup'));

  // ---------- reporting: choose a reason, the chat ends ----------
  $('report').addEventListener('click', () => $('report-modal').classList.remove('hidden'));
  $('report-cancel').addEventListener('click', () => $('report-modal').classList.add('hidden'));
  document.querySelectorAll('[data-reason]').forEach((b) => {
    b.addEventListener('click', () => {
      socket.emit('report', b.getAttribute('data-reason'));
      endScreen('Reported and disconnected. Thank you. Nothing was kept.');
    });
  });

  // ---------- socket events ----------
  socket.on('connect', () => setConn(true));
  socket.on('connect_error', () => setConn(false));
  socket.on('online', (n) => { $('online').textContent = n; });
  socket.on('counselors', (c) => {
    state.counselorsOnDuty = c.onDuty;
    state.counselorsFree = c.free;
    $('counselor-status').textContent = c.onDuty === 0
      ? 'No counselor is on duty right now. Helplines are always open.'
      : c.free > 0 ? 'A counselor is on duty and ready now.' : 'Counselors are on duty but busy. You can wait.';
    refreshEnter();
  });
  socket.on('waiting', () => {});
  socket.on('counselor_gone', () => {
    show('start');
    $('start-error').textContent = 'The counselors who were on duty have gone off duty. You can find a helpline below, or try again later.';
  });
  socket.on('matched', (info) => {
    resetChat();
    state.inChat = true;
    const c = (info && info.client) || {};
    $('status').textContent = !state.onDuty ? 'Connected to a counselor'
      : 'Client: ' + (c.known ? c.name : 'anonymous');
    $('followup').classList.toggle('hidden', !state.onDuty);
    show('chat');
    if (state.onDuty) {
      addSystem(c.known
        ? 'This client chose to be known as ' + c.name + (c.contact ? '. Follow-up contact: ' + c.contact : '. They left no contact') + '. Keep it confidential.'
        : 'This client chose to stay anonymous. Do not ask for names, phone numbers or places.');
      addSystem('If they may be in danger, share a helpline from the Help page. This chat is not emergency care.');
    } else {
      addSystem('You are connected to a volunteer counselor. ' + (c.known ? 'They can see your name.' : 'They do not know who you are.') + ' This is not emergency care. If you are in danger, call a helpline now.');
    }
    $('text').focus();
  });
  socket.on('message', (t) => { $('typing').classList.add('hidden'); addMessage(t, false); });
  socket.on('message_sent', (t) => addMessage(t, true));
  socket.on('message_blocked', () => addSystem('That message was not sent. Sexual messages are not delivered in this chat.'));
  socket.on('typing', (on) => $('typing').classList.toggle('hidden', !on));
  socket.on('rate_limited', () => addSystem('Slow down a little.'));
  socket.on('safety_end', (why) => {
    endScreen(why === 'minor'
      ? 'This space is for adults aged 18 and over, so the chat was ended. If you are under 18 and need someone to talk to, you can call Sauti 116 (free in Uganda) or find a helpline below. You matter.'
      : 'The chat was ended because of repeated sexual messages.');
  });
  socket.on('partner_left', (why) => {
    endScreen(why === 'reported' ? 'The chat was ended. Nothing was kept.'
      : why === 'safety' ? 'The chat was ended for safety. Nothing was kept.'
      : 'They left. Nothing was kept.');
  });
  socket.on('disconnect', () => {
    setConn(false);
    if (state.onDuty) {
      state.onDuty = false;
      $('cancel').textContent = 'Cancel';
      resetChat();
      goHome();
      $('c-error').textContent = 'Your connection dropped, so you are off duty. Enter your number again to continue.';
      return;
    }
    endScreen('The room restarted or your connection dropped. Nothing was kept. You can reconnect in a moment.');
  });

  applyMode();
  setConn(socket.connected);
})();
