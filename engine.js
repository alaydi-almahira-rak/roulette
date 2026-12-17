/* Lucky Roulette — self-contained HTML5 European roulette.
 * Plain browser JavaScript, no dependencies, no build step.
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';

  /* Labels live in one dictionary: pass opts.strings to switch language. */
  var STRINGS = {
    title: 'ROULETTE', balance: 'BALANCE', bet: 'BET', last: 'LAST',
    spin: 'SPIN', spinning: 'SPINNING', noBets: 'PLACE A BET', noCredits: 'NO CREDITS',
    tryAgain: 'TRY AGAIN', placeBet: 'PLACE YOUR BET', win: 'WIN', noWin: 'NO WIN',
    totalBet: 'TOTAL BET', clear: 'CLEAR', undo: 'UNDO',
    fast: 'FAST', auto: 'AUTO',
    red: 'RED', black: 'BLACK', green: 'GREEN', odd: 'ODD', even: 'EVEN',
    low: '1-18', high: '19-36', dozen1: '1st 12', dozen2: '2nd 12', dozen3: '3rd 12',
    col: '2:1', zero: '0',
    soundOn: 'Sound on', soundOff: 'Sound off',
    note: 'European wheel, single zero, 37 pockets. Straight pays 35:1, dozen and column 2:1, even money bets 1:1.',
    hint: 'TAP A CHIP, THEN TAP THE TABLE'
  };

  function mergeStrings(over) {
    var out = {}, k;
    for (k in STRINGS) if (Object.prototype.hasOwnProperty.call(STRINGS, k)) out[k] = STRINGS[k];
    if (over) for (k in over) if (Object.prototype.hasOwnProperty.call(over, k)) out[k] = over[k];
    return out;
  }

  /* European single-zero wheel, clockwise from 0. */
  var WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
    5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  var POCKETS = WHEEL.length;

  var RED = { 1: 1, 3: 1, 5: 1, 7: 1, 9: 1, 12: 1, 14: 1, 16: 1, 18: 1, 19: 1, 21: 1,
    23: 1, 25: 1, 27: 1, 30: 1, 32: 1, 34: 1, 36: 1 };

  function colorOf(n) { return n === 0 ? 'green' : (RED[n] ? 'red' : 'black'); }

  function parseBet(id) {
    var parts = String(id).split('-');
    return { kind: parts[0], arg: parts[1] ? (isNaN(+parts[1]) ? parts[1] : +parts[1]) : null };
  }

  function betWins(id, n) {
    var b = parseBet(id);
    if (b.kind === 'straight') return n === b.arg;
    if (n === 0) return false;
    if (b.kind === 'red') return colorOf(n) === 'red';
    if (b.kind === 'black') return colorOf(n) === 'black';
    if (b.kind === 'odd') return n % 2 === 1;
    if (b.kind === 'even') return n % 2 === 0;
    if (b.kind === 'low') return n >= 1 && n <= 18;
    if (b.kind === 'high') return n >= 19 && n <= 36;
    if (b.kind === 'dozen') return Math.ceil(n / 12) === b.arg;
    if (b.kind === 'column') return ((n - 1) % 3) + 1 === b.arg;
    return false;
  }

  function betPays(id) {
    var b = parseBet(id);
    if (b.kind === 'straight') return 35;
    if (b.kind === 'dozen' || b.kind === 'column') return 2;
    return 1;
  }

  function resolve(bets, n) {
    var totalWin = 0, wins = [];
    (bets || []).forEach(function (b) {
      if (betWins(b.id, n)) {
        var amount = b.amount * betPays(b.id);
        totalWin += amount;
        wins.push({ id: b.id, amount: amount });
      }
    });
    return { number: n, color: colorOf(n), totalWin: totalWin, wins: wins };
  }

  var CHIP_VALUES = [1, 5, 25, 100];

  /* ---------------------------------------------------------------- helpers */

  function fmt(n) {
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* ------------------------------------------------------------------ sound */

  function Sound(on) {
    this.on = on !== false;
    this.ctx = null;
  }

  Sound.prototype.context = function () {
    if (!this.on) return null;
    if (!this.ctx) {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      try { this.ctx = new Ctx(); } catch (e) { return null; }
    }
    if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume();
    return this.ctx;
  };

  Sound.prototype.tone = function (freq, dur, type, gain, delay, slideTo) {
    var ctx = this.context();
    if (!ctx) return;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.16, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  Sound.prototype.noise = function (dur, gain, delay, filterHz) {
    var ctx = this.context();
    if (!ctx) return;
    var t0 = ctx.currentTime + (delay || 0);
    var frames = Math.floor(ctx.sampleRate * dur);
    var buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = filterHz || 1200;
    bp.Q.value = 0.9;
    var g = ctx.createGain();
    g.gain.value = gain || 0.12;
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t0);
  };

  Sound.prototype.click = function () { this.tone(320, 0.045, 'square', 0.06); };
  Sound.prototype.chip = function () { this.tone(680, 0.05, 'triangle', 0.07); this.tone(1120, 0.04, 'sine', 0.04, 0.02); };
  Sound.prototype.start = function () {
    this.tone(200, 0.4, 'sawtooth', 0.07, 0, 70);
    this.noise(0.5, 0.06, 0, 1500);
  };
  Sound.prototype.tick = function (pitch) { this.tone(pitch || 900, 0.03, 'square', 0.04); };
  Sound.prototype.stop = function () {
    this.tone(140, 0.16, 'sine', 0.13, 0, 62);
    this.noise(0.1, 0.09, 0, 420);
  };
  Sound.prototype.win = function (big) {
    var notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
    for (var i = 0; i < notes.length; i++) this.tone(notes[i], 0.16, 'triangle', 0.13, i * 0.08);
    if (big) this.noise(0.4, 0.06, 0.05, 3200);
  };
  Sound.prototype.error = function () { this.tone(180, 0.16, 'sawtooth', 0.09, 0, 110); };

  /* -------------------------------------------------------------------- css */

  var CSS = [
    '.rl-root{--rl-gold:#f2c14e;--rl-gold-2:#d9a63c;--rl-ink:#fff3d6;direction:inherit;',
    '  font-family:"Noto Sans Arabic","Tajawal","Cairo","Segoe UI",system-ui,-apple-system,sans-serif;',
    '  color:var(--rl-ink);-webkit-tap-highlight-color:transparent;width:100%;max-width:400px;margin:0 auto;}',
    '.rl-root *{box-sizing:border-box;}',
    '.rl-machine{position:relative;border-radius:26px;padding:12px 10px 14px;direction:inherit;',
    '  background:radial-gradient(140% 70% at 50% -18%,rgba(255,214,120,.20),rgba(255,214,120,0) 62%),',
    '  radial-gradient(85% 45% at 50% 108%,rgba(0,0,0,.55),rgba(0,0,0,0) 70%),',
    '  linear-gradient(180deg,#8d1726 0%,#711020 30%,#560b17 62%,#3d0710 100%);',
    '  border:2px solid var(--rl-gold-2);',
    '  box-shadow:0 34px 64px rgba(30,2,6,.62),0 0 0 6px rgba(60,6,12,.55),inset 0 2px 0 rgba(255,232,170,.42),inset 0 0 46px rgba(0,0,0,.42);}',
    '.rl-machine:before{content:"";position:absolute;inset:0;border-radius:26px;pointer-events:none;z-index:1;',
    '  background-image:radial-gradient(circle at 50% 50%,rgba(255,255,255,.07) 0 1px,rgba(0,0,0,0) 1.6px);',
    '  background-size:5px 5px;opacity:.5;mix-blend-mode:screen;}',
    '.rl-machine:after{content:"";position:absolute;inset:7px;border-radius:20px;pointer-events:none;z-index:1;',
    '  border:1px solid rgba(255,214,130,.22);}',
    '.rl-inner{position:relative;z-index:2;}',

    /* top counters */
    '.rl-topstrip{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:2px 2px 9px;}',
    '.rl-stat{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:11px;',
    '  background:linear-gradient(180deg,rgba(20,6,10,.58),rgba(20,6,10,.3));border:1px solid rgba(242,193,78,.42);',
    '  box-shadow:inset 0 1px 0 rgba(255,232,170,.18);}',
    '.rl-stat span{font-size:8.5px;letter-spacing:.14em;color:rgba(255,236,196,.68);font-weight:700;}',
    '.rl-stat strong{font-size:13px;font-weight:800;color:#ffeec0;font-variant-numeric:tabular-nums;}',
    '.rl-coin{width:17px;height:17px;border-radius:50%;flex:0 0 auto;display:block;',
    '  background:radial-gradient(circle at 34% 28%,#fff6cf,#efc45f 58%,#a9791c);',
    '  box-shadow:inset 0 0 0 1px rgba(120,80,10,.55),0 0 10px rgba(255,206,110,.55);}',
    '.rl-gem{width:13px;height:13px;flex:0 0 auto;display:block;border-radius:3px;transform:rotate(45deg);',
    '  background:linear-gradient(135deg,#a9f0ff,#35b6e6 55%,#1b74b8);box-shadow:0 0 10px rgba(80,210,255,.65);}',

    '.rl-title{text-align:center;font-size:19px;font-weight:900;letter-spacing:.12em;margin:0 auto 8px;}',
    '.rl-title span{display:inline-block;padding:3px 18px 4px;border-radius:11px;color:#ffe6a8;',
    '  text-shadow:0 2px 0 #5c0d16,0 0 18px rgba(255,190,80,.7);',
    '  background:linear-gradient(180deg,rgba(255,214,130,.18),rgba(0,0,0,.28));',
    '  border:1px solid rgba(242,193,78,.55);box-shadow:inset 0 1px 0 rgba(255,236,180,.35),0 6px 16px rgba(0,0,0,.35);}',

    /* wheel */
    '.rl-stage{position:relative;display:flex;align-items:center;justify-content:center;padding:2px 0 6px;}',
    '.rl-wheelbox{position:relative;width:246px;height:246px;border-radius:50%;padding:10px;',
    '  border:2px solid var(--rl-gold-2);background-color:#3a0710;',
    '  background-image:radial-gradient(circle,#ffeec2 0 2.1px,rgba(255,206,120,.35) 2.8px,rgba(0,0,0,0) 3.2px),',
    '  radial-gradient(circle,#ffeec2 0 2.1px,rgba(255,206,120,.35) 2.8px,rgba(0,0,0,0) 3.2px),',
    '  radial-gradient(circle,#ffeec2 0 2.1px,rgba(255,206,120,.35) 2.8px,rgba(0,0,0,0) 3.2px),',
    '  radial-gradient(circle,#ffeec2 0 2.1px,rgba(255,206,120,.35) 2.8px,rgba(0,0,0,0) 3.2px),',
    '  linear-gradient(180deg,#4d0b16,#2c050c);',
    '  background-size:12px 12px,12px 12px,12px 12px,12px 12px,100% 100%;',
    '  background-position:0 4px,0 calc(100% - 4px),4px 0,calc(100% - 4px) 0,0 0;',
    '  background-repeat:repeat-x,repeat-x,repeat-y,repeat-y,no-repeat;',
    '  box-shadow:0 0 26px rgba(255,180,60,.28),inset 0 0 0 3px rgba(0,0,0,.35),inset 0 2px 0 rgba(255,232,170,.25);}',
    '.rl-wheelinner{position:relative;width:100%;height:100%;border-radius:50%;overflow:hidden;',
    '  background:radial-gradient(circle at 50% 50%,#1a2138 0%,#0b0f1b 62%,#070a12 100%);',
    '  box-shadow:inset 0 0 30px rgba(0,0,0,.9);}',
    '.rl-wheel{position:absolute;inset:0;will-change:transform;}',
    '.rl-wheel svg{display:block;width:100%;height:100%;}',
    '.rl-orbit{position:absolute;inset:0;pointer-events:none;will-change:transform;}',
    '.rl-ball{position:absolute;left:50%;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;',
    '  background:radial-gradient(circle at 34% 30%,#ffffff,#f4e6c8 55%,#c9a86a);',
    '  box-shadow:0 0 10px rgba(255,246,220,.9),0 2px 4px rgba(0,0,0,.6);',
    '  transition:transform .55s cubic-bezier(.3,.1,.4,1);}',
    '.rl-pointer{position:absolute;left:50%;top:-2px;width:0;height:0;margin-left:-8px;z-index:3;',
    '  border-left:8px solid transparent;border-right:8px solid transparent;border-top:14px solid #ffd977;',
    '  filter:drop-shadow(0 2px 4px rgba(0,0,0,.6));}',

    /* result banner */
    '.rl-banner{height:36px;margin:6px 0 4px;display:flex;align-items:center;justify-content:center;}',
    '.rl-banner span{display:inline-flex;align-items:center;gap:8px;padding:5px 18px;border-radius:11px;',
    '  font-size:13px;font-weight:800;color:#ffe6a8;background:linear-gradient(180deg,#7d1220,#4a0a13);',
    '  border:1px solid rgba(242,193,78,.5);box-shadow:inset 0 1px 0 rgba(255,232,170,.2);}',
    '.rl-banner.rl-win span{color:#4a1004;background:linear-gradient(180deg,#fff2c6,#ffd166 50%,#e0a52c);',
    '  border-color:#ffeec2;box-shadow:0 8px 20px rgba(120,20,20,.5),inset 0 1px 0 #fff;}',
    '.rl-pill{width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;',
    '  font-size:10px;font-weight:900;color:#fff;border:1px solid rgba(255,255,255,.5);}',
    '.rl-pill.rl-red{background:linear-gradient(180deg,#e0453c,#9e1518);}',
    '.rl-pill.rl-black{background:linear-gradient(180deg,#3a3f4a,#14171d);}',
    '.rl-pill.rl-green{background:linear-gradient(180deg,#3fbf6a,#0d7a36);}',

    /* history */
    '.rl-history{display:flex;align-items:center;gap:5px;margin:2px 2px 9px;overflow:hidden;}',
    '.rl-history em{font-size:8px;letter-spacing:.14em;color:rgba(255,236,196,.55);font-style:normal;font-weight:800;white-space:nowrap;}',
    '.rl-history .rl-pill{width:18px;height:18px;font-size:9px;}',

    /* felt */
    '.rl-felt{display:grid;grid-template-columns:22px repeat(12,minmax(0,1fr)) 22px;grid-auto-rows:26px;gap:2px;margin:0 1px 8px;}',
    '.rl-spot{position:relative;display:flex;align-items:center;justify-content:center;border-radius:5px;',
    '  border:1px solid rgba(242,193,78,.35);background:linear-gradient(180deg,#1b2237,#0d1220);',
    '  font-size:10px;font-weight:800;color:#fff6e2;cursor:pointer;user-select:none;overflow:hidden;',
    '  box-shadow:inset 0 1px 0 rgba(255,255,255,.08);transition:box-shadow .15s;}',
    '.rl-spot.rl-red{background:linear-gradient(180deg,#c8322f,#8c1015);}',
    '.rl-spot.rl-black{background:linear-gradient(180deg,#2b303a,#12151b);}',
    '.rl-spot.rl-green{background:linear-gradient(180deg,#2fa257,#0b6b2e);}',
    '.rl-spot.rl-zero{grid-column:1;grid-row:1 / span 3;font-size:12px;}',
    '.rl-spot.rl-col{grid-column:14;font-size:8px;letter-spacing:.02em;color:#ffe6a8;',
    '  background:linear-gradient(180deg,#7d1220,#4a0a13);}',
    '.rl-spot.rl-dozen,.rl-spot.rl-even{background:linear-gradient(180deg,#7d1220,#4a0a13);',
    '  color:#ffe6a8;font-size:8.5px;letter-spacing:.04em;}',
    '.rl-spot.rl-has{box-shadow:0 0 0 2px #ffd977,0 0 14px rgba(255,214,120,.75),inset 0 1px 0 rgba(255,255,255,.1);}',
    '.rl-spot.rl-hit{animation:rlhit .6s ease-in-out 3;}',
    '@keyframes rlhit{0%,100%{box-shadow:0 0 0 2px #fff6d2,0 0 22px rgba(255,240,180,.95);}50%{box-shadow:0 0 0 3px #ffd977,0 0 8px rgba(255,214,120,.4);}}',
    '.rl-chipmark{position:absolute;right:1px;bottom:1px;min-width:16px;height:16px;padding:0 3px;border-radius:50%;',
    '  display:flex;align-items:center;justify-content:center;font-size:8px;font-weight:900;color:#4a1004;',
    '  background:radial-gradient(circle at 34% 28%,#fff6cf,#efc45f 58%,#b98726);',
    '  box-shadow:0 1px 3px rgba(0,0,0,.6),inset 0 0 0 1px rgba(120,80,10,.5);}',

    /* chips + buttons */
    '.rl-chips{display:flex;align-items:center;gap:7px;margin:0 1px 9px;}',
    '.rl-chipbtn{flex:1 1 0;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;gap:5px;',
    '  font-size:12px;font-weight:900;color:#4a1004;border:1px solid rgba(255,255,255,.45);cursor:pointer;',
    '  background:linear-gradient(180deg,#ffe9b0,#e8bb56 55%,#c99733);',
    '  box-shadow:0 6px 14px rgba(0,0,0,.35),inset 0 2px 0 rgba(255,255,255,.5);}',
    '.rl-chipbtn i{width:15px;height:15px;border-radius:50%;display:block;',
    '  background:radial-gradient(circle at 34% 28%,#fffdf0,#f0cf7c 60%,#b98726);',
    '  box-shadow:inset 0 0 0 2px rgba(255,255,255,.45),inset 0 0 0 3px rgba(120,80,10,.45);}',
    '.rl-chipbtn.rl-on{box-shadow:0 0 0 2px #fff2c6,0 0 16px rgba(255,214,120,.9),inset 0 2px 0 rgba(255,255,255,.6);}',
    '.rl-tools{display:flex;gap:7px;}',
    '.rl-tool{flex:1 1 0;height:38px;border-radius:11px;font-size:11px;font-weight:800;color:#ffe6a8;cursor:pointer;',
    '  background:linear-gradient(180deg,rgba(255,222,150,.14),rgba(255,222,150,.05));border:1px solid rgba(242,193,78,.45);}',
    '.rl-tool:disabled{opacity:.4;}',
    '.rl-actions{display:flex;align-items:center;gap:8px;direction:ltr;margin-top:9px;}',
    '.rl-spin{position:relative;overflow:hidden;flex:1 1 auto;height:66px;border-radius:33px;font-size:19px;font-weight:900;',
    '  color:#fff;border:2px solid #9ff0b0;text-shadow:0 2px 4px rgba(0,0,0,.5);cursor:pointer;',
    '  background:radial-gradient(130% 120% at 50% 4%,#7ee38f 0%,#35b158 34%,#178f3f 62%,#0b6b2c 100%);',
    '  box-shadow:0 12px 24px rgba(0,0,0,.45),0 0 26px rgba(60,220,120,.32),inset 0 4px 0 rgba(255,255,255,.42),inset 0 -8px 14px rgba(0,0,0,.35);}',
    '.rl-spin:before{content:"";position:absolute;left:7%;right:7%;top:5px;height:40%;border-radius:50%;',
    '  background:linear-gradient(180deg,rgba(255,255,255,.55),rgba(255,255,255,0));pointer-events:none;}',
    '.rl-spin:disabled{background:radial-gradient(130% 120% at 50% 4%,#9aa8a0,#6b7d72 70%,#55655b);border-color:#b8c4bb;',
    '  box-shadow:inset 0 2px 0 rgba(255,255,255,.25),0 8px 18px rgba(0,0,0,.4);}',
    '.rl-side{flex:0 0 auto;width:66px;height:56px;border-radius:14px;display:flex;flex-direction:column;align-items:center;',
    '  justify-content:center;gap:2px;font-size:10px;font-weight:800;border:1px solid rgba(255,255,255,.45);cursor:pointer;',
    '  box-shadow:0 8px 16px rgba(0,0,0,.4),inset 0 2px 0 rgba(255,255,255,.5);}',
    '.rl-fast{color:#4a1004;background:linear-gradient(180deg,#ffe9b0,#e8bb56 55%,#c99733);}',
    '.rl-auto{color:#f2fbff;background:linear-gradient(180deg,#79c9f7,#2b7fd4 55%,#1a5fa8);text-shadow:0 1px 2px rgba(0,0,0,.35);}',
    '.rl-side.rl-on{box-shadow:0 0 0 2px #ffe08a,0 0 18px rgba(255,214,120,.85),inset 0 2px 0 rgba(255,255,255,.6);}',
    '.rl-bolt{width:11px;height:14px;background:#4a1004;clip-path:polygon(58% 0,0 62%,42% 62%,30% 100%,100% 34%,52% 34%);}',
    '.rl-loop{width:13px;height:13px;border-radius:50%;border:2px solid currentColor;border-top-color:transparent;border-right-color:transparent;}',
    '.rl-note{margin-top:9px;font-size:9px;line-height:1.45;color:rgba(255,236,196,.5);text-align:center;}'
  ].join('\n');

  function ensureStyles(doc) {
    if (doc.getElementById('rl-style')) return;
    var style = doc.createElement('style');
    style.id = 'rl-style';
    style.textContent = CSS;
    doc.head.appendChild(style);
  }

  /* ---------------------------------------------------------------- demo api */

  function createDemoApi(balance) {
    var bal = typeof balance === 'number' ? balance : 1000;
    return {
      session: function () { return Promise.resolve({ balance: bal }); },
      spin: function (req) {
        var number = WHEEL[Math.floor(Math.random() * POCKETS)];
        var out = resolve((req && req.bets) || [], number);
        bal = bal - ((req && req.total) || 0) + out.totalWin;
        return Promise.resolve({
          number: number, color: colorOf(number),
          totalWin: out.totalWin, wins: out.wins, balance: bal
        });
      }
    };
  }

  /* ------------------------------------------------------------------- game */

  function createRouletteGame(options) {
    var opts = options || {};
    var mount = opts.mount;
    if (!mount) throw new Error('createRouletteGame needs a mount element');
    var doc = mount.ownerDocument || document;
    ensureStyles(doc);
    var STR = mergeStrings(opts.strings);

    var api = opts.api || createDemoApi(opts.balance);
    var sound = new Sound(opts.sound !== false);
    var reduced = !!opts.reducedMotion;
    var onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : function () {};

    var state = {
      balance: 0, chip: opts.chip || 5, bets: {}, order: [], lastBets: null,
      spinning: false, number: null, lastWin: 0, history: [], fast: !!opts.fastSpin, autoLeft: 0
    };

    /* ------------------------------------------------------------ structure */

    var root = el('div', 'rl-root');
    var machine = el('div', 'rl-machine');
    var inner = el('div', 'rl-inner');
    machine.appendChild(inner);
    root.appendChild(machine);

    var topstrip = el('div', 'rl-topstrip');
    var balStat = el('div', 'rl-stat');
    balStat.appendChild(el('i', 'rl-coin'));
    balStat.appendChild(el('span', '', STR.balance));
    var balValue = el('strong', '', '0');
    balStat.appendChild(balValue);
    var betStat = el('div', 'rl-stat');
    betStat.appendChild(el('span', '', STR.bet));
    var betValue = el('strong', '', '0');
    betStat.appendChild(betValue);
    topstrip.appendChild(balStat);
    topstrip.appendChild(betStat);
    inner.appendChild(topstrip);

    var title = el('div', 'rl-title');
    title.innerHTML = '<span>' + STR.title + '</span>';
    inner.appendChild(title);

    var stage = el('div', 'rl-stage');
    var wheelbox = el('div', 'rl-wheelbox');
    var wheelInner = el('div', 'rl-wheelinner');
    var wheel = el('div', 'rl-wheel');
    wheel.innerHTML = wheelMarkup();
    wheelInner.appendChild(wheel);
    var orbit = el('div', 'rl-orbit');
    var ball = el('div', 'rl-ball');
    ball.style.transform = 'translateY(-96px)';
    orbit.appendChild(ball);
    wheelInner.appendChild(orbit);
    wheelbox.appendChild(wheelInner);
    var pointer = el('div', 'rl-pointer');
    wheelbox.appendChild(pointer);
    stage.appendChild(wheelbox);
    inner.appendChild(stage);

    var bannerBox = el('div', 'rl-banner');
    var bannerSpan = el('span', '');
    bannerBox.appendChild(bannerSpan);
    inner.appendChild(bannerBox);

    var history = el('div', 'rl-history');
    history.appendChild(el('em', '', STR.last));
    inner.appendChild(history);

    var felt = el('div', 'rl-felt');
    inner.appendChild(felt);

    var chipsRow = el('div', 'rl-chips');
    inner.appendChild(chipsRow);

    var toolsRow = el('div', 'rl-tools');
    var undoBtn = el('button', 'rl-tool', STR.undo);
    undoBtn.type = 'button';
    var clearBtn = el('button', 'rl-tool', STR.clear);
    clearBtn.type = 'button';
    toolsRow.appendChild(undoBtn);
    toolsRow.appendChild(clearBtn);
    inner.appendChild(toolsRow);

    var actions = el('div', 'rl-actions');
    var fastBtn = el('button', 'rl-side rl-fast');
    fastBtn.type = 'button';
    fastBtn.innerHTML = '<i class="rl-bolt"></i><span>' + STR.fast + '</span>';
    var spinBtn = el('button', 'rl-spin', STR.spin);
    spinBtn.type = 'button';
    var autoBtn = el('button', 'rl-side rl-auto');
    autoBtn.type = 'button';
    autoBtn.innerHTML = '<i class="rl-loop"></i><span>' + STR.auto + '</span>';
    actions.appendChild(fastBtn);
    actions.appendChild(spinBtn);
    actions.appendChild(autoBtn);
    inner.appendChild(actions);

    inner.appendChild(el('div', 'rl-note', STR.note));

    mount.appendChild(root);

    /* ---------------------------------------------------------------- wheel */

    function wheelMarkup() {
      var cx = 100, cy = 100, rOut = 99, rIn = 46, step = 360 / POCKETS;
      var s = '<svg viewBox="0 0 200 200" aria-hidden="true">';
      s += '<defs><radialGradient id="rlhub" cx="38%" cy="30%" r="75%">' +
        '<stop offset="0" stop-color="#ffe9b0"/><stop offset=".55" stop-color="#d9a63c"/>' +
        '<stop offset="1" stop-color="#8a5c12"/></radialGradient></defs>';
      s += '<circle cx="100" cy="100" r="99" fill="#12070c"/>';
      for (var i = 0; i < POCKETS; i++) {
        var n = WHEEL[i];
        var a0 = (i * step - 90 - step / 2) * Math.PI / 180;
        var a1 = ((i + 1) * step - 90 - step / 2) * Math.PI / 180;
        var x0 = cx + rOut * Math.cos(a0), y0 = cy + rOut * Math.sin(a0);
        var x1 = cx + rOut * Math.cos(a1), y1 = cy + rOut * Math.sin(a1);
        var x2 = cx + rIn * Math.cos(a1), y2 = cy + rIn * Math.sin(a1);
        var x3 = cx + rIn * Math.cos(a0), y3 = cy + rIn * Math.sin(a0);
        var col = colorOf(n);
        var fill = col === 'red' ? '#b3202a' : (col === 'green' ? '#12793c' : '#191d26');
        s += '<path d="M' + x0.toFixed(2) + ' ' + y0.toFixed(2) +
          ' A' + rOut + ' ' + rOut + ' 0 0 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
          ' L' + x2.toFixed(2) + ' ' + y2.toFixed(2) +
          ' A' + rIn + ' ' + rIn + ' 0 0 0 ' + x3.toFixed(2) + ' ' + y3.toFixed(2) +
          ' Z" fill="' + fill + '" stroke="#e2b24e" stroke-width="0.55"/>';
        var mid = (i * step - 90) * Math.PI / 180;
        var tx = cx + 84 * Math.cos(mid), ty = cy + 84 * Math.sin(mid);
        s += '<text x="' + tx.toFixed(2) + '" y="' + ty.toFixed(2) + '" fill="#fff6e2" font-size="8.6" font-weight="700"' +
          ' text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif"' +
          ' transform="rotate(' + (i * step).toFixed(2) + ' ' + tx.toFixed(2) + ' ' + ty.toFixed(2) + ')">' + n + '</text>';
      }
      s += '<circle cx="100" cy="100" r="44" fill="url(#rlhub)" stroke="#ffe6a8" stroke-width="1.2"/>';
      s += '<circle cx="100" cy="100" r="34" fill="none" stroke="rgba(90,50,10,.45)" stroke-width="1"/>';
      s += '<path d="M100 76 l7 16 -7 16 -7 -16 z" fill="#8a5c12" opacity=".8"/>';
      s += '</svg>';
      return s;
    }

    /* ----------------------------------------------------------------- felt */

    function labelFor(id) {
      if (id === 'low') return STR.low;
      if (id === 'high') return STR.high;
      if (id === 'odd') return STR.odd;
      if (id === 'even') return STR.even;
      if (id === 'red') return STR.red;
      if (id === 'black') return STR.black;
      return id;
    }

    function spot(id, cls, label) {
      var node = el('div', 'rl-spot ' + (cls || ''));
      node.setAttribute('data-bet', id);
      node.setAttribute('role', 'button');
      node.appendChild(el('span', '', label));
      var mark = el('i', 'rl-chipmark', '');
      mark.style.display = 'none';
      node.appendChild(mark);
      node.addEventListener('click', function () { placeBet(id); });
      return node;
    }

    felt.appendChild(spot('straight-0', 'rl-zero rl-green', STR.zero));

    for (var row = 0; row < 3; row++) {
      for (var c = 0; c < 12; c++) {
        var num = 3 - row + c * 3;
        var cell = spot('straight-' + num, 'rl-' + colorOf(num), String(num));
        cell.style.gridColumn = String(c + 2);
        cell.style.gridRow = String(row + 1);
        felt.appendChild(cell);
      }
    }

    for (var ci = 1; ci <= 3; ci++) {
      var colSpot = spot('column-' + ci, 'rl-col', STR.col);
      colSpot.style.gridColumn = '14';
      colSpot.style.gridRow = String(4 - ci);
      felt.appendChild(colSpot);
    }

    for (var di = 1; di <= 3; di++) {
      var dSpot = spot('dozen-' + di, 'rl-dozen', STR['dozen' + di]);
      dSpot.style.gridColumn = (2 + (di - 1) * 4) + ' / span 4';
      dSpot.style.gridRow = '4';
      felt.appendChild(dSpot);
    }

    ['low', 'even', 'red', 'black', 'odd', 'high'].forEach(function (id, i) {
      var eSpot = spot(id, 'rl-even', labelFor(id));
      eSpot.style.gridColumn = (2 + i * 2) + ' / span 2';
      eSpot.style.gridRow = '5';
      felt.appendChild(eSpot);
    });

    /* ---------------------------------------------------------------- chips */

    var chipBtns = CHIP_VALUES.map(function (value) {
      var b = el('button', 'rl-chipbtn', fmt(value));
      b.type = 'button';
      b.setAttribute('data-chip', String(value));
      b.appendChild(el('i', ''));
      b.addEventListener('click', function () {
        state.chip = value;
        sound.click();
        renderChips();
      });
      chipsRow.appendChild(b);
      return b;
    });

    /* --------------------------------------------------------------- render */

    function totalBets() {
      var t = 0;
      for (var k in state.bets) if (Object.prototype.hasOwnProperty.call(state.bets, k)) t += state.bets[k];
      return t;
    }

    function betList() {
      var out = [];
      for (var k in state.bets) if (Object.prototype.hasOwnProperty.call(state.bets, k)) out.push({ id: k, amount: state.bets[k] });
      return out;
    }

    function renderChips() {
      chipBtns.forEach(function (b) {
        b.classList.toggle('rl-on', Number(b.getAttribute('data-chip')) === state.chip);
      });
    }

    function renderBets() {
      var nodes = felt.querySelectorAll('[data-bet]');
      for (var i = 0; i < nodes.length; i++) {
        var id = nodes[i].getAttribute('data-bet');
        var amount = state.bets[id] || 0;
        var mark = nodes[i].querySelector('.rl-chipmark');
        if (amount > 0) {
          mark.style.display = 'flex';
          mark.textContent = fmt(amount);
          nodes[i].classList.add('rl-has');
        } else {
          mark.style.display = 'none';
          nodes[i].classList.remove('rl-has');
        }
      }
      betValue.textContent = fmt(totalBets());
    }

    function renderHistory() {
      var old = history.querySelectorAll('.rl-pill');
      for (var i = 0; i < old.length; i++) history.removeChild(old[i]);
      state.history.forEach(function (n) {
        var pill = el('i', 'rl-pill rl-' + colorOf(n), String(n));
        history.appendChild(pill);
      });
    }

    function updateHud() {
      balValue.textContent = fmt(state.balance);
      betValue.textContent = fmt(totalBets());
      spinBtn.disabled = state.spinning || state.balance <= 0;
      spinBtn.textContent = state.spinning ? STR.spinning : STR.spin;
      fastBtn.classList.toggle('rl-on', state.fast);
      autoBtn.classList.toggle('rl-on', state.autoLeft > 0);
      autoBtn.querySelector('span').textContent = state.autoLeft > 0 ? STR.auto + ' ' + state.autoLeft : STR.auto;
      undoBtn.disabled = state.spinning || state.order.length === 0;
      clearBtn.disabled = state.spinning || totalBets() === 0;
    }

    function banner(text, cls, number) {
      bannerSpan.innerHTML = '';
      if (number != null) {
        bannerSpan.appendChild(el('i', 'rl-pill rl-' + colorOf(number), String(number)));
      }
      if (text) bannerSpan.appendChild(el('span', '', text));
      bannerBox.className = 'rl-banner' + (cls ? ' ' + cls : '');
      bannerBox.style.visibility = (text || number != null) ? 'visible' : 'hidden';
    }

    /* ---------------------------------------------------------------- bets */

    function placeBet(id) {
      if (state.spinning) return;
      var placed = totalBets();
      if (state.balance - placed < state.chip) {
        banner(STR.noCredits);
        sound.error();
        setTimeout(function () { banner(STR.placeBet); }, 1200);
        return;
      }
      state.bets[id] = (state.bets[id] || 0) + state.chip;
      state.order.push(id);
      sound.chip();
      renderBets();
      updateHud();
    }

    undoBtn.addEventListener('click', function () {
      if (state.spinning || !state.order.length) return;
      var id = state.order.pop();
      state.bets[id] -= state.chip;
      if (state.bets[id] <= 0) delete state.bets[id];
      sound.click();
      renderBets();
      updateHud();
    });

    clearBtn.addEventListener('click', function () {
      if (state.spinning) return;
      state.bets = {};
      state.order = [];
      sound.click();
      renderBets();
      updateHud();
    });

    /* ---------------------------------------------------------------- spin */

    var wheelAngle = 0, ballAngle = 0;

    function animate(number, done) {
      var step = 360 / POCKETS;
      var p = WHEEL.indexOf(number);
      var dur = (state.fast || reduced) ? 2000 : 4400;

      wheelAngle += 360 * 4 + Math.floor(Math.random() * 360);
      wheel.style.transition = 'transform ' + dur + 'ms cubic-bezier(.12,.72,.12,1)';
      wheel.style.transform = 'rotate(' + wheelAngle + 'deg)';

      var target = (p * step + wheelAngle) % 360;
      var end = target;
      while (end > ballAngle - 360 * 5) end -= 360;
      ballAngle = end;

      ball.style.transition = 'transform .5s ease-out';
      ball.style.transform = 'translateY(-99px)';
      orbit.style.transition = 'transform ' + (dur + 260) + 'ms cubic-bezier(.14,.6,.2,1)';
      orbit.style.transform = 'rotate(' + ballAngle + 'deg)';

      var tickN = 0;
      var tickTimer = setInterval(function () {
        tickN++;
        sound.tick(700 + Math.random() * 260);
        if (tickN > Math.round(dur / 130)) clearInterval(tickTimer);
      }, 130);

      setTimeout(function () {
        ball.style.transition = 'transform .55s cubic-bezier(.3,.1,.4,1)';
        ball.style.transform = 'translateY(-74px)';
      }, Math.round(dur * 0.58));

      setTimeout(function () {
        clearInterval(tickTimer);
        sound.stop();
        ball.style.transition = 'transform .25s ease-out';
        ball.style.transform = 'translateY(-70px)';
        setTimeout(function () {
          ball.style.transform = 'translateY(-74px)';
          done();
        }, 140);
      }, dur + 320);
    }

    function settle(res, stake) {
      var number = res.number;
      state.number = number;
      var win = typeof res.totalWin === 'number' ? res.totalWin : resolve(betList(), number).totalWin;
      state.lastWin = win;
      if (typeof res.balance === 'number') state.balance = res.balance;
      else state.balance += win;

      state.history.unshift(number);
      state.history = state.history.slice(0, 8);
      renderHistory();

      var nodes = felt.querySelectorAll('[data-bet]');
      for (var i = 0; i < nodes.length; i++) {
        var id = nodes[i].getAttribute('data-bet');
        if (state.bets[id] && betWins(id, number)) {
          nodes[i].classList.add('rl-hit');
          (function (node) { setTimeout(function () { node.classList.remove('rl-hit'); }, 1900); })(nodes[i]);
        }
      }

      if (win > 0) {
        banner(STR.win + ' ' + fmt(win), 'rl-win', number);
        sound.win(win >= stake * 3);
      } else {
        banner(STR.noWin, '', number);
        sound.tone(300, 0.14, 'sine', 0.07);
      }

      state.spinning = false;
      updateHud();
      onEvent({ type: 'result', number: number, color: colorOf(number), win: win, balance: state.balance });
      if (typeof opts.onBalance === 'function') opts.onBalance(state.balance);

      if (state.autoLeft > 0) {
        state.autoLeft--;
        state.bets = {};
        (state.lastBets || []).forEach(function (b) { state.bets[b.id] = b.amount; });
        state.order = state.lastBets ? state.lastBets.map(function (b) { return b.id; }) : [];
        renderBets();
        updateHud();
        if (state.balance >= totalBets() && totalBets() > 0) {
          setTimeout(spin, 800);
        } else {
          state.autoLeft = 0;
          updateHud();
        }
        return;
      }

      setTimeout(function () {
        if (state.spinning) return;
        state.bets = {};
        state.order = [];
        renderBets();
        updateHud();
        banner(STR.placeBet);
      }, 1700);
    }

    function fail(err) {
      state.spinning = false;
      updateHud();
      banner(err && err.code === 'INSUFFICIENT_FUNDS' ? STR.noCredits : STR.tryAgain);
      sound.error();
      onEvent({ type: 'error', message: (err && err.message) || 'spin failed' });
    }

    function spin() {
      if (state.spinning) return;
      var total = totalBets();
      if (!total) {
        banner(STR.noBets);
        sound.error();
        setTimeout(function () { if (!state.spinning) banner(STR.placeBet); }, 1200);
        return;
      }
      if (state.balance < total) {
        banner(STR.noCredits);
        sound.error();
        setTimeout(function () { if (!state.spinning) banner(STR.placeBet); }, 1200);
        return;
      }
      state.lastBets = betList();
      state.spinning = true;
      state.balance -= total;
      updateHud();
      banner(STR.spinning);
      sound.start();

      var req = { bets: betList(), total: total, idempotencyKey: 'roulette-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) };
      var pending;
      try { pending = api.spin(req); } catch (e) { fail(e); return; }
      Promise.resolve(pending).then(function (res) {
        animate(res.number, function () { settle(res, total); });
      }).catch(fail);
    }

    /* ------------------------------------------------------------- controls */

    spinBtn.addEventListener('click', function () { sound.click(); spin(); });

    fastBtn.addEventListener('click', function () {
      state.fast = !state.fast;
      sound.click();
      updateHud();
    });

    autoBtn.addEventListener('click', function () {
      sound.click();
      if (state.autoLeft > 0) {
        state.autoLeft = 0;
        updateHud();
        return;
      }
      if (!totalBets()) {
        banner(STR.noBets);
        setTimeout(function () { banner(STR.placeBet); }, 1200);
        return;
      }
      state.autoLeft = 5;
      updateHud();
      spin();
    });

    /* ----------------------------------------------------------------- boot */

    renderChips();
    renderBets();
    renderHistory();
    banner(STR.placeBet);
    updateHud();

    var session = api.session ? api.session() : Promise.resolve({ balance: 0 });
    Promise.resolve(session).then(function (s) {
      if (s && typeof s.balance === 'number') state.balance = s.balance;
      updateHud();
    }).catch(function () { updateHud(); });

    return {
      version: VERSION,
      spin: spin,
      setApi: function (next) { api = next; },
      setBalance: function (v) { state.balance = v; updateHud(); },
      setChip: function (v) { state.chip = v; renderChips(); },
      setFast: function (on) { state.fast = !!on; updateHud(); },
      autoSpin: function (count) { state.autoLeft = count | 0; updateHud(); if (!state.spinning) spin(); },
      state: function () {
        return {
          balance: state.balance, bets: betList(), total: totalBets(), spinning: state.spinning,
          number: state.number, lastWin: state.lastWin, history: state.history.slice(), fast: state.fast
        };
      },
      destroy: function () { if (root.parentNode) root.parentNode.removeChild(root); }
    };
  }

  global.LuckyRoulette = {
    version: VERSION,
    createRouletteGame: createRouletteGame,
    createDemoApi: createDemoApi,
    strings: STRINGS,
    wheel: WHEEL,
    colorOf: colorOf,
    resolve: resolve
  };
})(typeof window !== 'undefined' ? window : this);
