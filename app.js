(function () {
  'use strict';

  var DATA = window.HYAKUNIN;
  var CARDS = DATA.cards;
  var COLORS = DATA.colors;

  // ---------- ユーティリティ ----------
  function $(sel) { return document.querySelector(sel); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function colorName(id) {
    if (id === 'all') return '全100首';
    for (var i = 0; i < COLORS.length; i++) if (COLORS[i].id === id) return COLORS[i].name;
    return '';
  }

  // ---------- 設定（localStorage） ----------
  // v2: 既定の読み上げ速度を 0.5 に変えたため、v1 の保存値（速度 0.9 など）は引き継がない
  var STORE_KEY = 'hyakunin-isshu-reader-v3';
  var RATE_MIN = 0.2;
  var RATE_MAX = 1.5;
  var PRESETS = {
    beginner: { shimoRepeat: 2, rate: 0.45, interval: 6 },
    normal: { shimoRepeat: 1, rate: 0.6, interval: 3 },
    fast: { shimoRepeat: 1, rate: 0.85, interval: 2 }
  };
  var DEFAULTS = {
    level: 'normal', progress: 'manual', range: 'both',
    rate: 0.6, interval: 3, shimoRepeat: 1, kamiTwice: false,
    joshika: false, karafuda: false, readAuthor: false,
    showAlways: false, showAuthor: false,
    mode: 'official', color: 'ao', freeCount: 17, freeOrder: 'random'
  };
  var settings = loadSettings();

  function loadSettings() {
    var s = {};
    var k;
    for (k in DEFAULTS) s[k] = DEFAULTS[k];
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (k in DEFAULTS) {
        if (raw && typeof raw[k] === typeof DEFAULTS[k]) s[k] = raw[k];
      }
    } catch (e) { /* 保存データが壊れていても既定値で続ける */ }
    s.rate = Math.min(RATE_MAX, Math.max(RATE_MIN, s.rate));
    s.interval = Math.min(15, Math.max(1, s.interval));
    s.shimoRepeat = Math.min(3, Math.max(1, Math.round(s.shimoRepeat)));
    s.freeCount = Math.min(100, Math.max(1, Math.round(s.freeCount)));
    s.level = levelFromValues(s);
    return s;
  }
  // 速度・間隔・下の句の回数が、どのレベルの設定値と同じかで「読み上げレベル」を決める。
  // どれとも同じでなければ「カスタム」。
  function levelFromValues(s) {
    for (var name in PRESETS) {
      var p = PRESETS[name];
      if (Math.abs(s.rate - p.rate) < 0.001 && s.interval === p.interval && s.shimoRepeat === p.shimoRepeat) return name;
    }
    return 'custom';
  }
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* 保存できなくても動かす */ }
  }

  // ---------- 画面切り替え ----------
  var screens = { home: $('#screen-home'), play: $('#screen-play'), end: $('#screen-end') };
  function showScreen(name) {
    for (var k in screens) screens[k].hidden = (k !== name);
    window.scrollTo(0, 0);
  }

  // ---------- トップ画面 ----------
  var colorBox = $('#color-buttons');
  var colorBtns = {};

  function buildColorButtons() {
    COLORS.concat([{ id: 'all', name: '全100首' }]).forEach(function (c) {
      var b = el('button', 'color-btn bg-' + c.id + (c.id === 'ki' ? ' ki' : ''));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.color = c.id;
      b.appendChild(document.createTextNode(c.id === 'all' ? '全100首' : c.name));
      b.appendChild(el('small', '', c.id === 'all' ? '色をまぜる' : '20首'));
      b.addEventListener('click', function () {
        settings.color = c.id;
        saveSettings();
        renderHome();
      });
      colorBox.appendChild(b);
      colorBtns[c.id] = b;
    });
  }

  function renderHome() {
    for (var id in colorBtns) colorBtns[id].setAttribute('aria-checked', String(id === settings.color));
    var radios = document.getElementsByName('mode');
    for (var i = 0; i < radios.length; i++) radios[i].checked = (radios[i].value === settings.mode);
    $('#free-options').hidden = settings.mode !== 'free';
    var pool = poolFor(settings.color).length;
    $('#free-count').max = pool;
    $('#free-count').value = Math.min(settings.freeCount, pool);
    $('#free-count-max').textContent = '（最大' + pool + '首）';
    $('#free-order').value = settings.freeOrder;
    $('#home-note').textContent = settings.mode === 'official'
      ? colorName(settings.color) + ' から ' + Math.min(17, pool) + '首をランダムに読みます。'
      : colorName(settings.color) + ' から ' + Math.min(settings.freeCount, pool) + '首を'
        + (settings.freeOrder === 'random' ? 'ランダムに' : '札番号順に') + '読みます。';
  }

  function bindHome() {
    var radios = document.getElementsByName('mode');
    Array.prototype.forEach.call(radios, function (r) {
      r.addEventListener('change', function () {
        if (r.checked) { settings.mode = r.value; saveSettings(); renderHome(); }
      });
    });
    $('#free-count').addEventListener('change', function () {
      var v = parseInt(this.value, 10);
      if (isNaN(v)) v = DEFAULTS.freeCount;
      settings.freeCount = Math.min(poolFor(settings.color).length, Math.max(1, v));
      saveSettings(); renderHome();
    });
    $('#free-order').addEventListener('change', function () {
      settings.freeOrder = this.value; saveSettings(); renderHome();
    });
    $('#btn-start').addEventListener('click', startSession);
    $('#btn-settings').addEventListener('click', function () {
      refreshSettingsForm();
      var d = $('#dlg-settings');
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    });
  }

  // ---------- 札の並び作成 ----------
  function poolFor(colorId) {
    if (colorId === 'all') return CARDS.slice();
    return CARDS.filter(function (c) { return c.color === colorId; });
  }

  // 戻り値: [{card, empty}]  empty=空札（選ばれなかった札）
  function buildSequence(colorId, mode) {
    var pool = poolFor(colorId);
    var picked;
    if (mode === 'official') {
      picked = shuffle(pool).slice(0, Math.min(17, pool.length));
    } else {
      var n = Math.min(settings.freeCount, pool.length);
      picked = settings.freeOrder === 'random'
        ? shuffle(pool).slice(0, n)
        : pool.slice(0, n); // 札番号順は、先頭から n 首
    }
    var seq = picked.map(function (c) { return { card: c, empty: false }; });
    if (settings.karafuda) {
      var unused = shuffle(pool.filter(function (c) { return picked.indexOf(c) < 0; }));
      var tail = []; // 最後の3枚の位置
      for (var i = Math.max(0, seq.length - 3); i < seq.length; i++) tail.push(i);
      tail = shuffle(tail);
      var cnt = Math.min(2, unused.length, tail.length);
      for (var k = 0; k < cnt; k++) seq[tail[k]] = { card: unused[k], empty: true };
    }
    return seq;
  }

  // ---------- 読み上げ（音声合成） ----------
  var synth = window.speechSynthesis || null;
  var jaVoice = null;
  function pickVoice() {
    if (!synth || !synth.getVoices) return;
    var vs = synth.getVoices();
    jaVoice = null;
    for (var i = 0; i < vs.length; i++) {
      if (/^ja/i.test(vs[i].lang)) { jaVoice = vs[i]; break; }
    }
  }
  if (synth) {
    pickVoice();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice);
  }

  /*
   * 読み上げ処理はこの1関数に集約している。
   * 録音音声に置き換えるときは、この関数の中身だけを差し替える
   * （例: part と card.no から './audio/' 以下のファイルを決めて再生し、終わったら resolve する）。
   *   card: 札データ（序歌も同じ形） / part: 'author' | 'kami' | 'shimo' / rate: 速度
   * 戻り値: 読み終わったら解決される Promise。中断は cancelSpeech() で行う。
   */
  var speechGen = 0; // cancelSpeech() のたびに増やし、読み上げの途中で中断されたかを判定する
  // 句（五・七・五／七・七）の間にあける時間。ゆっくり読むときほど長くする。
  function phraseGap(rate) { return Math.min(1400, Math.max(300, Math.round(380 / rate))); }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  // startSeg: 途中の句から読み始めるときの句の番号 / onSeg(i): i番目の句を読む直前と、読み終えた直後に呼ばれる
  async function speakPhrase(card, part, rate, startSeg, onSeg) {
    var segs = part === 'author' ? [card.author] : (part === 'kami' ? card.kamiYomiParts : card.shimoYomiParts);
    var gen = speechGen;
    for (var i = startSeg || 0; i < segs.length; i++) {
      if (gen !== speechGen) return;
      if (onSeg) onSeg(i);
      await speakText(segs[i], rate);
      if (gen !== speechGen) return;
      if (onSeg) onSeg(i + 1);
      if (i < segs.length - 1) await sleep(phraseGap(rate));
    }
  }

  function speakText(text, rate) {
    return new Promise(function (resolve) {
      if (!text) { resolve(); return; }
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
        // 音声合成が使えない環境：読む時間だけ待つ（ボタン操作は動く）
        setTimeout(resolve, Math.max(1200, text.length * 280 / rate));
        return;
      }
      var finished = false;
      var guard = 0;
      function fin() {
        if (finished) return;
        finished = true;
        clearTimeout(guard);
        resolve();
      }
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP';
      u.rate = rate;
      if (jaVoice) u.voice = jaVoice;
      u.onend = fin;
      u.onerror = fin;
      guard = setTimeout(fin, text.length * 500 / rate + 4000); // onend が来ない環境の保険
      synth.speak(u);
    });
  }
  function cancelSpeech() {
    speechGen++;
    if (synth) { try { synth.cancel(); } catch (e) { /* 無視 */ } }
  }

  // ---------- Wake Lock ----------
  var wakeLock = null;
  function lockOn() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        navigator.wakeLock.request('screen').then(function (l) {
          wakeLock = l;
          l.addEventListener('release', function () { wakeLock = null; });
        }, function () { /* 非対応・拒否は無視 */ });
      }
    } catch (e) { /* 無視 */ }
  }
  function lockOff() {
    try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) { /* 無視 */ }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && S && (S.state === 'speaking' || S.state === 'waiting')) lockOn();
  });

  // ---------- セッション（読み上げ画面） ----------
  var S = null; // {colorId, mode, seq, idx, state, readDone, revealed, pendingJoshika, showJoshika}
  var token = 0;
  var CANCEL = { cancelled: true };
  var cdTimer = 0;

  function newToken() {
    token++;
    cancelSpeech();
    clearInterval(cdTimer);
    cdTimer = 0;
    return token;
  }
  function step(t) { if (t !== token) throw CANCEL; }
  function wait(ms, t) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); }).then(function () { step(t); });
  }
  function say(card, part, t, startSeg) {
    return speakPhrase(card, part, settings.rate, startSeg || 0, function (i) { if (S) S.segNo = i; })
      .then(function () { step(t); });
  }

  function startSession() {
    var seq = buildSequence(settings.color, settings.mode);
    S = {
      colorId: settings.color, mode: settings.mode, seq: seq, idx: 0,
      state: 'ready', readDone: false, revealed: false, pendingJoshika: false, showJoshika: false
    };
    notice('');
    showScreen('play');
    render();
  }

  function leaveToHome() {
    newToken();
    lockOff();
    stopMic();
    S = null;
    showScreen('home');
    renderHome();
  }

  // resume が true のときは、止めたところ（何番目の動作の、何番目の句か）から続きを読む
  async function readCurrent(resume) {
    var t = newToken();
    S.state = 'speaking';
    S.readDone = false;
    lockOn();
    render();
    var skip = resume ? (S.stepNo || 0) : 0;
    var startSeg = resume ? (S.segNo || 0) : 0;
    var n = 0;
    function doSay(card, part) {
      var my = n++;
      if (my < skip) return Promise.resolve();
      S.stepNo = my;
      var seg = my === skip ? startSeg : 0;
      S.segNo = seg;
      return say(card, part, t, seg);
    }
    function doWait(ms) {
      var my = n++;
      if (my < skip) return Promise.resolve();
      S.stepNo = my;
      S.segNo = 0;
      return wait(ms, t);
    }
    try {
      if (S.pendingJoshika) {
        S.showJoshika = true;
        render();
        await doSay(DATA.joshika, 'kami');
        await doWait(900);
        await doSay(DATA.joshika, 'shimo');
        await doWait(settings.progress === 'auto' ? settings.interval * 1000 : 2500);
        S.pendingJoshika = false;
        S.showJoshika = false;
        render();
        n = 0; skip = 0; startSeg = 0; // 序歌が終わったら、札のほうを最初から数える
      }
      var card = S.seq[S.idx].card;
      var both = (S.mode === 'free' ? settings.range : 'both') === 'both';
      if (settings.readAuthor) { await doSay(card, 'author'); await doWait(500); }
      await doSay(card, 'kami');
      if (settings.kamiTwice) { await doWait(900); await doSay(card, 'kami'); }
      if (both) {
        await doWait(700);
        for (var i = 0; i < settings.shimoRepeat; i++) {
          await doSay(card, 'shimo');
          if (i < settings.shimoRepeat - 1) await doWait(1000);
        }
      }
    } catch (e) {
      if (e === CANCEL) return;
      throw e;
    }
    if (t !== token) return;
    S.readDone = true;
    enterWaiting();
  }

  function isLast() { return S.idx >= S.seq.length - 1; }

  function enterWaiting() {
    S.state = 'waiting';
    render();
    if (settings.progress === 'auto') {
      var total = settings.interval * 1000;
      var t0 = Date.now();
      var myToken = token;
      clearInterval(cdTimer);
      cdTimer = setInterval(function () {
        if (myToken !== token || !S || S.state !== 'waiting') { clearInterval(cdTimer); return; }
        var r = Math.min(1, (Date.now() - t0) / total);
        updateBar(r, total);
        if (r >= 1) { clearInterval(cdTimer); advance(); }
      }, 100);
      updateBar(0, total);
    }
  }

  function advance() {
    if (!S) return;
    if (isLast()) { finish(); return; }
    S.idx++;
    S.revealed = false;
    readCurrent();
  }

  function finish() {
    newToken();
    lockOff();
    stopMic();
    var n = S.seq.length;
    S.state = 'done';
    $('#end-count').textContent = n + '首を読みました';
    showScreen('end');
  }

  function doBegin() {
    S.idx = 0;
    S.revealed = false;
    S.pendingJoshika = settings.joshika;
    readCurrent();
  }

  function doPause() {
    if (!S || (S.state !== 'speaking' && S.state !== 'waiting')) return;
    newToken();
    S.state = 'paused';
    lockOff();
    render();
  }
  function doResume() {
    if (!S || S.state !== 'paused') return;
    if (S.readDone) { enterWaiting(); lockOn(); } else readCurrent(true);
  }
  function onNext() {
    if (!S) return;
    if (S.state === 'ready') doBegin();
    else if (S.state !== 'done') advance();
  }
  function onAgain() {
    if (!S || S.state === 'ready' || S.state === 'done') return;
    readCurrent();
  }
  function onRestart() {
    if (!S) return;
    newToken();
    lockOff();
    S.idx = 0;
    S.state = 'ready';
    S.readDone = false;
    S.revealed = false;
    S.pendingJoshika = false;
    S.showJoshika = false;
    render();
  }

  // ---------- 描画（読み上げ画面） ----------
  var area = $('#poem-area');
  var btnNext = $('#btn-next');
  var btnPause = $('#btn-pause');
  var autoBar = $('#auto-bar');

  function notice(msg) { $('#play-notice').textContent = msg || ''; }

  function updateBar(r, totalMs) {
    $('#auto-bar-fill').style.width = (r * 100) + '%';
    var left = Math.ceil(totalMs * (1 - r) / 1000);
    $('#auto-bar-text').textContent = '次の札まで あと ' + left + ' 秒';
  }

  function render() {
    if (!S) return;
    var chip = $('#play-color');
    chip.textContent = colorName(S.colorId);
    chip.className = 'chip' + (S.colorId === 'ki' ? ' ki' : '');
    chip.style.background = S.colorId === 'all' ? '' : colorCss(S.colorId);

    $('#play-progress').textContent = S.showJoshika ? '序歌' : (S.state === 'ready' ? '0' : (S.idx + 1)) + ' / ' + S.seq.length;

    renderArea();

    var auto = settings.progress === 'auto';
    var ready = S.state === 'ready';
    btnNext.hidden = auto && !ready;
    btnNext.textContent = ready ? '▶ スタート' : (isLast() ? 'おわり' : '次へ');
    btnNext.classList.toggle('pulse', ready);
    autoBar.hidden = !(auto && !ready);
    if (auto && !ready) {
      if (S.state === 'speaking') { $('#auto-bar-fill').style.width = '0'; $('#auto-bar-text').textContent = '読み上げ中…'; }
      else if (S.state === 'paused') { $('#auto-bar-text').textContent = '止めています'; }
    }
    btnPause.textContent = S.state === 'paused' ? 'つづける' : '止める';
    btnPause.disabled = ready;
    $('#btn-again').disabled = ready;
  }

  function colorCss(id) {
    for (var i = 0; i < COLORS.length; i++) if (COLORS[i].id === id) return COLORS[i].css;
    return '';
  }

  function renderArea() {
    var show = S.revealed || settings.showAlways;
    area.setAttribute('aria-pressed', String(S.revealed));
    area.textContent = '';
    area.classList.toggle('is-ready', S.state === 'ready');
    if (S.state === 'ready') {
      area.appendChild(el('span', 'ready-title', 'じゅんびはいい？'));
      area.appendChild(el('span', 'ready-text', '札をならべて、覚える時間をとってください。'));
      area.appendChild(el('span', 'ready-text strong', '覚えおわったら、下の「スタート」ボタンを押すと、読み上げが始まります。'));
      area.appendChild(el('span', 'ready-arrow', '▼'));
      return;
    }
    if (!show) {
      area.appendChild(el('span', 'hint', 'タップして歌を見る'));
      return;
    }
    var card = S.showJoshika ? DATA.joshika : S.seq[S.idx].card;
    if (S.showJoshika) {
      area.appendChild(el('span', 'meta', '序歌（難波津の歌）'));
    } else {
      var meta = card.mark + '（' + card.no + '番）' + (S.seq[S.idx].empty ? '　空札' : '');
      area.appendChild(el('span', 'meta', meta));
    }
    if (settings.showAuthor && card.author) area.appendChild(el('span', 'author', card.author));
    area.appendChild(phraseLine('line', card.kamiParts));
    area.appendChild(phraseLine('yomi', card.kamiYomiParts));
    area.appendChild(phraseLine('line', card.shimoParts));
    area.appendChild(phraseLine('yomi', card.shimoYomiParts));
  }

  // 句ごとにすき間をあけて表示する（画面が狭いときは句の切れ目で折り返す）
  function phraseLine(cls, list) {
    var line = el('span', cls);
    list.forEach(function (p) { line.appendChild(el('span', 'seg', p)); });
    return line;
  }

  function bindPlay() {
    area.addEventListener('click', function () {
      if (!S || S.state === 'ready') return;
      S.revealed = !S.revealed;
      renderArea();
    });
    btnNext.addEventListener('click', onNext);
    btnPause.addEventListener('click', function () {
      if (S.state === 'paused') doResume(); else doPause();
    });
    $('#btn-again').addEventListener('click', onAgain);
    $('#btn-restart').addEventListener('click', onRestart);
    $('#btn-back').addEventListener('click', leaveToHome);
    $('#btn-replay').addEventListener('click', startSession);
    $('#btn-rechoose').addEventListener('click', function () {
      newToken(); S = null; showScreen('home'); renderHome();
    });
  }

  // ---------- 音声操作（音声認識） ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null;
  var micOn = false;
  var btnMic = $('#btn-mic');

  var lastCmd = '', lastCmdAt = 0;
  var firedCmd = {}; // 認識結果の番号ごとに、動かしたコマンドを覚える
  // 言い方のゆれに備えて、同じ意味の言葉を多めに用意する（どれも100首の歌には含まれない）
  function detect(text) {
    var s = String(text).replace(/[\s、。，．,.!！?？]/g, '');
    if (/止めて|止めろ|止まれ|止まって|とめて|とまれ|とまって|ストップ|すとっぷ|待って|まって|やめて|やめろ|一時停止|いちじていし/.test(s)) return 'stop';
    if (/もう一度|もういちど|もう1度|もう一回|もう1回|もういっかい|もう一遍|もっかい|リピート|りぴーと|繰り返|くりかえ/.test(s)) return 'again';
    if (/スタート|すたーと|すたあと|始め|はじめ|再開|さいかい|続けて|つづけて/.test(s)) return 'start';
    if (/次|つぎ|ツギ|ネクスト|進め|すすめ|ススメ|進んで/.test(s)) return 'next';
    return null;
  }
  // コマンドなら動かして、そのコマンド名を返す（コマンドでなければ null）
  function interpret(text) {
    var cmd = detect(text);
    if (!cmd) return null;
    var now = Date.now();
    // 同じ発話の途中経過と確定結果で2回動かさない。続けて何度も動かないよう、少し間をあける
    if (cmd === lastCmd && now - lastCmdAt < 2000) return cmd;
    lastCmd = cmd; lastCmdAt = now;
    handleVoice(cmd);
    return cmd;
  }

  function handleVoice(cmd) {
    if (!S) return;
    // 歌に含まれない語だけをコマンドにしているので、読み上げ中の声を拾っても誤作動しない
    if (cmd === 'stop') doPause();
    else if (cmd === 'next') { if (S.state === 'waiting' || S.state === 'speaking' || S.state === 'paused') onNext(); }
    else if (cmd === 'again') onAgain();
    else if (cmd === 'start') { if (S.state === 'ready') onNext(); else if (S.state === 'paused') doResume(); }
  }

  function setupMic() {
    if (!SR) return; // 非対応：マイクボタンも案内も出さない
    try {
      rec = new SR();
    } catch (e) { rec = null; return; }
    rec.lang = 'ja-JP';
    rec.continuous = true;
    rec.interimResults = true; // 確定を待たず、途中経過でもコマンドに反応する
    rec.maxAlternatives = 3;
    rec.onstart = function () { firedCmd = {}; };
    rec.onresult = function (ev) {
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var found = firedCmd[i] || null; // この結果の枠で、すでに動かしたコマンド
        for (var j = 0; j < r.length && !found; j++) { // 候補のどれかがコマンドなら動かす
          found = interpret(r[j].transcript);
          if (found) firedCmd[i] = found;
        }
      }
    };
    rec.onend = function () {
      firedCmd = {};
      if (!micOn) return;
      setTimeout(function () { if (micOn) { try { rec.start(); } catch (e) { /* 起動中 */ } } }, 100);
    };
    rec.onerror = function (ev) {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        micOff();
        notice('マイクが許可されていないため、音声操作は使えません。ボタンで操作してください。');
      } else if (ev.error === 'audio-capture') {
        micOff();
        notice('マイクが見つかりません。ボタンで操作してください。');
      } else if (ev.error === 'network') {
        notice('音声認識のサーバーに接続できません。通信を確認してください。');
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        notice('音声認識でエラーが出ました（' + ev.error + '）。ボタンで操作してください。');
      }
    };
    btnMic.hidden = false;
    $('#voice-help').hidden = false;
    btnMic.addEventListener('click', function () { if (micOn) micOff(); else micStart(); });
  }
  function micStart() {
    if (!rec) return;
    micOn = true;
    btnMic.setAttribute('aria-pressed', 'true');
    btnMic.textContent = '🎤 音声操作：オン（聞いています・押すとオフ）';
    notice('');
    try { rec.start(); } catch (e) { /* すでに開始済み */ }
  }
  function micOff() {
    micOn = false;
    btnMic.setAttribute('aria-pressed', 'false');
    btnMic.textContent = '🎤 音声操作：オフ（押すとオン）';
    try { if (rec) rec.stop(); } catch (e) { /* 無視 */ }
  }
  function stopMic() { if (micOn) micOff(); }

  // ---------- 設定ダイアログ ----------
  var form = $('#settings-form');
  var STEPS = {
    rate: { min: RATE_MIN, max: RATE_MAX, step: 0.05 },
    interval: { min: 1, max: 15, step: 1 }
  };

  function refreshSettingsForm() {
    var els = form.querySelectorAll('[data-key]');
    Array.prototype.forEach.call(els, function (e) {
      var v = settings[e.dataset.key];
      if (e.type === 'checkbox') e.checked = !!v; else e.value = String(v);
    });
    $('[data-out="rate"]').textContent = '×' + settings.rate.toFixed(2);
    $('[data-out="interval"]').textContent = settings.interval + '秒';
    Array.prototype.forEach.call(form.querySelectorAll('[data-step="interval"]'), function (b) {
      b.disabled = settings.progress !== 'auto';
    });
    $('[data-out="interval"]').classList.toggle('is-off', settings.progress !== 'auto');
    $('#reset-note').textContent = '';
  }

  function bindSettings() {
    form.addEventListener('input', onSettingChange);
    form.addEventListener('change', onSettingChange);
    $('#btn-reset').addEventListener('click', resetSettings);
    // 速度・間隔は「＋」「−」ボタンで変える（スライダーは、スクロールの指が当たって値が変わるため使わない）
    form.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-step]') : null;
      if (!b || b.disabled) return;
      var key = b.dataset.step, dir = parseInt(b.dataset.dir, 10);
      var spec = STEPS[key];
      var v = Math.round((settings[key] + dir * spec.step) / spec.step) * spec.step;
      v = Math.min(spec.max, Math.max(spec.min, v));
      settings[key] = Math.round(v * 100) / 100;
      settings.level = levelFromValues(settings);
      saveSettings();
      refreshSettingsForm();
    });
    $('#dlg-settings').addEventListener('close', function () {
      saveSettings();
      renderHome();
      if (S) render();
    });
  }
  function onSettingChange(ev) {
    var e = ev.target;
    var key = e.dataset && e.dataset.key;
    if (!key) return;
    var v;
    if (e.type === 'checkbox') v = e.checked;
    else if (e.type === 'range') v = parseFloat(e.value);
    else if (key === 'shimoRepeat') v = parseInt(e.value, 10);
    else v = e.value;
    settings[key] = v;
    if (key === 'level' && PRESETS[v]) {
      for (var k in PRESETS[v]) settings[k] = PRESETS[v][k];
    } else if (key === 'rate' || key === 'interval' || key === 'shimoRepeat') {
      settings.level = levelFromValues(settings);
    }
    saveSettings();
    refreshSettingsForm();
  }

  // 設定ダイアログにある項目だけを、初期値にもどす（色・モード・自由モードの枚数と順序は変えない）
  function resetSettings() {
    var els = form.querySelectorAll('[data-key]');
    Array.prototype.forEach.call(els, function (e) {
      settings[e.dataset.key] = DEFAULTS[e.dataset.key];
    });
    settings.level = levelFromValues(settings);
    saveSettings();
    refreshSettingsForm();
    $('#reset-note').textContent = '初期設定にもどしました。';
  }

  // ---------- 初期化 ----------
  buildColorButtons();
  bindHome();
  bindPlay();
  bindSettings();
  setupMic();
  renderHome();
  showScreen('home');
})();
