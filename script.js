(function () {
  'use strict';

  /* ---------- Caesar cipher core ---------- */
  var ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  // Shifts letters by `shift` (can be negative). Keeps case, spaces, punctuation and numbers.
  function caesar(text, shift) {
    var s = ((shift % 26) + 26) % 26;
    return text.replace(/[A-Za-z]/g, function (ch) {
      var base = ch <= 'Z' ? 65 : 97;
      return String.fromCharCode(((ch.charCodeAt(0) - base + s) % 26) + base);
    });
  }
  function encrypt(text, shift) { return caesar(text, shift); }
  function decrypt(text, shift) { return caesar(text, -shift); }

  /* ---------- Challenge messages ---------- */
  var MESSAGES = {
    easy: [
      'HELLO WORLD', 'OPEN SESAME', 'SECRET KEY', 'GOOD LUCK', 'MAGIC WORDS',
      'TOP SECRET', 'FOLLOW ME', 'HIDDEN TREASURE', 'BLUE MOON', 'CODE BREAKER'
    ],
    medium: [
      'THE TREASURE IS BURIED UNDER THE OLD OAK TREE',
      'MEET ME AT THE LIBRARY AFTER SCHOOL TODAY',
      'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
      'EVERY GREAT PUZZLE STARTS WITH A SMALL CLUE',
      'THE MOON SHINES BRIGHTEST WHEN THE NIGHT IS QUIET',
      'BRING YOUR LANTERN AND FOLLOW THE WINDING PATH',
      'A GOOD CODEBREAKER IS PATIENT AND CURIOUS'
    ],
    hard: [
      'Meet me at 9:30 by the old clock tower, and bring the map!',
      "Don't tell anyone: the key is hidden in book #42.",
      'Agent Rose, the package arrives on 12/05 at 7:15 PM sharp.',
      'Cipher Quest rocks! Can you solve all 25 shifts? (Yes, you can.)',
      'Password: Moonlight-2024; use it before midnight, okay?',
      'The garden gate opens at dawn; knock 3 times, then wait.'
    ]
  };
  var MAX_SHIFT = { easy: 5, medium: 13, hard: 25 };
  var BADGE_GOAL = 5;

  /* ---------- State & storage ---------- */
  var STORAGE_KEY = 'cipherQuestProgress';
  var DEFAULT_STATE = { score: 0, completed: 0, correct: 0, streak: 0, sound: false };
  var state = loadState();

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      var data = JSON.parse(raw);
      var out = clone(DEFAULT_STATE);
      Object.keys(out).forEach(function (k) {
        if (k === 'sound') out[k] = data[k] === true;
        else if (typeof data[k] === 'number' && isFinite(data[k]) && data[k] >= 0) out[k] = Math.floor(data[k]);
      });
      return out;
    } catch (e) {
      return clone(DEFAULT_STATE);
    }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- DOM helpers ---------- */
  function $(id) { return document.getElementById(id); }
  var views = ['home', 'decode', 'encode', 'practice'];

  function showView(name) {
    views.forEach(function (v) { $('view-' + v).hidden = v !== name; });
    window.scrollTo(0, 0);
    if (name === 'decode' && !challenge) newChallenge();
    if (name === 'decode') $('answer').focus();
    if (name === 'practice') updatePractice();
  }

  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------- Sound (off by default) ---------- */
  var audioCtx = null;
  function tone(freq, start, dur) {
    if (!state.sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      var t0 = audioCtx.currentTime + start;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    } catch (e) { /* audio not available */ }
  }
  function playSuccess() { tone(523, 0, 0.18); tone(659, 0.15, 0.18); tone(784, 0.3, 0.3); }
  function playMiss() { tone(262, 0, 0.25); }

  function renderSound() {
    var b = $('soundToggle');
    b.textContent = state.sound ? '🔊 Sound on' : '🔇 Sound off';
    b.setAttribute('aria-pressed', String(state.sound));
  }

  /* ---------- Stats ---------- */
  function renderStats() {
    $('statScore').textContent = state.score;
    $('statCompleted').textContent = state.completed;
    $('statCorrect').textContent = state.correct;
    $('statStreak').textContent = state.streak;
    $('badgeBox').hidden = state.completed < BADGE_GOAL;

    var done = Math.min(state.completed, BADGE_GOAL);
    $('progressFill').style.width = (done / BADGE_GOAL * 100) + '%';
    var bar = $('progressBar');
    bar.setAttribute('aria-valuenow', String(done));
    $('progressText').textContent = state.completed >= BADGE_GOAL
      ? 'Badge unlocked: Junior Codebreaker! Keep going to grow your score.'
      : done + ' of ' + BADGE_GOAL + ' challenges solved to earn the Junior Codebreaker badge.';
  }

  /* ---------- Decode mode ---------- */
  var challenge = null;
  var kbDecode = null;
  var lastMessage = '';

  function currentDifficulty() {
    return document.querySelector('input[name="difficulty"]:checked').value;
  }
  function places(n) { return n + (n === 1 ? ' place' : ' places'); }
  function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

  function normalize(s) { return s.trim().replace(/\s+/g, ' ').toUpperCase(); }

  function openNote() {
    var n = $('note');
    n.classList.remove('opening');
    void n.offsetWidth; // restart the animation
    n.classList.add('opening');
  }

  function newChallenge() {
    var diff = currentDifficulty();
    var pool = MESSAGES[diff];
    var plain;
    do { plain = pool[randInt(0, pool.length - 1)]; } while (plain === lastMessage && pool.length > 1);
    lastMessage = plain;
    var shift = randInt(1, MAX_SHIFT[diff]);
    challenge = {
      plain: plain,
      shift: shift,
      encrypted: encrypt(plain, shift),
      solved: false,
      hints: 0,
      hadWrong: false
    };
    $('cipherText').textContent = challenge.encrypted;
    $('shiftKey').textContent = shift;
    $('answer').value = '';
    $('answer').disabled = false;
    kbDecode.setEnabled(true);
    kbDecode.showExtra(diff === 'hard');
    $('submitBtn').disabled = false;
    $('hintBtn').disabled = false;
    setFeedback('', '');
    $('hintBox').hidden = true;
    $('hintBox').textContent = '';
    openNote();
    $('answer').focus();
  }

  function setFeedback(msg, kind) {
    var f = $('feedback');
    f.textContent = msg;
    f.className = 'feedback' + (kind ? ' ' + kind : '');
  }

  function submitAnswer() {
    if (!challenge || challenge.solved) return;
    var raw = $('answer').value;
    if (!raw.trim()) { setFeedback('Type your decoded message first, then press Submit Answer.', 'info'); return; }

    var guess = normalize(raw);
    var target = normalize(challenge.plain);

    if (guess === target) {
      var points = challenge.hints > 0 ? 5 : 10;
      challenge.solved = true;
      state.score += points;
      state.completed += 1;
      if (challenge.hints === 0) state.correct += 1;
      state.streak += 1;
      saveState();
      var wasBadge = state.completed === BADGE_GOAL;
      renderStats();
      $('answer').disabled = true;
      kbDecode.setEnabled(false);
      $('submitBtn').disabled = true;
      $('hintBtn').disabled = true;
      setFeedback('Correct. +' + points + ' points' + (challenge.hints > 0 ? ' (hint used)' : '') + '.', 'ok');
      playSuccess();
      if (wasBadge) toast('Badge unlocked: Junior Codebreaker');
      return;
    }

    if (!challenge.hadWrong) { challenge.hadWrong = true; state.streak = 0; saveState(); renderStats(); }
    playMiss();

    if (guess === normalize(challenge.encrypted)) {
      setFeedback('That is still the secret message. Move each letter back ' + places(challenge.shift) + '.', 'bad');
      return;
    }
    var g = guess.split(' ');
    var t = target.split(' ');
    if (g.length !== t.length) {
      setFeedback('Not quite. The message has ' + t.length + ' word' + (t.length === 1 ? '' : 's') + ' and your answer has ' + g.length + '. Try again!', 'bad');
      return;
    }
    var matches = 0;
    for (var i = 0; i < t.length; i++) if (g[i] === t[i]) matches++;
    if (matches > 0) {
      setFeedback('Close! ' + matches + ' of ' + t.length + ' words are right. Check the others and try again.', 'bad');
    } else {
      setFeedback('Not quite. Shift every letter back ' + places(challenge.shift) + ' (A is before B). Need a nudge? Try the Hint button.', 'bad');
    }
  }

  function giveHint() {
    if (!challenge || challenge.solved) return;
    var box = $('hintBox');
    if (challenge.hints >= 2) {
      box.textContent = 'No more hints for this one. You can do it!';
      box.hidden = false;
      return;
    }
    challenge.hints += 1;
    if (challenge.hints === 1) {
      var firstEnc = (challenge.encrypted.match(/[A-Za-z]/) || ['A'])[0];
      var firstPlain = decrypt(firstEnc, challenge.shift);
      box.textContent = 'Hint 1: Move every letter back ' + places(challenge.shift) + ' in the alphabet. For example, the first letter "' +
        firstEnc.toUpperCase() + '" becomes "' + firstPlain.toUpperCase() + '". (Hints reduce this challenge to 5 points.)';
    } else {
      box.textContent = 'Hint 2: The first word of the message is "' + challenge.plain.split(' ')[0] + '".';
    }
    box.hidden = false;
  }

  /* ---------- Encode mode ---------- */
  var encOutputText = '';

  function encMode() { return document.querySelector('input[name="encMode"]:checked').value; }

  function updateEncLabels() {
    var enc = encMode() === 'encode';
    $('encInputLabel').textContent = enc ? 'Original message' : 'Encrypted message to decode';
    $('encBtn').textContent = enc ? 'Encode' : 'Decode';
    $('encOutLabel').textContent = enc ? 'Encrypted message' : 'Decoded message';
    $('encInput').placeholder = enc ? 'HELLO WORLD' : 'KHOOR ZRUOG';
  }

  function runEncode() {
    var text = $('encInput').value;
    if (!text.trim()) {
      toast('Type a message first.');
      $('encInput').focus();
      return;
    }
    var k = parseInt($('encShift').value, 10);
    encOutputText = encMode() === 'encode' ? encrypt(text, k) : decrypt(text, k);
    $('encOutput').textContent = encOutputText;
    $('copyBtn').disabled = false;
  }

  function resetEncode() {
    $('encInput').value = '';
    $('encShift').value = '3';
    document.querySelector('input[name="encMode"][value="encode"]').checked = true;
    encOutputText = '';
    $('encOutput').textContent = 'Your result will appear here.';
    $('copyBtn').disabled = true;
    updateEncLabels();
    $('encInput').focus();
  }

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  /* ---------- Practice mode ---------- */
  function buildAlphabet() {
    var wrap = $('alphabet');
    wrap.innerHTML = '';
    for (var i = 0; i < 26; i++) {
      var d = document.createElement('div');
      d.className = 'pair';
      d.dataset.letter = ALPHABET[i];
      var o = document.createElement('span');
      o.className = 'o';
      o.textContent = ALPHABET[i];
      var a = document.createElement('span');
      a.className = 'arrow';
      a.textContent = '↓';
      a.setAttribute('aria-hidden', 'true');
      var s = document.createElement('span');
      s.className = 's';
      d.appendChild(o);
      d.appendChild(a);
      d.appendChild(s);
      wrap.appendChild(d);
    }
  }

  function updatePractice() {
    var k = parseInt($('prShift').value, 10);
    var text = $('prInput').value;
    $('prShiftVal').textContent = k;
    $('prEnc').textContent = encrypt(text, k);
    $('prDec').textContent = decrypt(text, k);

    var used = {};
    text.toUpperCase().split('').forEach(function (c) { if (/[A-Z]/.test(c)) used[c] = true; });
    var pairs = $('alphabet').children;
    for (var i = 0; i < pairs.length; i++) {
      var letter = pairs[i].dataset.letter;
      var shifted = encrypt(letter, k);
      pairs[i].querySelector('.s').textContent = shifted;
      pairs[i].classList.toggle('used', !!used[letter]);
      pairs[i].title = letter + ' becomes ' + shifted;
    }
    $('alphaOrig').textContent = ALPHABET;
    $('alphaEnc').textContent = encrypt(ALPHABET, k);
  }

  /* ---------- Restart ---------- */
  function restartGame() {
    if (!window.confirm('Restart the game? Your score, streak and badge will be reset.')) return;
    var sound = state.sound;
    state = clone(DEFAULT_STATE);
    state.sound = sound;
    saveState();
    renderStats();
    challenge = null;
    if (!$('view-decode').hidden) newChallenge();
    showView('home');
    toast('Game restarted. Good luck, codebreaker!');
  }

  /* ---------- On-screen keyboard ---------- */
  var EXTRA_KEYS = '0123456789.,!?\':;-#()/&"'.split('');

  function buildKeyboard(id, target, opts) {
    var box = $(id);
    box.innerHTML = '';
    var touched = false;
    var upper = true;
    var letterBtns = [];
    var allBtns = [];

    target.addEventListener('focus', function () { touched = true; });
    // keep focus in the text field when a key is clicked
    box.addEventListener('mousedown', function (e) { e.preventDefault(); });

    function fire() { target.dispatchEvent(new Event('input', { bubbles: true })); }
    function prep() {
      if (!touched) { var n = target.value.length; target.setSelectionRange(n, n); touched = true; }
    }
    function insert(t) {
      if (target.disabled) return;
      prep();
      target.setRangeText(t, target.selectionStart, target.selectionEnd, 'end');
      fire();
    }
    function back() {
      if (target.disabled) return;
      prep();
      var s = target.selectionStart, e = target.selectionEnd;
      if (s === e) { if (s === 0) return; s -= 1; }
      target.setRangeText('', s, e, 'end');
      fire();
    }
    function mk(label, cls, aria, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'key ' + cls;
      b.textContent = label;
      if (aria) b.setAttribute('aria-label', aria);
      b.addEventListener('click', fn);
      allBtns.push(b);
      return b;
    }

    var letters = document.createElement('div');
    letters.className = 'kb-grid';
    ALPHABET.split('').forEach(function (L) {
      var b = mk(L, 'key-letter', 'Letter ' + L, function () { insert(b.textContent); });
      letterBtns.push(b);
      letters.appendChild(b);
    });

    var extra = document.createElement('div');
    extra.className = 'kb-grid';
    EXTRA_KEYS.forEach(function (c) {
      extra.appendChild(mk(c, 'key-extra', 'Character ' + c, function () { insert(c); }));
    });

    var controls = document.createElement('div');
    controls.className = 'kb-controls';
    controls.appendChild(mk('Space', 'key-space', 'Space', function () { insert(' '); }));
    controls.appendChild(mk('⌫ Delete', 'key-act', 'Backspace', back));
    controls.appendChild(mk('Clear', 'key-act', 'Clear all', function () {
      if (target.disabled) return;
      target.value = '';
      touched = true;
      fire();
    }));
    if (opts && opts.caseToggle) {
      var caseBtn = mk('Aa', 'key-act', 'Toggle upper and lower case', function () {
        upper = !upper;
        letterBtns.forEach(function (b, i) { b.textContent = upper ? ALPHABET[i] : ALPHABET[i].toLowerCase(); });
        caseBtn.setAttribute('aria-pressed', String(!upper));
      });
      caseBtn.setAttribute('aria-pressed', 'false');
      controls.appendChild(caseBtn);
    }

    box.appendChild(letters);
    box.appendChild(extra);
    box.appendChild(controls);

    return {
      setEnabled: function (on) { allBtns.forEach(function (b) { b.disabled = !on; }); },
      showExtra: function (on) { extra.hidden = !on; }
    };
  }

  /* ---------- Setup ---------- */
  function init() {
    // shift selector 1-25
    var sel = $('encShift');
    for (var i = 1; i <= 25; i++) {
      var opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = String(i);
      sel.appendChild(opt);
    }
    sel.value = '3';

    kbDecode = buildKeyboard('kbDecode', $('answer'), { caseToggle: false });
    kbDecode.showExtra(false);
    buildKeyboard('kbEncode', $('encInput'), { caseToggle: true });
    buildKeyboard('kbPractice', $('prInput'), { caseToggle: true });

    buildAlphabet();
    renderStats();
    renderSound();
    updateEncLabels();

    document.querySelectorAll('[data-start]').forEach(function (b) {
      b.addEventListener('click', function () { showView(b.getAttribute('data-start')); });
    });
    document.querySelectorAll('[data-back]').forEach(function (b) {
      b.addEventListener('click', function () { showView('home'); });
    });

    $('soundToggle').addEventListener('click', function () {
      state.sound = !state.sound;
      saveState();
      renderSound();
      if (state.sound) tone(660, 0, 0.15);
    });
    $('restartBtn').addEventListener('click', restartGame);

    // decode
    $('submitBtn').addEventListener('click', submitAnswer);
    $('hintBtn').addEventListener('click', giveHint);
    $('newBtn').addEventListener('click', newChallenge);
    $('answer').addEventListener('keydown', function (e) { if (e.key === 'Enter') submitAnswer(); });
    document.querySelectorAll('input[name="difficulty"]').forEach(function (r) {
      r.addEventListener('change', newChallenge);
    });

    // encode
    $('encBtn').addEventListener('click', runEncode);
    $('encReset').addEventListener('click', resetEncode);
    $('copyBtn').addEventListener('click', function () {
      if (!encOutputText) return;
      copyText(encOutputText).then(function (ok) { toast(ok ? 'Copied to clipboard!' : 'Copy failed. Select the text and copy it manually.'); });
    });
    document.querySelectorAll('input[name="encMode"]').forEach(function (r) {
      r.addEventListener('change', updateEncLabels);
    });

    // practice
    $('prInput').addEventListener('input', updatePractice);
    $('prShift').addEventListener('input', updatePractice);
    updatePractice();
  }

  init();
})();