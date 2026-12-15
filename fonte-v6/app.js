/* Aplicativo: interface, partida, motor, análise, histórico. Depende de ChessCore e Coach. */
(function () {
  'use strict';
  var C = ChessCore;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms); })]); }
  var GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  function glyph(p) { return Pieces.svg(p); }
  var sanPT = Coach.sanPT;
  var LEVELS = {
    // os níveis fracos escolhem entre os melhores lances com "erros humanos" controlados (t = tolerância em centipeões; blunder = chance de um deslize maior)
    iniciante: { label: 'Iniciante', desc: 'Para quem está começando: desenvolve as peças, mas erra com frequência e deixa peças e táticas para você aproveitar.', sf: { skill: 0, movetime: 150, depth: 1, mpv: 14, t: 300, pBlunder: 0.22, pMistake: 0.30, keepMate: false }, int: { depth: 1, timeMs: 800, temperature: 160 } },
    intermediario: { label: 'Intermediário', desc: 'Joga com lógica e pune alguns erros, mas ainda comete imprecisões e deslizes táticos.', sf: { skill: 0, movetime: 200, depth: 4, mpv: 10, t: 90, pBlunder: 0.06, pMistake: 0.16, keepMate: true }, int: { depth: 2, timeMs: 1200, temperature: 70 } },
    avancado: { label: 'Avançado', desc: 'Jogo sólido, pune a maioria dos erros táticos; erra pouco.', sf: { skill: 5, movetime: 350, depth: 8, mpv: 6, t: 45, pBlunder: 0.02, pMistake: 0.07, keepMate: true }, int: { depth: 4, timeMs: 1600, temperature: 20 } },
    especialista: { label: 'Especialista', desc: 'Força máxima disponível no navegador (Stockfish sem limitações).', sf: { skill: 20, movetime: 1500 }, int: { depth: 8, timeMs: 3500, temperature: 0 } }
  };
  var TIMES = { none: { label: 'Sem relógio' }, '5+3': { label: '5 + 3', base: 300000, inc: 3000 }, '10+0': { label: '10 + 0', base: 600000, inc: 0 }, '15+10': { label: '15 + 10', base: 900000, inc: 10000 } };
  var REASONS = { checkmate: 'xeque-mate', stalemate: 'afogamento', insufficient: 'material insuficiente', fifty: 'regra dos 50 lances', threefold: 'tripla repetição', resign: 'abandono', timeout: 'tempo esgotado', agreement: 'acordo de empate', imported: 'partida importada' };
  var CLS_ICON = { 'Brilhante': '!!', 'Melhor jogada': '★', 'Excelente': '!', 'Muito boa': '✓', 'Boa': '•', 'Imprecisão': '?!', 'Erro': '?', 'Erro grave': '??', 'Única jogada possível': '□' };

  // =====================================================================
  // ARMAZENAMENTO LOCAL DE ARQUIVOS (IndexedDB) — guarda o Stockfish local
  // =====================================================================
  var IDB = {
    open: function () {
      return new Promise(function (res, rej) {
        try {
          var rq = indexedDB.open('xadrez-treinador', 1);
          rq.onupgradeneeded = function () { rq.result.createObjectStore('files'); };
          rq.onsuccess = function () { res(rq.result); };
          rq.onerror = function () { rej(rq.error); };
        } catch (e) { rej(e); }
      });
    },
    get: function (k) { return this.open().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction('files', 'readonly').objectStore('files').get(k); t.onsuccess = function () { res(t.result || null); }; t.onerror = function () { rej(t.error); }; }); }); },
    put: function (k, v) { return this.open().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction('files', 'readwrite'); tx.objectStore('files').put(v, k); tx.oncomplete = function () { res(true); }; tx.onerror = function () { rej(tx.error); }; }); }); },
    del: function (k) { return this.open().then(function (db) { return new Promise(function (res) { var tx = db.transaction('files', 'readwrite'); tx.objectStore('files').delete(k); tx.oncomplete = function () { res(true); }; tx.onerror = function () { res(false); }; }); }); }
  };

  // =====================================================================
  // MOTOR: Stockfish local (arquivo do usuário) > Stockfish via cdnjs (só com permissão) > motor interno
  // =====================================================================
  // escolha "humana" para os níveis mais fracos: sorteia entre as linhas do motor, preferindo as melhores,
  // com tolerância t (centipeões) e uma pequena chance de deslize maior; nunca joga um lance ilegal
  function humanPick(lines, L) {
    var cps = lines.map(function (l) { return Coach.cpOf(l.score); }), best = cps[0];
    if (L.keepMate && lines[0].score && lines[0].score.mate > 0) return lines[0].bestmove;   // níveis acima do iniciante não deixam escapar mate
    var pool = lines.map(function (l, i) { return { u: l.bestmove, loss: Math.max(0, best - cps[i]) }; });
    var pickIn = function (lo, hi) { var c = pool.filter(function (p) { return p.loss >= lo && p.loss <= hi; }); return c.length ? c[Math.floor(Math.random() * c.length)].u : null; };
    var x0 = Math.random();
    if (x0 < (L.pBlunder || 0)) { var b = pickIn(200, 900); if (b) return b; }                       // deslize grave (perde material)
    else if (x0 < (L.pBlunder || 0) + (L.pMistake || 0)) { var mm = pickIn(70, 260); if (mm) return mm; } // erro médio
    var w = pool.map(function (p) { return p.loss > 900 ? 0 : Math.exp(-p.loss / (L.t || 1)); }), tot = w.reduce(function (s, x) { return s + x; }, 0), x = Math.random() * tot;
    for (var i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i].u; }
    return pool[0].u;
  }
  // monta o código do worker do Stockfish.js (WASM) com o binário embutido; null se o formato do arquivo não for reconhecido
  function sfWorkerSource(jsText, wasmB64) {
    var mark = 'u=function(n){r={locateFile';
    if (!jsText || jsText.indexOf(mark) < 0 || !wasmB64) return null;
    var js = jsText.replace(mark, 'u=function(n){r={wasmBinary:self.__SF_WASM,locateFile');
    var pre = 'self.__SF_WASM=(function(b){var s=atob(b),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;})("';
    return new Blob([pre, wasmB64, '");\n', js], { type: 'text/javascript' });
  }
  var QUALITY = { rapida: { label: 'Rápida', ms: 800, depth: 12, intMs: 500 }, normal: { label: 'Normal', ms: 1500, depth: 14, intMs: 900 }, profunda: { label: 'Profunda', ms: 4000, depth: 18, intMs: 2000 } };
  // parâmetros efetivos de análise (presets ou valores personalizados)
  // o Stockfish 18 (WebAssembly) chega bem mais fundo no mesmo tempo: o limite de profundidade sobe, o tempo continua o mesmo
  function anParams() { var p = anParams0(); if (Engine.isModern && Engine.isModern() && App.settings.quality !== 'custom') p = { label: p.label, ms: p.ms, depth: p.depth + 8, intMs: p.intMs }; return p; }
  function anParams0() {
    var s = App.settings, q = QUALITY[s.quality] || QUALITY.normal;
    if (s.quality === 'custom') return { depth: s.depth || 14, ms: s.maxMs || 2000, intMs: Math.min(3000, s.maxMs || 2000) };
    return q;
  }
  var RELIABLE_DEPTH = 12;
  var Engine = {
    kind: 'carregando', name: '', listeners: [], sf: null, sfHandlers: [], sfQueue: Promise.resolve(), iwPending: {}, iwId: 0, multipv: 1, busy: 0,
    cleanName: function () { var n = this.name || ''; var m = n.match(/Stockfish(\.js)?\s*([\d.]+)/i); return m ? 'Stockfish ' + m[2] : (n.split(' by ')[0] || 'Stockfish'); },
    label: function () { return this.kind === 'stockfish' ? this.cleanName() + ' (arquivo local)' : (this.kind === 'bundled' ? (this.name ? this.cleanName() : 'Stockfish 11') + ' (embutido)' : (this.kind === 'cdn' ? (this.name ? this.cleanName() : 'Stockfish 10') + ' (cdnjs)' : (this.kind === 'interno' ? 'Motor interno (heurístico)' : 'carregando…'))); },
    shortLabel: function () { return this.isSF() ? 'Stockfish' + (/\d+/.test(this.name) ? ' ' + this.name.match(/\d+/)[0] : '') : (this.kind === 'interno' ? 'Motor interno' : 'carregando…'); },
    isSF: function () { return this.kind === 'stockfish' || this.kind === 'cdn' || this.kind === 'bundled'; },
    onChange: function (fn) { this.listeners.push(fn); },
    setKind: function (k) { this.kind = k; this.listeners.forEach(function (f) { f(k); }); },
    setBusy: function (d) { this.busy = Math.max(0, this.busy + d); this.listeners.forEach(function (f) { f(Engine.kind); }); },
    // confiabilidade de um resultado: só o Stockfish com profundidade suficiente sustenta "melhor jogada"
    // memória da tabela de transposição: menor em celulares, para não pesar
    isModern: function () { return this.isSF() && /Stockfish\s*(1[2-9]|[2-9]\d)/i.test(this.name || ''); },
    hashMb: function () { var mob = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '') || (navigator.deviceMemory && navigator.deviceMemory <= 4); return mob ? 16 : 64; },
    reliable: function (r) { return !!(r && r.sf && (r.depth || 0) >= RELIABLE_DEPTH); },
    init: function () {
      var self = this;
      var src = document.getElementById('core-src').textContent +
        '\nself.onmessage=function(e){var d=e.data;try{var r=ChessCore.think(d.fen,d.opts);self.postMessage({id:d.id,ok:true,r:r});}catch(err){self.postMessage({id:d.id,ok:false,err:String(err&&err.message||err)});}};';
      try {
        this.iw = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        this.iw.onmessage = function (e) { var p = self.iwPending[e.data.id]; if (!p) return; delete self.iwPending[e.data.id]; if (e.data.ok) p.res(e.data.r); else p.rej(new Error(e.data.err)); };
      } catch (e) { this.iw = null; }
      return this.startBest();
    },
    // escolhe o melhor motor disponível sem fazer chamadas externas não autorizadas
    startBest: async function () {
      this.stopSF();
      this.setKind('carregando');
      var file = null;
      try { file = await withTimeout(IDB.get('stockfish'), 4000); } catch (e) { file = null; }
      if (file && file.js) {
        var ok = await this.startFromFile(file);
        if (ok) return;
      }
      var ok1 = await this.startBundled();
      if (ok1) return;
      if (App.settings.allowCdn) {
        var ok2 = await this.startWorker("importScripts('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');", 'cdn', true);
        if (ok2) return;
      }
      this.setKind('interno');
    },
    // motor embutido: primeiro o Stockfish 18 (WebAssembly), depois o Stockfish 11 (asm.js) como reserva
    startBundled: async function () {
      var j18 = document.getElementById('sf18-js'), w18 = document.getElementById('sf18-wasm');
      if (j18 && w18 && w18.textContent.length > 100000 && typeof WebAssembly === 'object') {
        try {
          // arquivo offline: o .wasm vai DENTRO do worker (em base64) e é entregue ao motor como wasmBinary,
          // porque workers criados a partir de blob não enxergam o "#" do endereço nem buscam arquivos em file://
          var src = sfWorkerSource(j18.textContent, w18.textContent.replace(/\s+/g, ''));
          if (src && await this.startWorker(URL.createObjectURL(src), 'bundled', false)) return true;
        } catch (e) { this.sfError = 'Stockfish 18: ' + e.message; }
      } else if (location.protocol !== 'file:' && typeof WebAssembly === 'object') {
        if (await this.startWorker('engine/stockfish-18-lite-single.js', 'bundled', false)) return true;
      }
      return this.startSF11();
    },
    startSF11: function () {
      var emb = document.getElementById('sf-embedded');
      if (emb && emb.textContent.length > 100000) return this.startWorker(URL.createObjectURL(new Blob([emb.textContent], { type: 'text/javascript' })), 'bundled', false);
      if (location.protocol === 'file:') return Promise.resolve(false);
      return this.startWorker('engine/stockfish.asm.js', 'bundled', false);
    },
    startFromFile: function (file) {
      // motor WASM do Stockfish.js carregado pelo usuário: mesma técnica do arquivo offline (wasm entregue direto ao motor)
      if (file.wasm && typeof file.jsText === 'string') { var s0 = sfWorkerSource(file.jsText, file.wasmB64); if (s0) { this.localName = file.name || 'stockfish.js'; return this.startWorker(URL.createObjectURL(s0), 'stockfish', false); } }
      var jsUrl = URL.createObjectURL(file.js instanceof Blob ? file.js : new Blob([file.js], { type: 'text/javascript' }));
      var url = jsUrl;
      // o Stockfish.js lê o endereço do .wasm no "#" do worker (",worker" é reservado às sub-linhas de execução)
      if (file.wasm) { var wUrl = URL.createObjectURL(file.wasm instanceof Blob ? file.wasm : new Blob([file.wasm], { type: 'application/wasm' })); url = jsUrl + '#' + encodeURIComponent(wUrl); }
      this.localName = file.name || 'stockfish.js';
      return this.startWorker(url, 'stockfish', false);
    },
    stopSF: function () { if (this.sf) { try { this.sf.terminate(); } catch (e) { } } this.sf = null; this.sfHandlers.slice().forEach(function (h) { h('__broken__'); }); this.sfHandlers = []; this.sfQueue = Promise.resolve(); },
    // urlOrSrc: URL de worker (arquivo local) ou código (cdn)
    startWorker: function (urlOrSrc, kind, isSrc) {
      var self = this;
      return new Promise(function (resolve) {
        var done = false, w;
        function finish(ok, why) {
          if (done) return; done = true;
          if (!ok) { self.sfError = why; try { w && w.terminate(); } catch (e) { } if (self.sf === w) self.sf = null; resolve(false); return; }
          self.sfError = null; self.setKind(kind); resolve(true);
        }
        try {
          w = new Worker(isSrc ? URL.createObjectURL(new Blob([urlOrSrc], { type: 'text/javascript' })) : urlOrSrc);
        } catch (e) { finish(false, e.message); return; }
        self.sf = w; self.name = '';
        w.onerror = function (ev) { if (!done) finish(false, (ev && ev.message) || 'o arquivo não pôde ser executado como motor'); else if (self.sf === w) self.sfBroken(); };
        w.onmessage = function (e) {
          var raw = typeof e.data === 'string' ? e.data : (e.data && typeof e.data.data === 'string' ? e.data.data : '');
          raw.split('\n').forEach(function (line) {
            line = line.trim(); if (!line) return;
            if (line.indexOf('id name ') === 0) self.name = line.slice(8).replace(/\s+(64|POPCNT|BMI2).*$/i, '').trim();
            if (line === 'uciok') { try { w.postMessage('setoption name Hash value ' + Engine.hashMb()); } catch (e) { } w.postMessage('isready'); }
            else if (line === 'readyok' && !done) finish(true);
            self.sfHandlers.slice().forEach(function (h) { h(line); });
          });
        };
        w.postMessage('uci');
        setTimeout(function () { finish(false, 'o motor não respondeu ao protocolo UCI'); }, 25000);
      });
    },
    sfBroken: function () { var w = this.sf; this.sf = null; try { w.terminate(); } catch (e) { } this.setKind('interno'); this.sfHandlers.slice().forEach(function (h) { h('__broken__'); }); },
    sfRun: function (cmds, movetime, onInfo) {
      var self = this;
      var run = function () {
        return new Promise(function (res, rej) {
          if (!self.sf) { rej(new Error('stockfish indisponível')); return; }
          var info = {}, t1, t2;
          var h = function (line) {
            if (line === '__broken__') { cleanup(); rej(new Error('stockfish falhou')); return; }
            if (line.indexOf('info') === 0 && line.indexOf(' pv ') > 0) {
              var tk = line.split(' '), sc = null;
              var mi = tk.indexOf('multipv'), k = mi >= 0 ? +tk[mi + 1] : 1;
              var o = info[k] || (info[k] = {});
              var di = tk.indexOf('depth'); if (di >= 0) o.depth = +tk[di + 1];
              var si = tk.indexOf('score');
              if (si >= 0) { if (tk[si + 1] === 'cp') sc = { cp: +tk[si + 2] }; else if (tk[si + 1] === 'mate') sc = { mate: +tk[si + 2] }; }
              if (sc && tk[si + 3] !== 'lowerbound' && tk[si + 3] !== 'upperbound') o.score = sc;
              var pi = tk.indexOf('pv'); if (pi >= 0) { var pvv = []; for (var q2 = pi + 1; q2 < tk.length && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(tk[q2]); q2++) pvv.push(tk[q2]); o.pv = pvv; }
              if (onInfo && k === 1) { try { onInfo(o.depth || 0); } catch (e) { } }
            } else if (line.indexOf('bestmove') === 0) {
              cleanup();
              var bm = line.split(' ')[1], a = info[1] || {}, b = info[2];
              var r = { bestmove: bm === '(none)' ? null : bm, score: a.score || { cp: 0 }, pv: a.pv || (bm ? [bm] : []), depth: a.depth || 0 };
              if (b && b.pv && b.pv.length && b.pv[0] !== r.bestmove) r.second = { bestmove: b.pv[0], score: b.score || { cp: 0 }, pv: b.pv, depth: b.depth || 0 };
              r.lines = Object.keys(info).map(Number).sort(function (x, y) { return x - y; }).map(function (k) { var o = info[k]; return o.pv && o.pv.length ? { bestmove: o.pv[0], score: o.score || { cp: 0 }, pv: o.pv, depth: o.depth || 0 } : null; }).filter(Boolean);
              res(r);
            }
          };
          function cleanup() { clearTimeout(t1); clearTimeout(t2); var i = self.sfHandlers.indexOf(h); if (i >= 0) self.sfHandlers.splice(i, 1); }
          self.sfHandlers.push(h);
          cmds.forEach(function (c) { self.sf.postMessage(c); });
          t1 = setTimeout(function () { if (self.sf) self.sf.postMessage('stop'); }, movetime + 4000);
          t2 = setTimeout(function () { cleanup(); rej(new Error('stockfish não respondeu')); }, movetime + 15000);
        });
      };
      var p = this.sfQueue.then(run);
      this.sfQueue = p.catch(function () { });
      return p;
    },
    // pos: {fen, startFen, moves[]}; mode: 'play' | 'analysis' | 'hint' | 'teach'
    analyze: function (pos, mode, level, onInfo) {
      var self = this;
      this.setBusy(1);
      var done = function (r) { self.setBusy(-1); return r; };
      if (this.isSF() && this.sf) {
        var q = anParams();
        var L = mode === 'play' ? LEVELS[level].sf : (mode === 'analysis' ? { skill: 20, movetime: q.ms, depth: q.depth } : (mode === 'teach' ? { skill: 20, movetime: Math.round(q.ms * 2), depth: q.depth + 2 } : mode === 'eval' ? { skill: 20, movetime: Math.round(q.ms * 2.5), depth: q.depth } : { skill: 20, movetime: Math.min(1500, q.ms), depth: Math.min(14, q.depth) }));
        var mpv = mode === 'analysis' ? 3 : (mode === 'teach' ? 5 : (mode === 'play' && L.mpv ? L.mpv : 1));
        var cmds = ['setoption name Skill Level value ' + L.skill];
        if (mpv !== this.multipv) { cmds.push('setoption name MultiPV value ' + mpv); this.multipv = mpv; }
        cmds.push('position fen ' + pos.startFen + (pos.moves.length ? ' moves ' + pos.moves.join(' ') : ''));
        cmds.push('go ' + (L.depth ? 'depth ' + L.depth + ' ' : '') + 'movetime ' + L.movetime);
        return this.sfRun(cmds, L.movetime, onInfo).then(function (r) {
          var g = new C.Game(pos.fen);
          if (r.bestmove && !g.moveFromUci(r.bestmove)) throw new Error('lance inválido do motor');
          if (r.second && !g.moveFromUci(r.second.bestmove)) delete r.second;
          if (r.lines) r.lines = r.lines.filter(function (l) { return !!g.moveFromUci(l.bestmove); });
          if (mode === 'play' && L.mpv && r.lines && r.lines.length > 1) r.bestmove = humanPick(r.lines, L);
          r.engine = self.label(); r.sf = true; r.reliable = self.reliable(r); return done(r);
        }).catch(function (err) {
          if (mode === 'analysis' && !pos._retry && self.sf) { pos._retry = true; self.setBusy(-1); return self.analyze(pos, mode, level, onInfo); }
          return self._internal(pos, mode, level).then(done);
        });
      }
      return this._internal(pos, mode, level).then(done);
    },
    // verificação: avalia lances específicos NA MESMA BUSCA (searchmoves), para comparar o lance jogado com o melhor de forma justa
    verify: function (pos, ucis, depth, movetime) {
      var self = this;
      if (!(this.isSF() && this.sf)) return Promise.reject(new Error('stockfish indisponível'));
      var list = ucis.filter(function (u, i) { return u && ucis.indexOf(u) === i; });
      var cmds = ['setoption name Skill Level value 20', 'setoption name MultiPV value ' + list.length];
      this.multipv = list.length;
      cmds.push('position fen ' + pos.startFen + (pos.moves.length ? ' moves ' + pos.moves.join(' ') : ''));
      cmds.push('go depth ' + depth + ' movetime ' + movetime + ' searchmoves ' + list.join(' '));
      this.setBusy(1);
      return this.sfRun(cmds, movetime).then(function (r) {
        self.setBusy(-1);
        var out = {}; (r.lines || []).forEach(function (l) { if (list.indexOf(l.bestmove) >= 0 && !out[l.bestmove]) out[l.bestmove] = { s: l.score, pv: l.pv.slice(0, 12), d: l.depth || r.depth }; });
        return out;
      }, function (e) { self.setBusy(-1); throw e; });
    },
    // professor virtual: linhas principais da posição (força máxima), usadas para comentar o lance do aluno
    watch: function (pos, mpv, movetime, depth) {
      var self = this;
      if (!(this.isSF() && this.sf)) return Promise.reject(new Error('stockfish indisponível'));
      var cmds = ['setoption name Skill Level value 20'];
      if (mpv !== this.multipv) { cmds.push('setoption name MultiPV value ' + mpv); this.multipv = mpv; }
      cmds.push('position fen ' + pos.startFen + (pos.moves.length ? ' moves ' + pos.moves.join(' ') : ''));
      cmds.push('go depth ' + depth + ' movetime ' + movetime);
      return this.sfRun(cmds, movetime).then(function (r) {
        var g = new C.Game(pos.fen);
        return (r.lines || []).filter(function (l) { return !!g.moveFromUci(l.bestmove); }).map(function (l) { return { u: l.bestmove, s: l.score, pv: l.pv.slice(0, 12), d: l.depth }; });
      });
    },
    _internal: function (pos, mode, level) {
      var q = anParams();
      var L = mode === 'play' ? LEVELS[level].int : { timeMs: mode === 'analysis' ? q.intMs : (mode === 'teach' ? 1300 : 700), depth: mode === 'analysis' ? 8 : 6, temperature: 0 };
      var opts = { startFen: pos.startFen, moves: pos.moves, depth: L.depth, timeMs: L.timeMs, temperature: L.temperature || 0, multipv: mode === 'analysis' ? 2 : 1, lines: mode === 'teach' ? 5 : 0 };
      var p = this.iw ? this.internal(pos.fen, opts) : new Promise(function (res) { setTimeout(function () { res(C.think(pos.fen, opts)); }, 20); });
      return p.then(function (r) { r.engine = 'Motor interno (heurístico)'; r.sf = false; r.reliable = false; return r; });
    },
    internal: function (fen, opts) {
      var self = this;
      return new Promise(function (res, rej) { var id = ++self.iwId; self.iwPending[id] = { res: res, rej: rej }; self.iw.postMessage({ id: id, fen: fen, opts: opts }); });
    }
  };

  // =====================================================================
  // ARMAZENAMENTO: banco de dados do artifact (privado por pessoa) ou navegador
  // =====================================================================
  var LS_KEY = 'xadrez-treinador-v1';
  var Store = {
    mode: 'local', games: [], meta: { kind: 'meta', id: 'meta-treino', training: {} }, col: null, listeners: [], synced: false,
    // junta dois registros de progresso sem nunca apagar o que já foi feito (aulas, histórico de aulas e treino)
    mergeMeta: function (a, b) {
      a = a || {}; b = b || {}; var out = Object.assign({}, a, b);
      out.kind = 'meta'; out.id = 'meta-treino'; out.updated = Math.max(a.updated || 0, b.updated || 0);
      var ta = a.training || {}, tb = b.training || {}; out.training = {};
      Object.keys(ta).concat(Object.keys(tb)).forEach(function (k) { var x = ta[k], y = tb[k]; out.training[k] = !x ? y : (!y ? x : ((y.last || 0) >= (x.last || 0) ? y : x)); });
      var aa = a.academy || {}, ab = b.academy || {}, pa = aa.prog || {}, pb = ab.prog || {}, prog = {};
      var score = function (p) { if (!p) return -1; var ex = p.ex || {}, wy = p.why || {}; return (p.done ? 1 : 0) * 10 + (ex.n ? ex.first / ex.n : 1) * 0.6 + (wy.n ? wy.ok / wy.n : 1) * 0.4; };
      Object.keys(pa).concat(Object.keys(pb)).forEach(function (k) { var x = pa[k], y = pb[k]; var best = score(y) > score(x) ? y : x; if (best) { best = JSON.parse(JSON.stringify(best)); best.attempts = Math.max((x && x.attempts) || 0, (y && y.attempts) || 0); best.last = Math.max((x && x.last) || 0, (y && y.last) || 0); prog[k] = best; } });
      var seen = {}, log = [];
      (aa.log || []).concat(ab.log || []).forEach(function (e) { var key = e.id + '|' + e.date; if (!seen[key]) { seen[key] = 1; log.push(e); } });
      log.sort(function (x, y) { return x.date - y.date; });
      out.academy = { prog: prog, log: log.slice(-500) };
      if (a.seenVersion || b.seenVersion) out.seenVersion = [a.seenVersion, b.seenVersion].filter(Boolean).sort(function (x, y) { return parseFloat(y) - parseFloat(x); })[0];
      return out;
    },
    loadMeta: function () { try { var raw = localStorage.getItem(LS_KEY + '-meta'); if (raw) this.meta = Object.assign(this.meta, JSON.parse(raw)); } catch (e) { } },
    saveMeta: async function () {
      this.meta.updated = Date.now();
      try { localStorage.setItem(LS_KEY + '-meta', JSON.stringify(this.meta)); } catch (e) { }
      if (this.col && this.synced) {
        try {
          try { // junta com o que já está na conta (outro aparelho ou outra aba podem ter salvo aulas)
            var cur = await withTimeout(this.col.doc('meta-treino').get(), 8000), rd = cur && (typeof cur.data === 'function' ? cur.data() : cur);
            if (rd && rd.kind === 'meta') this.meta = this.mergeMeta(rd, this.meta);
          } catch (e1) { }
          await this.col.doc('meta-treino').set(JSON.parse(JSON.stringify(this.meta)));
          try { localStorage.setItem(LS_KEY + '-meta', JSON.stringify(this.meta)); } catch (e) { }
        } catch (e) { }
      }
    },
    onChange: function (f) { this.listeners.push(f); },
    emit: function () { var s = this; this.listeners.forEach(function (f) { f(s); }); },
    loadLocal: function () { try { var raw = localStorage.getItem(LS_KEY); return raw ? JSON.parse(raw) : []; } catch (e) { return []; } },
    saveLocal: function () { try { localStorage.setItem(LS_KEY, JSON.stringify(this.games)); return true; } catch (e) { return false; } },
    init: function () {
      var self = this;
      this.games = this.loadLocal(); this.loadMeta(); this.sort(); this.emit();
      return (async function () {
        try {
          for (var i = 0; i < 100 && !(window.claude && typeof window.claude.use === 'function'); i++) await sleep(100);
          if (!(window.claude && typeof window.claude.use === 'function')) { self.synced = true; self.emit(); return; }
          var user = await withTimeout(window.claude.use('user'), 10000);
          var db = await withTimeout(window.claude.use('db'), 10000);
          if (!user || !db) return;
          var uid = await withTimeout(user.id(), 10000);
          if (!uid) return;
          self.col = db.collection('data/users/' + uid);
          var snap = await withTimeout(self.col.get(), 10000);
          var all = snap.docs.map(function (d) { return d.data(); });
          var remote = all.filter(function (x) { return x && x.kind === 'game'; });
          var rmeta = all.filter(function (x) { return x && x.kind === 'meta'; })[0];
          // junta o progresso da conta com o deste navegador: nenhuma aula concluída se perde, em nenhum dos dois lados
          var merged = self.mergeMeta(rmeta ? JSON.parse(JSON.stringify(rmeta)) : {}, self.meta);
          self.meta = merged;
          if (!rmeta || JSON.stringify(rmeta) !== JSON.stringify(merged)) { try { await self.col.doc('meta-treino').set(JSON.parse(JSON.stringify(merged))); } catch (e) { } }
          try { localStorage.setItem(LS_KEY + '-meta', JSON.stringify(self.meta)); } catch (e) { }
          var byId = {};
          self.games.forEach(function (g) { byId[g.id] = g; });
          remote.forEach(function (g) { byId[g.id] = JSON.parse(JSON.stringify(g)); });
          // envia para a nuvem partidas que só existiam neste navegador
          var localOnly = self.games.filter(function (g) { return !remote.some(function (r) { return r.id === g.id; }); });
          self.games = Object.keys(byId).map(function (k) { return byId[k]; });
          self.mode = 'nuvem'; self.synced = true; self.sort(); self.saveLocal(); self.emit();
          for (var j = 0; j < localOnly.length; j++) { try { await self.col.doc(localOnly[j].id).set(localOnly[j]); } catch (e) { } }
        } catch (e) { self.col = null; self.mode = 'local'; self.synced = true; self.emit(); }
      })();
    },
    sort: function () { this.games.sort(function (a, b) { return (a.date || 0) - (b.date || 0); }); },
    save: async function (rec) {
      var i = this.games.findIndex(function (g) { return g.id === rec.id; });
      if (i >= 0) this.games[i] = rec; else this.games.push(rec);
      this.sort(); this.saveLocal(); this.emit();
      if (this.col) { try { await this.col.doc(rec.id).set(JSON.parse(JSON.stringify(rec))); } catch (e) { if (e && e.code === 'quota_exceeded') toast('Limite de armazenamento atingido: exclua partidas antigas.'); } }
    },
    remove: async function (id) {
      this.games = this.games.filter(function (g) { return g.id !== id; });
      this.saveLocal(); this.emit();
      if (this.col) { try { await this.col.doc(id).delete(); } catch (e) { } }
    }
  };

  // =====================================================================
  // TABULEIRO
  // =====================================================================
  function Board(el, opts) {
    this.el = el; this.opts = opts || {}; this.orient = 'w'; this.pos = new Array(64).fill('');
    this.uid = 'bd' + (Board.n = (Board.n || 0) + 1); this.hl = {}; this.arrows = []; this.sel = null; this.targets = []; this.interactive = false;
    this.build();
    var self = this;
    el.addEventListener('pointerdown', function (e) { self.down(e); });
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); }).observe(el);
    this.resize();
  }
  var B = Board.prototype;
  B.build = function () {
    this.el.innerHTML = '';
    this.sqEls = [];
    for (var d = 0; d < 64; d++) { var s = document.createElement('div'); s.className = 'sq'; this.el.appendChild(s); this.sqEls.push(s); }
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8'); this.svg.setAttribute('class', 'arrows'); this.svg.setAttribute('aria-hidden', 'true');
    this.el.appendChild(this.svg);
  };
  B.resize = function () { var w = this.el.clientWidth; if (w) this.el.style.setProperty('--sq', (w / 8) + 'px'); };
  B.toSq = function (d) { return this.orient === 'w' ? d : 63 - d; };
  B.toD = function (sq) { return this.orient === 'w' ? sq : 63 - sq; };
  B.setOrientation = function (o) { this.orient = o; this.render(); };
  B.set = function (pos, hl, arrows, extra) { this.pos = pos.slice(); this.hl = hl || {}; this.arrows = arrows || []; this.extra = extra || {}; this.render(); };
  B.render = function () {
    var hl = this.hl, tg = {};
    this.targets.forEach(function (t) { tg[t.to] = t.capture ? 'cap' : 'mv'; });
    for (var d = 0; d < 64; d++) {
      var sq = this.toSq(d), el = this.sqEls[d], r = sq >> 3, f = sq & 7;
      var cls = 'sq ' + (((r + f) & 1) ? 'dark' : 'light');
      if (hl.last && (hl.last[0] === sq || hl.last[1] === sq)) cls += ' last';
      if (this.sel === sq) cls += ' sel';
      if (hl.check === sq) cls += ' check';
      if (hl.hint === sq) cls += ' hint';
      if (tg[sq]) cls += ' tg-' + tg[sq];
      var exx = this.extra || {};
      if (exx.hl && exx.hl.indexOf(sq) >= 0) cls += ' hlsq';
      if (exx.selsq && exx.selsq.indexOf(sq) >= 0) cls += ' clk';
      el.className = cls;
      el.dataset.sq = sq;
      var html = '';
      var dr = d >> 3, dc = d & 7;
      if (App.settings.coords !== false) {
        if (dc === 0) html += '<span class="co rk">' + (8 - r) + '</span>';
        if (dr === 7) html += '<span class="co fl">' + 'abcdefgh'[f] + '</span>';
      }
      var p = this.pos[sq];
      if (p) html += '<span class="pc" data-p="' + p + '">' + glyph(p) + '</span>';
      var ex = this.extra || {};
      if (ex.rings && ex.rings.indexOf(sq) >= 0) html += '<span class="ring"></span>';
      if (ex.badge && ex.badge.sq === sq) html += '<span class="cbadge c-' + ex.badge.key + '" title="' + esc(ex.badge.label || '') + '">' + esc(ex.badge.icon) + '</span>';
      el.innerHTML = html;
      el.setAttribute('aria-label', 'abcdefgh'[f] + (8 - r) + (p ? ' ' + (C.isWhite(p) ? 'branco' : 'preto') : ''));
    }
    this.drawArrows();
  };
  B.drawArrows = function () {
    var self = this, s = '';
    var colors = { best: '#2f9e5b', played: '#d9822b', bad: '#d0412f', hint: '#3b7dd8', var: '#3b7dd8', refut: '#d0412f', threat: '#c2185b', alt: '#8e6bbf' };
    s += '<defs>';
    Object.keys(colors).forEach(function (k) { s += '<marker id="' + self.uid + '-ah-' + k + '" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L4,2 L0,4 z" fill="' + colors[k] + '"/></marker>'; });
    s += '</defs>';
    this.arrows.forEach(function (a) {
      var A = self.toD(a.from), Bd = self.toD(a.to);
      var x1 = (A & 7) + 0.5, y1 = (A >> 3) + 0.5, x2 = (Bd & 7) + 0.5, y2 = (Bd >> 3) + 0.5;
      var dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy) || 1;
      x2 -= dx / len * 0.32; y2 -= dy / len * 0.32;
      var dash = (a.color === 'threat' || a.color === 'refut' || a.dashed) ? ' stroke-dasharray="0.28 0.16"' : '';
      s += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + colors[a.color] + '" stroke-width="' + (a.thin ? 0.11 : 0.16) + '"' + dash + ' stroke-linecap="round" opacity="' + (a.faint ? 0.55 : 0.88) + '" marker-end="url(#' + self.uid + '-ah-' + a.color + ')"/>';
    });
    this.svg.innerHTML = s;
  };
  B.pieceEl = function (sq) { return this.sqEls[this.toD(sq)].querySelector('.pc'); };
  B.animate = function (list) {
    var self = this;
    list.forEach(function (mv) {
      var pc = self.pieceEl(mv.to); if (!pc) return;
      var a = self.sqEls[self.toD(mv.from)].getBoundingClientRect(), b = self.sqEls[self.toD(mv.to)].getBoundingClientRect();
      pc.style.transition = 'none';
      pc.style.transform = 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px)';
      pc.getBoundingClientRect();
      requestAnimationFrame(function () { pc.style.transition = 'transform 0.2s ease'; pc.style.transform = ''; });
    });
  };
  B.sqFromPoint = function (x, y) {
    var el = document.elementFromPoint(x, y); if (!el) return null;
    var s = el.closest && el.closest('.sq'); if (!s || !this.el.contains(s)) return null;
    return +s.dataset.sq;
  };
  B.select = function (sq) { this.sel = sq; this.targets = this.opts.targetsFor ? this.opts.targetsFor(sq) : []; this.render(); };
  B.clearSel = function () { if (this.sel === null && !this.targets.length) return; this.sel = null; this.targets = []; this.render(); };
  B.down = function (e) {
    if (!this.interactive) return;
    if (e.button !== undefined && e.button !== 0) return;
    var sq = this.sqFromPoint(e.clientX, e.clientY); if (sq === null) return;
    e.preventDefault();
    if (this.clickMode) { if (this.opts.onSquare) this.opts.onSquare(sq); return; }
    if (this.sel !== null && this.targets.some(function (t) { return t.to === sq; })) { var f = this.sel; this.clearSel(); this.opts.onMove(f, sq, true); return; }
    if (this.opts.canSelect && this.opts.canSelect(sq)) {
      var wasSel = this.sel === sq;
      this.select(sq);
      this.startDrag(e, sq, wasSel);
      return;
    }
    this.clearSel();
  };
  B.startDrag = function (e, sq, wasSel) {
    var self = this, x0 = e.clientX, y0 = e.clientY, ghost = null, moved = false, pid = e.pointerId;
    var orig = this.pieceEl(sq), size = this.el.clientWidth / 8;
    try { this.el.setPointerCapture(pid); } catch (er) { }
    function mv(ev) {
      if (ev.pointerId !== pid) return;
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 5) {
        moved = true;
        ghost = document.createElement('div'); ghost.className = 'drag-ghost';
        ghost.style.width = ghost.style.height = size + 'px'; ghost.style.setProperty('--sq', size + 'px');
        ghost.innerHTML = orig ? orig.outerHTML : '';
        document.body.appendChild(ghost);
        if (orig) orig.style.opacity = '0.3';
      }
      if (ghost) ghost.style.transform = 'translate(' + (ev.clientX - size / 2) + 'px,' + (ev.clientY - size / 2) + 'px)';
    }
    function up(ev) {
      if (ev.pointerId !== pid) return;
      self.el.removeEventListener('pointermove', mv); self.el.removeEventListener('pointerup', up); self.el.removeEventListener('pointercancel', up);
      try { self.el.releasePointerCapture(pid); } catch (er) { }
      if (ghost) ghost.remove();
      if (orig) orig.style.opacity = '';
      var to = self.sqFromPoint(ev.clientX, ev.clientY);
      if (moved) {
        if (to !== null && to !== sq && self.targets.some(function (t) { return t.to === to; })) { self.sel = null; self.targets = []; self.opts.onMove(sq, to, false); }
        else if (to !== sq) self.clearSel();
      } else if (wasSel) self.clearSel();
    }
    this.el.addEventListener('pointermove', mv); this.el.addEventListener('pointerup', up); this.el.addEventListener('pointercancel', up);
  };

  // =====================================================================
  // UTILIDADES DE INTERFACE
  // =====================================================================
  function toast(msg, ms) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, ms || 3200);
  }
  function dialog(title, html, buttons) {
    return new Promise(function (res) {
      var m = $('#modal');
      m.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h3 id="dlg-t">' + esc(title) + '</h3><div class="dlg-b">' + html + '</div><div class="dlg-a"></div></div>';
      var a = $('.dlg-a', m);
      buttons.forEach(function (b) {
        var el = document.createElement('button'); el.className = 'btn ' + (b.primary ? 'primary' : (b.danger ? 'danger' : 'ghost')); el.textContent = b.label;
        el.onclick = function () { var val = b.value; if (b.collect) val = b.collect(m); m.classList.remove('open'); res(val); };
        a.appendChild(el);
      });
      m.classList.add('open');
      var f = $('.btn.primary', m) || $('.btn', m); if (f) f.focus();
    });
  }
  function closeModal() { $('#modal').classList.remove('open'); }
  function fmtClock(ms) {
    ms = Math.max(0, ms); var s = Math.ceil(ms / 1000);
    if (ms < 10000) return (ms / 1000).toFixed(1);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function fmtDate(t) { var d = new Date(t); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function clsBadge(cls) { return '<span class="badge c-' + Coach.CLASS_KEY[cls] + '"><b>' + CLS_ICON[cls] + '</b> ' + esc(cls) + '</span>'; }
  function uid() { return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function resultText(rec) {
    var r = rec.result, uc = rec.userColor;
    if (r === '1/2-1/2') return 'Empate';
    if (r === '*') return 'Sem resultado';
    var userWon = (r === '1-0' && uc === 'w') || (r === '0-1' && uc === 'b');
    return userWon ? 'Vitória' : 'Derrota';
  }

  var tip = null;
  function showTip(e, html) { tip = tip || $('#tip'); tip.innerHTML = html; tip.style.display = 'block'; var x = e.clientX + 14, y = e.clientY + 14; var w = tip.offsetWidth; if (x + w > window.innerWidth - 8) x = e.clientX - w - 14; tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
  function hideTip() { if (tip) tip.style.display = 'none'; }

  // =====================================================================
  // NAVEGAÇÃO
  // =====================================================================
  function show(view) {
    $$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + view; });
    $$('.nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.view === view); });
    App.view = view;
    if (view !== 'analysis') stopTimer();
    if (view === 'analysis') { var hasAn = !!AN; $('#an-home').hidden = hasAn; $('.an-layout').hidden = !hasAn; if (!hasAn) renderAnalysisHome(); }
    if (view !== 'academy' && typeof stopViewers === 'function') stopViewers();
    if (view === 'history') renderHistory();
    if (view === 'train') renderTraining();
    if (view === 'academy' && !LP && !TP) renderAcademy();
    if (view !== 'academy') stopLessonTimers();
    if (view === 'home') renderHome();
    window.scrollTo(0, 0);
  }

  var APP_VERSION = '6.1';
  var CHANGELOG = { '6.1': ['Professor virtual com avatar e voz: comenta seus lances durante a partida com base no Stockfish 18 (bons lances, erros, peças desprotegidas, ameaças e oportunidades táticas).', 'Na análise, o professor explica cada lance, mostra a melhor jogada e as variantes e convida você a tentar de novo a posição.', 'Voz em português do Brasil usando a síntese do próprio aparelho (sem internet e sem custo): botão para ligar e desligar, velocidade e escolha de voz nas Configurações.'], '6.0': ['Rating de 0 a 1000 em cada análise (medido pelas suas jogadas) e a sua média geral, no painel da análise e no Histórico.', 'Níveis do adversário mais fracos e mais humanos: Iniciante e Intermediário agora erram com frequência e deixam material e táticas para você aproveitar.', 'Versão para celular: menu inferior fixo com ícones, tabuleiro na largura da tela, painéis empilhados, botões maiores para o toque, enunciado da aula acima do tabuleiro e barra Anterior/Próximo sempre ao alcance. Nenhuma tela exige mais rolagem para os lados.', 'Stockfish 18 oficial (WebAssembly) embutido no lugar do Stockfish 11: no mesmo tempo, analisa cerca de 8 lances mais fundo e com avaliações mais precisas. O Stockfish 11 continua como reserva para aparelhos antigos.'], '5.2': ['Nova aba "Análise do treinador": momentos críticos dos dois jogadores, explicação em 6 partes de cada erro, comparação lado a lado da linha jogada com a melhor linha, avaliação estratégica e as 3 prioridades de treino.', 'Análise mais precisa: cada lance que perdeu avaliação é reverificado pelo Stockfish comparando o lance jogado e o melhor lance na mesma busca, com mais profundidade. Novas categorias: Melhor jogada, Excelente, Boa, Imprecisão, Erro, Erro grave.', 'Partidas antigas mostram um botão para reanalisar com a verificação.'], '5.1': ['Corrigido: o progresso da Academia não some mais depois de uma atualização. O progresso salvo na conta e o deste navegador agora são juntados (nenhuma aula concluída é apagada), e a tela é atualizada quando o progresso da conta termina de carregar.', 'Corrigido: nas demonstrações das aulas, os botões Avançar, Voltar e Reproduzir travavam a partir do 2º lance (afetava 11 aulas, entre elas "Evitar sair com a dama muito cedo").', 'Corrigido: ao voltar para uma etapa já resolvida, não era mais preciso refazê-la para seguir em frente; agora ela aparece resolvida, com opção de refazer.', 'As etapas mostram de que sequência de lances veio a posição.', 'Novo botão ⚑ Informar erro nas aulas, demonstrações e no Professor: registra o problema com a posição (FEN), os lances (PGN) e a etapa, salvo só neste aparelho, com opção de copiar e exportar.'], '5.0': ['Biblioteca com 12 aberturas interativas: tabuleiro, lances explicados um a um, planos, erros frequentes e exercícios.', 'Comparação de aberturas lado a lado (ex.: Siciliana × Francesa), com destaque da estrutura de peões.', 'Biblioteca de 15 conceitos visuais (desenvolvimento, centro, rei, táticas, estrutura, colunas, diagonais…), cada um com exercício.', 'Nova tela inicial da Análise com aberturas recomendadas e conceitos clicáveis.', 'Novo visual azul-noite com menu lateral (o tema claro continua nas configurações).'] };
  var App = { view: 'home', settings: { color: 'w', level: 'intermediario', time: 'none', sound: true, coords: true, quality: 'normal', allowCdn: false } };
  try { var sv = JSON.parse(localStorage.getItem(LS_KEY + '-cfg') || 'null'); if (sv) App.settings = Object.assign(App.settings, sv); } catch (e) { }

  // =====================================================================
  // TELA INICIAL
  // =====================================================================
  function renderHome() {
    var s = App.settings;
    $$('#home-color button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === s.color); b.setAttribute('aria-pressed', b.dataset.v === s.color); });
    $('#home-level').innerHTML = Object.keys(LEVELS).map(function (k) {
      return '<label class="opt' + (s.level === k ? ' on' : '') + '"><input type="radio" name="lvl" value="' + k + '"' + (s.level === k ? ' checked' : '') + '><span><b>' + LEVELS[k].label + '</b><small>' + LEVELS[k].desc + '</small></span></label>';
    }).join('');
    $('#home-time').innerHTML = Object.keys(TIMES).map(function (k) {
      return '<button type="button" class="chip' + (s.time === k ? ' on' : '') + '" data-v="' + k + '" aria-pressed="' + (s.time === k) + '">' + TIMES[k].label + '</button>';
    }).join('');
    $$('#home-level input').forEach(function (i) { i.onchange = function () { s.level = i.value; saveCfg(); renderHome(); }; });
    $$('#home-time button').forEach(function (b) { b.onclick = function () { s.time = b.dataset.v; saveCfg(); renderHome(); }; });
    var recent = Store.games.slice(-4).reverse();
    $('#home-recent').innerHTML = recent.length ? recent.map(function (g) {
      return '<div class="mini"><div><b>' + resultText(g) + '</b> · ' + (g.userColor === 'w' ? 'brancas' : 'pretas') + ' · ' + esc(g.levelLabel || '') + '<br><small>' + fmtDate(g.date) + ' · ' + (g.moves.length ? Math.ceil(g.moves.length / 2) + ' lances' : '') + '</small></div><div class="mini-s">' + (g.summary ? '<span class="score">' + g.summary.overall.toFixed(1) + '</span>' : '') + '<button class="btn ghost sm" data-review="' + g.id + '">Revisar</button></div></div>';
    }).join('') : '<p class="muted">Nenhuma partida registrada ainda. Depois da primeira partida, a análise e a evolução aparecem aqui.</p>';
    $$('[data-review]', $('#home-recent')).forEach(function (b) { b.onclick = function () { openReview(b.dataset.review); }; });
    var lvA = AcademyLogic.level(acProg().prog), nxA = AcademyLogic.nextLesson(acProg().prog);
    var upd = Store.meta.seenVersion !== APP_VERSION;
    $('#home-academy').innerHTML = (upd ? '<div class="updbox" style="margin-bottom:12px"><b>Novidades da versão ' + APP_VERSION + '</b><ul class="sm">' + CHANGELOG[APP_VERSION].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><button class="btn sm" id="upd-ok">Entendi</button></div>' : '') + '<h3 style="margin-top:0">🎓 Academia de Xadrez</h3><p class="sm">Seu nível: <b>' + esc(lvA.label) + '</b> · ' + lvA.done + ' de ' + lvA.total + ' aulas concluídas.</p><div class="pbar"><i style="width:' + Math.round(lvA.done / lvA.total * 100) + '%"></i></div>' + (nxA ? '<button class="btn primary sm" id="home-ac-go">' + (lvA.done ? 'Continuar' : 'Começar') + ': ' + esc(nxA.title) + '</button> ' : '') + '<button class="btn sm" id="home-ac-open">Abrir a Academia</button>';
    var hg = $('#home-ac-go'); if (hg) hg.onclick = function () { openLesson(nxA.id); };
    var uo = $('#upd-ok'); if (uo) uo.onclick = function () { Store.meta.seenVersion = APP_VERSION; Store.saveMeta(); renderHome(); };
    $('#home-academy').insertAdjacentHTML('beforeend', ' <button class="btn sm" id="home-op">♞ Biblioteca de aberturas</button> <button class="btn sm" id="home-co">◈ Conceitos visuais</button>');
    $('#home-op').onclick = function () { LIB.from = null; openOpenings('all'); };
    $('#home-co').onclick = function () { LIB.from = null; openConcepts(); };
    $('#home-ac-open').onclick = function () { LP = null; TP = null; show('academy'); renderAcademy(); };
    renderStatus();
  }
  function saveCfg() { try { localStorage.setItem(LS_KEY + '-cfg', JSON.stringify(App.settings)); } catch (e) { } }
  function renderStatus() {
    var k = Engine.kind;
    var html = Engine.busy ? '<span class="spin"></span><span class="lbl">Analisando…</span>' : (Engine.isSF() ? '<span class="dot ok"></span><span class="lbl">Stockfish carregado</span>' : (k === 'interno' ? '<span class="dot warn"></span><span class="lbl">Stockfish indisponível</span>' : '<span class="dot load"></span><span class="lbl">Carregando motor…</span>'));
    $('#engine-badge').innerHTML = html;
    $('#engine-badge').title = (Engine.busy ? 'Análise em andamento · ' : '') + Engine.label() + (k === 'interno' ? ' — análises e recomendações são heurísticas (provisórias)' : '');
    var det = $('#engine-detail');
    if (det) det.innerHTML = k === 'bundled' ? 'O <b>Stockfish 11</b> embutido está ativo: roda no seu navegador, sem internet e sem tokens. Ele joga nos níveis mais altos, faz a análise pós-partida e alimenta o Professor da Academia. <button class="lnk" id="open-settings2">Configurações do motor</button>' : (k === 'stockfish'
      ? 'O <b>' + esc(Engine.label()) + '</b> está ativo, rodando no seu navegador a partir do arquivo que você carregou: funciona sem internet. Ele joga nos diferentes níveis e faz a análise pós-partida (com as duas melhores linhas).'
      : (k === 'cdn'
        ? 'O <b>Stockfish 10</b> foi baixado do cdnjs (você autorizou nas configurações). Para funcionar sem internet, carregue um arquivo do Stockfish nas configurações.'
        : (k === 'interno'
          ? 'O Stockfish embutido não pôde ser iniciado neste navegador' + (Engine.sfError ? ' (' + esc(Engine.sfError) + ')' : '') + '. Está ativo o <b>motor interno</b> do aplicativo (busca alfa-beta, totalmente offline): as análises e recomendações são <b>heurísticas e provisórias</b>. Para uma análise muito mais precisa, carregue o <b>Stockfish local</b> em Configurações: o arquivo fica salvo no navegador e não usa a internet.'
          : 'Iniciando o motor…'))) + ' <button class="lnk" id="open-settings2">Configurações do motor</button>';
    var o2 = $('#open-settings2'); if (o2) o2.onclick = openSettings;
    var st = $('#store-detail');
    if (st) st.innerHTML = (Store.mode === 'nuvem' ? 'Histórico salvo na sua conta, de forma privada: aparece em qualquer dispositivo em que você abrir esta página.' : 'Histórico salvo neste navegador. Use o backup (.json) ou o PGN para guardar suas partidas em outro lugar.') + ' Nenhuma função do aplicativo consome tokens.';
  }

  // =====================================================================
  // PARTIDA
  // =====================================================================
  var G = null; // partida em andamento
  var board, aboard;

  function startGame() {
    var s = App.settings;
    var color = s.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : s.color;
    var t = TIMES[s.time];
    G = {
      id: uid(), startFen: C.START, game: new C.Game(), moves: [], userColor: color, level: s.level,
      clock: t.base ? { enabled: true, base: t.base, inc: t.inc, left: { w: t.base, b: t.base }, label: t.label } : { enabled: false },
      turnStart: performance.now(), hints: 0, takebacks: 0, over: false, token: 0, hintStage: 0, hintData: null, thinking: false, captured: { w: [], b: [] }
    };
    board.setOrientation(color);
    show('game');
    $('#hint-box').hidden = true;
    renderGame();
    startClock();
    tutorNewGame();
    if (G.game.turn !== G.userColor) engineMove();
  }

  function replayTo(startFen, moves, n) {
    var g = new C.Game(startFen);
    for (var i = 0; i < n && i < moves.length; i++) { var m = g.moveFromUci(moves[i].uci || moves[i]); if (!m) break; g.make(m); }
    return g;
  }
  // sons sintetizados (sem arquivos externos)
  var Sound = {
    ctx: null,
    play: function (kind) {
      if (!App.settings.sound) return;
      try {
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        var c = this.ctx || (this.ctx = new AC()); if (c.state === 'suspended') c.resume();
        var t = c.currentTime;
        var tone = function (f, d, type, vol, at) {
          var o = c.createOscillator(), gn = c.createGain();
          o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t + (at || 0));
          gn.gain.setValueAtTime(0.0001, t + (at || 0)); gn.gain.exponentialRampToValueAtTime(vol || 0.18, t + (at || 0) + 0.006);
          gn.gain.exponentialRampToValueAtTime(0.0001, t + (at || 0) + d);
          o.connect(gn); gn.connect(c.destination); o.start(t + (at || 0)); o.stop(t + (at || 0) + d + 0.02);
        };
        if (kind === 'move') { tone(520, 0.07, 'triangle', 0.16); }
        else if (kind === 'castle') { tone(520, 0.06, 'triangle', 0.14); tone(470, 0.07, 'triangle', 0.14, 0.09); }
        else if (kind === 'capture') { tone(300, 0.11, 'square', 0.09); tone(190, 0.12, 'triangle', 0.16, 0.01); }
        else if (kind === 'check') { tone(880, 0.09, 'sine', 0.14); tone(660, 0.12, 'sine', 0.14, 0.1); }
        else if (kind === 'end') { tone(523, 0.14, 'sine', 0.14); tone(392, 0.22, 'sine', 0.14, 0.15); }
        else if (kind === 'ok') { tone(660, 0.08, 'sine', 0.14); tone(990, 0.14, 'sine', 0.14, 0.09); }
        else if (kind === 'bad') { tone(240, 0.18, 'sawtooth', 0.06); }
      } catch (e) { }
    }
  };
  function textMove(txt) {
    if (!G || G.over || G.thinking || G.game.turn !== G.userColor) { toast('Aguarde a sua vez.'); return false; }
    var m = G.game.moveFromInput(txt);
    if (!m) { toast('Lance inválido ou ambíguo: "' + txt + '". Exemplos: e4, Cf3, Bxc4, O-O, e7e8D ou e2e4.', 4500); Sound.play('bad'); return false; }
    G.view = null;
    applyMove(m, 'user', true);
    return true;
  }

  function legalTargets(sq) {
    if (!G || G.over || G.thinking || G.game.turn !== G.userColor) return [];
    var out = {};
    G.game.moves().forEach(function (m) { if (m.from === sq) out[m.to] = { to: m.to, capture: !!m.captured }; });
    return Object.keys(out).map(function (k) { return out[k]; });
  }
  function canSelect(sq) {
    if (!G || G.over || G.thinking || G.game.turn !== G.userColor) return false;
    var p = G.game.b[sq]; return !!p && C.isWhite(p) === (G.userColor === 'w');
  }

  function choosePromotion(color, sel) {
    return new Promise(function (res) {
      var ov = $(sel || '#promo');
      ov.innerHTML = '<div class="promo-box" role="dialog" aria-label="Escolha a peça da promoção"><p>Promover para:</p>' + ['q', 'r', 'b', 'n'].map(function (p) {
        var pc = color === 'w' ? p.toUpperCase() : p;
        return '<button type="button" data-p="' + p + '" title="' + { q: 'Dama', r: 'Torre', b: 'Bispo', n: 'Cavalo' }[p] + '"><span class="pc">' + glyph(pc) + '</span></button>';
      }).join('') + '<button type="button" class="btn ghost sm" data-p="">Cancelar</button></div>';
      ov.classList.add('open');
      $$('button', ov).forEach(function (b) { b.onclick = function () { ov.classList.remove('open'); res(b.dataset.p || null); }; });
    });
  }

  async function userMove(from, to, animate) {
    if (!G || G.over || G.game.turn !== G.userColor) return;
    var cands = G.game.moves().filter(function (m) { return m.from === from && m.to === to; });
    if (!cands.length) return;
    var m = cands[0];
    if (cands.length > 1) {
      var pr = await choosePromotion(G.userColor);
      if (!pr) { renderGame(); return; }
      m = cands.filter(function (c) { return c.promotion === pr; })[0];
    }
    applyMove(m, 'user', animate);
  }

  function applyMove(m, by, animate) {
    var g = G.game, now = performance.now();
    var san = g.san(m);
    var spent = now - G.turnStart;
    var mover = g.turn, fenB = g.fen(), prefB = G.moves.map(function (x) { return x.uci; });
    if (G.clock.enabled) { G.clock.left[mover] -= spent; G.clock.left[mover] += G.clock.inc; }
    G.moves.push({ uci: C.uci(m), san: san, t: Math.round(spent), by: by, hint: by === 'user' && G.hintStage > 0 });
    if (m.captured) G.captured[mover].push(m.captured);
    g.make(m);
    G.turnStart = performance.now();
    G.hintStage = 0; G.hintData = null; $('#hint-box').hidden = true;
    G.view = null;
    Sound.play(san.indexOf('#') >= 0 ? 'end' : (san.indexOf('+') >= 0 ? 'check' : (m.captured ? 'capture' : (m.flags === 'k' || m.flags === 'q' ? 'castle' : 'move'))));
    renderGame();
    if (animate !== false) {
      var list = [{ from: m.from, to: m.to }];
      if (m.flags === 'k') list.push({ from: m.to + 1, to: m.to - 1 });
      if (m.flags === 'q') list.push({ from: m.to - 2, to: m.to + 1 });
      board.animate(list);
    }
    var st = g.status();
    if (st) { endGame(st.result, st.reason); return; }
    if (by === 'user') tutorUserMoved(fenB, C.uci(m), prefB);      // professor: começa a avaliar antes de o adversário pensar
    else tutorEngineMoved(fenB, C.uci(m));
    if (g.turn !== G.userColor) engineMove();
  }

  async function engineMove() {
    var tok = ++G.token;
    G.thinking = true; renderGame();
    var t0 = performance.now();
    var pos = { fen: G.game.fen(), startFen: G.startFen, moves: G.moves.map(function (x) { return x.uci; }) };
    var r;
    try { r = await Engine.analyze(pos, 'play', G.level); }
    catch (e) { r = await Engine._internal(pos, 'play', G.level); }
    var el = performance.now() - t0;
    if (el < 450) await sleep(450 - el);
    if (!G || tok !== G.token || G.over) return;
    G.thinking = false;
    var m = r && r.bestmove ? G.game.moveFromUci(r.bestmove) : null;
    if (!m) { var lg = G.game.moves(); if (!lg.length) return; m = lg[0]; }
    applyMove(m, 'engine', true);
  }

  function renderGame() {
    if (!G) return;
    var g = G.game;
    var viewing = G.view !== null && G.view !== undefined && G.view < G.moves.length;
    var shown = viewing ? replayTo(G.startFen, G.moves, G.view) : g;
    var nShown = viewing ? G.view : G.moves.length;
    var hl = {};
    if (nShown) { var u = G.moves[nShown - 1].uci; hl.last = [C.sqIndex(u.slice(0, 2)), C.sqIndex(u.slice(2, 4))]; }
    if (shown.inCheck()) hl.check = shown.kings[shown.turn];
    if (!viewing && G.hintStage >= 2 && G.hintData && G.hintData.bestmove) hl.hint = C.sqIndex(G.hintData.bestmove.slice(0, 2));
    board.interactive = !viewing && !G.over && !G.thinking && g.turn === G.userColor;
    board.el.classList.toggle('live', board.interactive);
    board.sel = null; board.targets = [];
    board.set(shown.b, hl, [], (!viewing && TUT.marks.length && TUT.marksFen === g.fen()) ? { hl: TUT.marks } : {});
    $('#view-banner').hidden = !viewing;
    if (viewing) $('#view-banner-t').textContent = 'Vendo a posição após o lance ' + Math.ceil(G.view / 2) + (G.view % 2 ? '.' : '...') + ' ' + (G.view ? sanPT(G.moves[G.view - 1].san) : 'início') + ' (a partida continua na posição atual).';
    // jogadores
    var lvl = LEVELS[G.level].label, uc = G.userColor, oc = uc === 'w' ? 'b' : 'w';
    $('#opp-name').innerHTML = '<span class="pcol ' + oc + '"></span>Claude <small>(' + lvl + ' · ' + esc(Engine.label()) + ')</small>';
    $('#me-name').innerHTML = '<span class="pcol ' + uc + '"></span>Você';
    $('#opp-cap').innerHTML = capturedHtml(G.captured[oc], oc);
    $('#me-cap').innerHTML = capturedHtml(G.captured[uc], uc);
    renderClocks();
    // status
    var st = '';
    if (G.over) st = '<b>' + esc(G.resultLabel || '') + '</b>';
    else if (G.thinking) st = '<span class="spin"></span> Claude está pensando…';
    else if (g.turn === uc) st = (g.inCheck() ? '<b class="warn-t">Xeque!</b> ' : '') + 'Sua vez (' + (uc === 'w' ? 'brancas' : 'pretas') + ')';
    else st = 'Vez do adversário';
    $('#game-status').innerHTML = st;
    $('#turn-ind').className = 'turn-ind ' + g.turn;
    // lista de lances
    var html = '', ms = G.moves, startBlack = G.startFen.split(' ')[1] === 'b';
    for (var i = 0; i < ms.length; i += 2) {
      var curPly = viewing ? G.view : ms.length;
      html += '<div class="mrow"><span class="mn">' + (i / 2 + 1) + '.</span><button class="mv' + (i + 1 === curPly ? ' cur' : '') + '" data-gply="' + (i + 1) + '">' + esc(sanPT(ms[i].san)) + '</button>' + (ms[i + 1] ? '<button class="mv' + (i + 2 === curPly ? ' cur' : '') + '" data-gply="' + (i + 2) + '">' + esc(sanPT(ms[i + 1].san)) + '</button>' : '<span></span>') + '</div>';
    }
    var ml = $('#movelist'); ml.innerHTML = html || '<p class="muted sm">Os lances aparecem aqui. Clique num lance para rever a posição.</p>';
    if (!viewing) ml.scrollTop = ml.scrollHeight;
    $$('[data-gply]', ml).forEach(function (b) { b.onclick = function () { var p = +b.dataset.gply; G.view = p >= G.moves.length ? null : p; renderGame(); }; });
    var inp = $('#mv-input'); if (inp) inp.disabled = !(!G.over && !G.thinking && g.turn === G.userColor);
    // botões
    var userTurn = !G.over && g.turn === uc && !G.thinking;
    $('#btn-undo').disabled = G.over || !G.moves.some(function (x) { return x.by === 'user'; });
    $('#btn-hint').disabled = !userTurn;
    $('#btn-draw').disabled = !userTurn;
    $('#btn-resign').disabled = G.over;
    $('#btn-analyze-now').hidden = !G.over;
  }
  function capturedHtml(list, byColor) {
    var order = 'qrbnp', vals = { q: 9, r: 5, b: 3, n: 3, p: 1 };
    var sorted = list.slice().sort(function (a, b) { return order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase()); });
    var html = sorted.map(function (p) { return '<span class="pc">' + glyph(p) + '</span>'; }).join('');
    return html;
  }
  function renderClocks() {
    if (!G) return;
    var uc = G.userColor, oc = uc === 'w' ? 'b' : 'w';
    [['#opp-clock', oc], ['#me-clock', uc]].forEach(function (x) {
      var el = $(x[0]);
      if (!G.clock.enabled) { el.hidden = true; return; }
      el.hidden = false;
      var left = G.clock.left[x[1]];
      if (!G.over && G.game.turn === x[1]) left -= performance.now() - G.turnStart;
      el.textContent = fmtClock(left);
      el.classList.toggle('run', !G.over && G.game.turn === x[1]);
      el.classList.toggle('low', left < 20000);
    });
  }
  var clockTimer = null;
  function startClock() {
    clearInterval(clockTimer);
    if (!G.clock.enabled) return;
    clockTimer = setInterval(function () {
      if (!G || G.over) { clearInterval(clockTimer); return; }
      renderClocks();
      var side = G.game.turn, left = G.clock.left[side] - (performance.now() - G.turnStart);
      if (left <= 0) {
        G.clock.left[side] = 0;
        var other = side === 'w' ? 'b' : 'w';
        // adversário só com o rei não pode vencer por tempo
        var onlyKing = G.game.b.every(function (p) { return !p || p.toLowerCase() === 'k' || C.isWhite(p) !== (other === 'w'); });
        endGame(onlyKing ? '1/2-1/2' : (other === 'w' ? '1-0' : '0-1'), 'timeout');
      }
    }, 100);
  }

  function endGame(result, reason) {
    if (!G || G.over) return;
    if (G.clock.enabled && !G.over) { var side = G.game.turn; if (reason !== 'timeout') G.clock.left[side] -= performance.now() - G.turnStart; }
    G.over = true; G.thinking = false; G.token++; G.result = result; G.reason = reason; G.view = null;
    if (reason !== 'checkmate') Sound.play('end');
    clearInterval(clockTimer);
    var rec0 = { result: result, userColor: G.userColor };
    G.resultLabel = resultText(rec0) + ' por ' + REASONS[reason] + ' (' + result + ')';
    renderGame();
    tutorGameOver(result, reason);
    var rec = gameRecord();
    dialog(resultText(rec0) + ' — ' + REASONS[reason], '<p>Resultado: <b>' + result + '</b>. A análise completa começa agora: cada lance seu será avaliado pelo motor (' + esc(Engine.label()) + ').</p>', [{ label: 'Ver o tabuleiro final', value: 'stay' }, { label: 'Ver análise', primary: true, value: 'go' }])
      .then(function (v) { if (v === 'go') show('analysis'); });
    runAnalysis(rec, false);
  }
  function gameRecord() {
    return {
      kind: 'game', id: G.id, date: Date.now(), startFen: G.startFen, moves: G.moves.map(function (m) { return { uci: m.uci, san: m.san, t: m.t, hint: m.hint || undefined }; }),
      userColor: G.userColor, level: G.level, levelLabel: LEVELS[G.level].label, result: G.result, reason: G.reason,
      clock: G.clock.enabled ? { enabled: true, base: G.clock.base, inc: G.clock.inc, left: { w: G.clock.left.w, b: G.clock.left.b }, label: G.clock.label } : { enabled: false },
      hints: G.hints, takebacks: G.takebacks
    };
  }

  function undo() {
    if (!G || G.over) return;
    if (!G.moves.some(function (x) { return x.by === 'user'; })) return;
    G.token++; G.thinking = false;
    // desfaz até remover o último lance do usuário
    while (G.moves.length) {
      var m = G.moves.pop(), u = G.game.undo();
      if (u && u.captured) { var mover = G.game.turn; G.captured[mover].pop(); }
      if (m.by === 'user') break;
    }
    G.takebacks++; G.turnStart = performance.now(); G.hintStage = 0; G.hintData = null; $('#hint-box').hidden = true;
    tutorReset();
    renderGame();
    toast('Lance desfeito. Desfazer lances fica registrado e é mencionado na análise.');
  }

  async function hint() {
    if (!G || G.over || G.game.turn !== G.userColor || G.thinking) return;
    var box = $('#hint-box');
    if (G.hintStage === 0) {
      box.hidden = false; box.innerHTML = '<span class="spin"></span> Analisando a posição…';
      var pos = { fen: G.game.fen(), startFen: G.startFen, moves: G.moves.map(function (x) { return x.uci; }) };
      var r = await Engine.analyze(pos, 'hint');
      if (!G || G.game.fen() !== pos.fen) return;
      G.hintData = r; G.hintStage = 1; G.hints++;
      box.innerHTML = '<b>Dica 1:</b> ' + esc(hintText(G.game, r)) + '<br><small>Clique em "Dica" de novo para ver qual peça mover. A solução não é revelada.</small>';
    } else if (G.hintStage === 1) {
      G.hintStage = 2; G.hints++;
      box.innerHTML += '<br><b>Dica 2:</b> a peça destacada no tabuleiro é a que deve se mover.';
      renderGame();
    }
  }
  function hintText(g, r) {
    var uc = g.turn, opp = uc === 'w' ? 'b' : 'w';
    if (r.score && r.score.mate > 0) return 'Existe uma sequência de xeque-mate forçado. Examine todos os xeques.';
    var best = r.bestmove ? g.moveFromUci(r.bestmove) : null;
    var threat = Coach.hangingFor(g, uc), chance = Coach.hangingFor(g, opp);
    if (best && best.captured && chance && chance.gain >= 100) return 'Há material para ganhar: alguma peça adversária está mal defendida.';
    if (threat && threat.gain >= 100 && best && best.from === threat.sq) return 'Uma das suas peças está em perigo. O que o último lance do adversário ameaça?';
    if (threat && threat.gain >= 100) return 'Cuidado: há uma peça sua atacada e mal defendida. Proteja-a ou crie uma ameaça maior.';
    if (best && g.san(best).indexOf('+') >= 0) return 'Procure um lance forçante: um xeque pode ser forte aqui.';
    if (best && (best.flags === 'k' || best.flags === 'q')) return 'Pense na segurança do seu rei.';
    if (g.full <= 10) return 'Pense nos princípios de abertura: desenvolvimento, centro e segurança do rei.';
    if (g.phase() < 0.3) return 'No final, o rei e os peões passados são decisivos. Qual é a sua peça mais útil agora?';
    return 'Não há tática imediata. Identifique sua peça menos ativa e procure uma casa melhor para ela.';
  }
  async function offerDraw() {
    if (!G || G.over || G.game.turn !== G.userColor) return;
    var pos = { fen: G.game.fen(), startFen: G.startFen, moves: G.moves.map(function (x) { return x.uci; }) };
    toast('Claude está avaliando a proposta…');
    var r = await Engine.analyze(pos, 'hint');
    var userCp = Coach.cpOf(r.score), engineCp = -userCp;
    if (G.moves.length >= 40 && engineCp <= 30) { endGame('1/2-1/2', 'agreement'); }
    else toast(G.moves.length < 40 ? 'Claude recusou: é cedo demais para empatar (antes do 20º lance).' : 'Claude recusou o empate: avalia a posição como favorável para si.', 4000);
  }

  // =====================================================================
  // ANÁLISE
  // =====================================================================
  var AN = null; // estado da tela de análise

  async function runAnalysis(rec, goNow) {
    var n = rec.moves.length;
    var prog = $('#an-progress');
    if (goNow) show('analysis');
    AN = { rec: rec, rep: null, loading: true, ply: n, variation: null, tab: 'painel', sel: null };
    $('#an-home').hidden = true; $('.an-layout').hidden = false;
    $('#an-content').innerHTML = '';
    prog.hidden = false;
    renderAnalysisBoard();
    var g = new C.Game(rec.startFen), evals = [], ucis = [];
    for (var i = 0; i <= n; i++) {
      prog.innerHTML = '<div class="pbar"><i style="width:' + Math.round(i / (n + 1) * 100) + '%"></i></div><p><span class="spin"></span> Analisando posição ' + i + ' de ' + n + ' com ' + esc(Engine.label()) + '…</p>';
      var st = g.status();
      if (st && st.reason === 'checkmate') evals.push({ s: { mate: 0 }, b: null, pv: [], d: 0 });
      else if (st) evals.push({ s: { cp: 0 }, b: null, pv: [], d: 0 });
      else {
        var r;
        try { r = await Engine.analyze({ fen: g.fen(), startFen: rec.startFen, moves: ucis.slice() }, 'analysis'); }
        catch (e) { r = await Engine._internal({ fen: g.fen(), startFen: rec.startFen, moves: ucis.slice() }, 'analysis'); }
        var ev = { s: r.score, b: r.bestmove, pv: (r.pv || []).slice(0, 8), d: r.depth, e: r.sf ? 's' : 'i' };
        if (r.second) { ev.b2 = r.second.bestmove; ev.s2 = r.second.score; ev.pv2 = (r.second.pv || []).slice(0, 8); }
        if (r.sf && r.lines && r.lines.length) ev.L = r.lines.slice(0, 3).map(function (l) { return { u: l.bestmove, s: l.score, d: l.depth || r.depth, pv: (l.pv || []).slice(0, 8) }; });
        evals.push(ev);
      }
      if (i < n) { var mv = g.moveFromUci(rec.moves[i].uci); ucis.push(rec.moves[i].uci); g.make(mv); }
    }
    // ---- 2ª passada: verificação dos lances que perderam avaliação (lance jogado × melhor, na MESMA busca) ----
    if (Engine.isSF() && Engine.sf) {
      var qv = anParams(), toCheck = [], gg = new C.Game(rec.startFen), hist = [];
      for (var k = 0; k < n; k++) {
        var e0 = evals[k], e1 = evals[k + 1], pu = rec.moves[k].uci;
        if (e0 && e0.e === 's' && e0.b && pu !== e0.b) {
          var inL = (e0.L || []).filter(function (l) { return l.u === pu; })[0];
          var cpBest = Coach.cpOf(e0.s), cpPl = inL ? Coach.cpOf(inL.s) : -Coach.cpOf(e1.s);
          var dropP = Coach.winPct(cpBest) - Coach.winPct(cpPl);
          if (dropP >= 2 || (e1 && e1.e !== 's')) toCheck.push({ k: k, fen: gg.fen(), moves: hist.slice(), best: e0.b, played: pu, drop: dropP });
        }
        var mvk = gg.moveFromUci(rec.moves[k].uci); hist.push(rec.moves[k].uci); gg.make(mvk);
      }
      for (var c = 0; c < toCheck.length; c++) {
        var tc = toCheck[c], dv = Math.max(qv.depth, (evals[tc.k].d || 0)) + (tc.drop >= 10 ? 4 : 2);
        prog.innerHTML = '<div class="pbar"><i style="width:' + Math.round(c / toCheck.length * 100) + '%"></i></div><p><span class="spin"></span> Verificando os lances críticos com ' + esc(Engine.label()) + ' (' + (c + 1) + ' de ' + toCheck.length + '): lance jogado × melhor lance, na mesma busca, profundidade ' + dv + '…</p>';
        try {
          var vr = await Engine.verify({ fen: tc.fen, startFen: rec.startFen, moves: tc.moves }, [tc.best, tc.played], dv, Math.round(qv.ms * (tc.drop >= 10 ? 3 : 2)));
          if (vr[tc.best] && vr[tc.played]) evals[tc.k].v = { d: Math.min(vr[tc.best].d || 0, vr[tc.played].d || 0), b: { u: tc.best, s: vr[tc.best].s, pv: vr[tc.best].pv }, p: { u: tc.played, s: vr[tc.played].s, pv: vr[tc.played].pv } };
        } catch (er) { }
      }
      rec.verified = { n: toCheck.length, ok: toCheck.filter(function (t) { return evals[t.k].v; }).length };
    }
    rec.analysisVersion = 2;
    rec.evals = evals;
    var engs = evals.map(function (e) { return e.e; }).filter(Boolean);
    rec.engine = engs.indexOf('s') >= 0 ? (engs.indexOf('i') >= 0 ? Engine.label() + ' + motor interno' : Engine.label()) : 'Motor interno';
    rec.analysisQuality = App.settings.quality;
    var sfd = evals.filter(function (e) { return e.e === 's' && e.d; }).map(function (e) { return e.d; });
    rec.depthInfo = sfd.length ? { min: Math.min.apply(null, sfd), avg: Math.round(sfd.reduce(function (s, x) { return s + x; }, 0) / sfd.length), n: sfd.length, of: evals.length, low: sfd.filter(function (x) { return x < RELIABLE_DEPTH; }).length } : null;
    var rep = Coach.analyze(rec);
    rec.summary = { overall: rep.summary.overall, acc: rep.summary.acc, cats: rep.summary.cats, counts: rep.summary.counts, tagCount: rep.summary.tagCount, level: rep.summary.level, nMoves: rep.summary.nMoves };
    var pa = {}; ['abertura', 'meio-jogo', 'final'].forEach(function (ph) { var v = rep.items.filter(function (x) { return x.phase === ph; }).map(function (x) { return x.acc; }); pa[ph] = v.length >= 2 ? Math.round(Coach.mean(v)) : null; });
    rec.summary.phaseAcc = pa;
    rec.summary.rating = Coach.ratingOf(rec.summary);
    prog.hidden = true;
    await Store.save(rec);
    openReport(rec, rep);
  }
  function openReview(id) {
    var rec = Store.games.filter(function (g) { return g.id === id; })[0];
    if (!rec) return;
    if (!rec.evals) { runAnalysis(rec, true); return; }
    var rep;
    try { rep = Coach.analyze(rec); } catch (e) { toast('Não foi possível abrir esta partida: ' + e.message); return; }
    show('analysis');
    openReport(rec, rep);
  }
  function openReport(rec, rep) {
    AN = { rec: rec, rep: rep, loading: false, ply: 0, variation: null, tab: AN && AN.rec && AN.rec.id === rec.id ? AN.tab : 'painel', sel: null };
    aboard.setOrientation(rec.userColor);
    var worst = rep.items.slice().sort(function (a, b) { return b.drop - a.drop; })[0];
    AN.ply = 0;
    renderAnalysisBoard();
    renderReport();
  }

  function itemAt(ply) { return AN && AN.rep ? AN.rep.items.filter(function (x) { return x.ply === ply; })[0] : null; }
  function analysisPosition() {
    var rec = AN.rec, g = new C.Game(rec.startFen), last = null;
    for (var i = 0; i < AN.ply && i < rec.moves.length; i++) { var m = g.moveFromUci(rec.moves[i].uci); last = m; g.make(m); }
    var arrows = [], extra = { rings: [] }, caption = '';
    if (AN.retry) {
      var rt = AN.retry;
      if (rt.showHint && rt.item.best) extra.rings.push(C.sqIndex(rt.item.best.slice(0, 2)));
      if (rt.showSol && rt.item.best) { var sm = g.moveFromUci(rt.item.best); if (sm) arrows.push({ from: sm.from, to: sm.to, color: 'best' }); }
      if (rt.lastWrong) { arrows.push({ from: rt.lastWrong.from, to: rt.lastWrong.to, color: 'bad', faint: true }); if (rt.reply) arrows.push({ from: rt.reply.from, to: rt.reply.to, color: 'refut' }); }
      return { g: g, hl: last ? { last: [last.from, last.to] } : {}, arrows: arrows, last: last, extra: extra };
    }
    if (AN.variation) {
      var v = AN.variation, before = null;
      for (var k = 0; k < v.k; k++) { var vm = g.moveFromUci(v.ucis[k]); if (!vm) break; before = g.fen(); last = vm; g.make(vm); }
      if (v.k < v.ucis.length) { var nx = g.moveFromUci(v.ucis[v.k]); if (nx) arrows.push({ from: nx.from, to: nx.to, color: 'var' }); }
      if (v.k > 0 && before) {
        var mot = Coach.motifsOf(before, v.ucis[v.k - 1]).filter(function (x) { return x.k !== 'troca'; });
        mot.forEach(function (x) { (x.sq || []).forEach(function (s) { if (extra.rings.indexOf(s) < 0 && s !== last.to) extra.rings.push(s); }); if (x.arrow) arrows.push({ from: x.arrow[0], to: x.arrow[1], color: 'threat', thin: true }); });
        caption = v.sans[v.k - 1] + (mot.length ? ' — ' + mot.slice(0, 2).map(function (x) { return x.t; }).join('; ') : '');
      }
    } else if (AN.rep) {
      var it = itemAt(AN.ply), prev = itemAt(AN.ply - 1);
      if (it) { // posição ANTES do seu lance: seu lance x melhor lance (+ ameaças do adversário)
        var pm = g.moveFromUci(it.uci);
        var bad = ['Imprecisão', 'Erro', 'Erro grave'].indexOf(it.cls) >= 0;
        if (it.best && it.best !== it.uci) { var bm = g.moveFromUci(it.best); if (bm) arrows.push({ from: bm.from, to: bm.to, color: 'best' }); }
        if (pm) arrows.push({ from: pm.from, to: pm.to, color: bad ? 'bad' : (it.isBest ? 'best' : 'played') });
        if (AN.showThreats !== false) (it.threats || []).forEach(function (t) { if (t.arrow) arrows.push({ from: t.arrow[0], to: t.arrow[1], color: 'threat', thin: true }); (t.sq || []).forEach(function (s) { extra.rings.push(s); }); });
      }
      if (prev && last) { // posição DEPOIS do seu lance: selo da classificação + resposta do adversário
        extra.badge = { sq: last.to, key: prev.clsKey, icon: CLS_ICON[prev.cls], label: prev.cls };
        if (prev.refut && ['Imprecisão', 'Erro', 'Erro grave'].indexOf(prev.cls) >= 0) {
          var rm = g.moveFromUci(prev.refut.uci);
          if (rm) arrows.push({ from: rm.from, to: rm.to, color: 'refut' });
          (prev.refut.motifs || []).forEach(function (x) { (x.sq || []).forEach(function (s) { if (extra.rings.indexOf(s) < 0) extra.rings.push(s); }); });
        }
      }
    }
    var hl = {};
    if (last) hl.last = [last.from, last.to];
    if (g.inCheck()) hl.check = g.kings[g.turn];
    return { g: g, hl: hl, arrows: arrows, last: last, extra: extra, caption: caption };
  }
  function renderAnalysisBoard(anim) {
    if (!AN) return;
    var p = analysisPosition();
    aboard.interactive = !!AN.retry && !AN.retry.done;
    aboard.el.classList.toggle('live', aboard.interactive);
    aboard.sel = null; aboard.targets = [];
    aboard.set(p.g.b, p.hl, p.arrows, p.extra);
    if (anim && p.last) aboard.animate([{ from: p.last.from, to: p.last.to }]);
    // barra de avaliação
    var bar = $('#evalbar');
    var ev = AN.rec.evals && !AN.variation && !AN.retry ? AN.rep && AN.rep.whiteCps[AN.ply] : null;
    if (ev === null || ev === undefined) { bar.style.setProperty('--w', '50%'); $('#evalbar-t').textContent = AN.variation ? 'var.' : ''; }
    else {
      var wp = Coach.winPct(ev);
      bar.style.setProperty('--w', (AN.rec.userColor === 'w' ? wp : 100 - wp) + '%');
      $('#evalbar-t').textContent = Coach.fmtEval(ev);
    }
    bar.classList.toggle('flip', AN.rec.userColor === 'b');
    // navegação / legenda
    var n = AN.rec.moves.length, info = '';
    if (AN.retry) info = retryPanelHtml();
    else if (AN.variation) {
      var v = AN.variation;
      info = '<div class="varbar"><div class="vb-h"><b>' + esc(v.title || 'Simulação') + '</b> <span class="muted sm">' + v.k + '/' + v.ucis.length + '</span><span class="vb-a"><button class="btn sm" id="var-play">' + (AN.timer ? '⏸ Pausar' : '▶ Reproduzir') + '</button><button class="btn ghost sm" id="var-exit">Sair</button></span></div>' +
        '<div class="vb-l">' + v.sans.map(function (s, i) { return '<button class="vm' + (i === v.k - 1 ? ' cur' : '') + '" data-vk="' + (i + 1) + '">' + esc(s) + '</button>'; }).join(' ') + '</div>' +
        (p.caption ? '<div class="vb-c">' + esc(p.caption) + '</div>' : (v.k === 0 ? '<div class="vb-c muted">Posição de partida da simulação. Aperte ▶ para ver os lances com a explicação de cada um.</div>' : '')) + '</div>';
    } else {
      var it = itemAt(AN.ply), prev = itemAt(AN.ply - 1);
      info = '<div class="plyinfo">' + (AN.ply === 0 ? 'Posição inicial' : 'Após ' + Math.ceil(AN.ply / 2) + (AN.ply % 2 ? '.' : '...') + ' ' + esc(sanPT(AN.rec.moves[AN.ply - 1].san))) + ' · ' + AN.ply + '/' + n + '</div>';
      if (prev) info += '<div class="legend">' + clsBadge(prev.cls) + (prev.refut && ['Imprecisão', 'Erro', 'Erro grave'].indexOf(prev.cls) >= 0 ? ' <span class="lg lg-refut">resposta forte do adversário: ' + esc(prev.refut.san) + '</span> <button class="lnk sm" data-sim="refut:' + prev.ply + '">simular</button>' : '') + '</div>';
      else if (it) info += '<div class="legend"><span class="lg lg-best">melhor: ' + esc(it.bestSan || '—') + '</span> <span class="lg lg-' + (['Imprecisão', 'Erro', 'Erro grave'].indexOf(it.cls) >= 0 ? 'bad' : 'played') + '">seu lance: ' + esc(it.sanPT) + '</span>' + ((it.threats || []).length ? ' <span class="lg lg-threat">ameaça adversária</span>' : '') + '</div>';
    }
    $('#an-navinfo').innerHTML = info;
    var ex = $('#var-exit'); if (ex) ex.onclick = stopVariation;
    var pl = $('#var-play'); if (pl) pl.onclick = function () { if (AN.timer) stopTimer(); else playVariation(); renderAnalysisBoard(); };
    $$('[data-vk]').forEach(function (b) { b.onclick = function () { stopTimer(); AN.variation.k = +b.dataset.vk; renderAnalysisBoard(); }; });
    $$('[data-sim]', $('#an-navinfo')).forEach(function (b) { b.onclick = function () { var s = b.dataset.sim.split(':'); startVariation(itemAt(+s[1]), s[0]); }; });
    bindRetryPanel();
    renderEvalGraph();
    $$('.mi').forEach(function (el) { el.classList.toggle('on', +el.dataset.ply === AN.ply && !AN.variation); });
    tutorAnalysis();
  }
  function navTo(ply, anim) {
    if (!AN || AN.retry) return;
    if (AN.variation) {
      stopTimer();
      var v = AN.variation;
      if (ply === 'next') v.k = Math.min(v.ucis.length, v.k + 1); else if (ply === 'prev') v.k = Math.max(0, v.k - 1); else if (ply === 'first') v.k = 0; else if (ply === 'last') v.k = v.ucis.length;
      renderAnalysisBoard(ply === 'next'); return;
    }
    var n = AN.rec.moves.length;
    if (ply === 'next') ply = Math.min(n, AN.ply + 1); else if (ply === 'prev') ply = Math.max(0, AN.ply - 1); else if (ply === 'first') ply = 0; else if (ply === 'last') ply = n;
    var fwd = ply === AN.ply + 1;
    AN.ply = ply;
    renderAnalysisBoard(fwd && anim !== false);
  }
  // kind: 'best' (melhor linha), 'refut' (resposta ao seu lance), 'alt' (2ª melhor), 'played' (sua linha)
  function startVariation(item, kind) {
    kind = kind || 'best';
    var base = item.ply, ucis = item.pv, title = 'Simulação da melhor linha (' + (item.bestSan || '') + ')';
    if (kind === 'refut' && item.refut) { base = item.ply + 1; ucis = item.refut.pv; title = 'Simulação: o que acontece depois do seu lance ' + item.sanPT; }
    if (kind === 'alt' && item.second) { ucis = item.second.pv; title = 'Simulação da 2ª melhor opção'; }
    var g = new C.Game(AN.rep.fens[base]), sans = [], ok = [];
    (ucis || []).forEach(function (u) { var m = g.moveFromUci(u); if (!m || ok.length !== sans.length) return; sans.push(sanPT(g.san(m))); ok.push(u); g.make(m); });
    if (!ok.length) { toast('Não há variante disponível para simular.'); return; }
    stopTimer();
    AN.retry = null;
    AN.ply = base; AN.variation = { ucis: ok, sans: sans, k: 0, title: title };
    renderAnalysisBoard();
    if (window.innerWidth < 980) $('#an-board-col').scrollIntoView({ behavior: 'smooth' });
    playVariation();
  }
  function playVariation() {
    stopTimer();
    var v = AN.variation; if (!v) return;
    if (v.k >= v.ucis.length) v.k = 0;
    AN.timer = setInterval(function () {
      if (!AN.variation || App.view !== 'analysis') { stopTimer(); return; }
      if (AN.variation.k >= AN.variation.ucis.length) { stopTimer(); renderAnalysisBoard(); return; }
      AN.variation.k++; Sound.play('move'); renderAnalysisBoard(true);
    }, 1300);
    renderAnalysisBoard();
  }
  function stopTimer() { if (AN && AN.timer) { clearInterval(AN.timer); AN.timer = null; } }
  function stopVariation() { stopTimer(); AN.variation = null; renderAnalysisBoard(); }

  // ---------- "Tentar de novo": refazer o lance errado no tabuleiro ----------
  function startRetry(item) {
    stopTimer(); AN.variation = null;
    AN.ply = item.ply;
    AN.retry = { item: item, tries: 0, done: false, msg: 'Encontre um lance melhor que ' + item.sanPT + ' (' + (AN.rep.turns[item.ply] === 'w' ? 'brancas' : 'pretas') + ' jogam).', kind: 'info' };
    renderAnalysisBoard();
    if (window.innerWidth < 980) $('#an-board-col').scrollIntoView({ behavior: 'smooth' });
  }
  function retryPanelHtml() {
    var r = AN.retry;
    return '<div class="varbar retry ' + r.kind + '"><div class="vb-h"><b>Tentar de novo</b><span class="vb-a">' + (!r.done ? '<button class="btn sm" id="rt-hint">Dica</button><button class="btn sm" id="rt-sol">Mostrar solução</button>' : '') + '<button class="btn ghost sm" id="rt-exit">Sair</button></span></div><div class="vb-c">' + esc(r.msg) + '</div>' + (r.done && r.item.pv.length ? '<div class="row"><button class="btn sm" id="rt-sim">▶ Simular a melhor linha</button></div>' : '') + '</div>';
  }
  function bindRetryPanel() {
    var h = $('#rt-hint'); if (h) h.onclick = function () { AN.retry.showHint = true; AN.retry.msg = 'Dica: ' + (AN.retry.item.why[0] ? 'tema — ' + AN.retry.item.conceptT + '. ' : '') + 'A peça destacada é a que deve se mover.'; renderAnalysisBoard(); };
    var s = $('#rt-sol'); if (s) s.onclick = function () { var r = AN.retry; r.showSol = true; r.done = true; r.kind = 'info'; r.msg = 'Solução: ' + (r.item.bestSan || '') + '. ' + (r.item.why.join(' ') || ''); Training.record(AN.rec.id + ':' + r.item.ply, false, r.tries + 1); renderAnalysisBoard(); };
    var x = $('#rt-exit'); if (x) x.onclick = function () { AN.retry = null; renderAnalysisBoard(); };
    var sm = $('#rt-sim'); if (sm) sm.onclick = function () { startVariation(AN.retry.item, 'best'); };
  }
  // avalia um lance de treino: devolve {ok, msg, reply}
  async function judgeAttempt(fen, startFen, prefix, u, item) {
    if (u === item.best) return { ok: true, msg: 'Correto! ' + (item.bestSan || '') + ' é o melhor lance. ' + (item.why.join(' ') || '') };
    var cpB = item.cpB;
    var g = new C.Game(fen), m = g.moveFromUci(u); g.make(m);
    var st = g.status();
    if (st && st.reason === 'checkmate') return { ok: true, msg: 'Xeque-mate! Excelente, também resolve.' };
    var r = await Engine.analyze({ fen: g.fen(), startFen: startFen, moves: prefix.concat([u]) }, 'hint');
    var cpA = -Coach.cpOf(r.score);
    var drop = Coach.winPct(cpB) - Coach.winPct(cpA);
    if (drop <= 4) return { ok: true, msg: 'Boa alternativa: o lance mantém praticamente a mesma avaliação (' + Coach.fmtEvalMover(cpA) + '). A primeira escolha do motor era ' + (item.bestSan || '') + '.' };
    var reply = r.bestmove ? g.moveFromUci(r.bestmove) : null;
    var mot = reply ? Coach.motifsOf(g.fen(), r.bestmove).filter(function (x) { return x.k !== 'troca'; }) : [];
    return { ok: false, reply: reply, msg: 'Ainda não. ' + (reply ? 'O adversário responderia ' + sanPT(g.san(reply)) + (mot.length ? ', que ' + mot[0].t : '') + '. ' : '') + 'Avaliação: ' + Coach.fmtEvalMover(cpA) + '. Tente outra vez.' };
  }
  async function retryMove(from, to) {
    var r = AN.retry; if (!r || r.done) return;
    var g = new C.Game(AN.rep.fens[r.item.ply]);
    var cands = g.moves().filter(function (m) { return m.from === from && m.to === to; });
    if (!cands.length) return;
    var m = cands[0];
    if (cands.length > 1) { var pr = await choosePromotion(g.turn, '#apromo'); if (!pr) return; m = cands.filter(function (c) { return c.promotion === pr; })[0]; }
    var u = C.uci(m);
    r.tries++; r.msg = 'Avaliando ' + sanPT(g.san(m)) + '…'; r.kind = 'info'; r.lastWrong = null; r.reply = null;
    renderAnalysisBoard();
    var prefix = AN.rec.moves.slice(0, r.item.ply).map(function (x) { return x.uci; });
    var res = await judgeAttempt(AN.rep.fens[r.item.ply], AN.rec.startFen, prefix, u, r.item);
    if (!AN.retry) return;
    if (res.ok) { r.done = true; r.kind = 'ok'; r.msg = res.msg; r.showSol = true; Sound.play('ok'); Training.record(AN.rec.id + ':' + r.item.ply, true, r.tries); }
    else {
      r.kind = 'bad'; r.msg = res.msg; r.lastWrong = m; r.reply = res.reply; Sound.play('bad');
      if (r.tries >= 2) { r.showHint = true; r.msg += ' Dica: a peça destacada é a que deve se mover.'; }
      if (r.tries >= 4) { r.showSol = true; r.done = true; r.msg = 'Solução: ' + (r.item.bestSan || '') + '. ' + (r.item.why.join(' ') || ''); Training.record(AN.rec.id + ':' + r.item.ply, false, r.tries); }
    }
    renderAnalysisBoard();
  }

  function renderEvalGraph() {
    var el = $('#evalgraph');
    if (!AN || !AN.rep) { el.innerHTML = ''; return; }
    var cps = AN.rep.whiteCps, n = cps.length, W = 600, H = 110, uc = AN.rec.userColor;
    var xs = function (i) { return n <= 1 ? 0 : i / (n - 1) * W; };
    var ys = function (cp) { var wp = Coach.winPct(cp); if (uc === 'b') wp = 100 - wp; return H - wp / 100 * H; };
    var pts = cps.map(function (c, i) { return xs(i).toFixed(1) + ',' + ys(c).toFixed(1); });
    var area = 'M0,' + H + ' L' + pts.join(' L') + ' L' + W + ',' + H + ' Z';
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="eg" role="img" aria-label="Gráfico da vantagem ao longo da partida (acima da linha: vantagem sua)">';
    s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" class="eg-bg"/>';
    s += '<path d="' + area + '" class="eg-area"/>';
    s += '<line x1="0" x2="' + W + '" y1="' + H / 2 + '" y2="' + H / 2 + '" class="eg-mid"/>';
    s += '<polyline points="' + pts.join(' ') + '" class="eg-line" vector-effect="non-scaling-stroke"/>';
    s += '<line x1="' + xs(AN.ply) + '" x2="' + xs(AN.ply) + '" y1="0" y2="' + H + '" class="eg-cur" vector-effect="non-scaling-stroke"/>';
    s += '</svg>';
    // marcadores de erros (em HTML para manter os círculos redondos)
    var marks = AN.rep.items.filter(function (it) { return ['Imprecisão', 'Erro', 'Erro grave', 'Brilhante'].indexOf(it.cls) >= 0; }).map(function (it) {
      var i = it.ply + 1;
      return '<i class="egm c-' + it.clsKey + '" style="left:' + (xs(i) / W * 100) + '%;top:' + (ys(cps[i]) / H * 100) + '%" data-ply="' + it.ply + '" title="' + esc(it.moveNo + '. ' + it.sanPT + ' — ' + it.cls) + '"></i>';
    }).join('');
    el.innerHTML = '<div class="eg-wrap">' + s + marks + '</div><div class="eg-leg"><span>↑ vantagem sua</span><span>clique no gráfico para navegar</span><span>↓ vantagem do adversário</span></div>';
    var wrap = $('.eg-wrap', el);
    var pick = function (e) { var r = wrap.getBoundingClientRect(); var i = Math.round((e.clientX - r.left) / r.width * (n - 1)); return Math.max(0, Math.min(n - 1, i)); };
    wrap.onmousemove = function (e) { var i = pick(e); showTip(e, (i === 0 ? 'Início' : Math.ceil(i / 2) + (i % 2 ? '.' : '...') + ' ' + esc(sanPT(AN.rec.moves[i - 1].san))) + ' · <b>' + Coach.fmtEval(cps[i]) + '</b>'); };
    wrap.onmouseleave = hideTip;
    wrap.onclick = function (e) {
      var t = e.target.closest('.egm');
      if (t) { selectItem(+t.dataset.ply); return; }
      AN.variation = null; navTo(pick(e), false);
    };
  }

  function selectItem(ply) {
    AN.variation = null; AN.ply = ply; AN.sel = ply;
    if (AN.tab !== 'lances') { AN.tab = 'lances'; renderReport(); }
    renderAnalysisBoard();
    $$('.mi').forEach(function (el) { el.classList.toggle('open', +el.dataset.ply === ply); });
    var el = $('.mi[data-ply="' + ply + '"]'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function renderReport() {
    var rec = AN.rec, rep = AN.rep, sum = rep.summary;
    var tabs = [['painel', 'Painel'], ['gm', 'Análise do treinador'], ['lances', 'Lances'], ['diag', 'Diagnóstico'], ['plano', 'Plano de estudos'], ['pgn', 'PGN']];
    var head = '<div class="an-head"><div><h2>' + resultText(rec) + ' <small>' + esc(rec.result) + (rec.reason ? ' · ' + REASONS[rec.reason] : '') + '</small></h2><p class="muted sm">' + (rec.userColor === 'w' ? 'Você de brancas' : 'Você de pretas') + ' · ' + esc(rec.levelLabel || '') + ' · ' + fmtDate(rec.date) + ' · análise: ' + esc(rec.engine || '') + (rec.depthInfo ? ' · profundidade média ' + rec.depthInfo.avg + ' (mínima ' + rec.depthInfo.min + ')' : '') + '</p>' +
      (!rec.depthInfo ? '<div class="estat prov"><span class="dot warn"></span> <b>Análise heurística.</b> Feita pelo motor interno, sem o Stockfish: classificações e "melhores lances" são provisórios. Reanalise quando o Stockfish estiver carregado.</div>' : (rec.depthInfo.n < rec.depthInfo.of - 2 || rec.depthInfo.low > rec.depthInfo.n / 4 ? '<div class="estat prov"><span class="dot warn"></span> Parte das posições (' + (rec.depthInfo.of - rec.depthInfo.n + rec.depthInfo.low) + ') foi avaliada com pouca profundidade ou pelo motor interno; essas classificações são provisórias. Use a qualidade "Profunda" para uma revisão mais confiável.</div>' : '')) + '</div></div>';
    var tabsHtml = '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" aria-selected="' + (AN.tab === t[0]) + '" class="tab' + (AN.tab === t[0] ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    var body = '';
    if (AN.tab === 'painel') body = panelHtml(rec, rep);
    if (AN.tab === 'gm') body = gmHtml(rec, rep);
    if (AN.tab === 'lances') body = movesHtml(rec, rep);
    if (AN.tab === 'diag') body = diagHtml(rec, rep);
    if (AN.tab === 'plano') body = planHtml(rec, rep);
    if (AN.tab === 'pgn') body = pgnHtml(rec, rep);
    $('#an-content').innerHTML = head + tabsHtml + '<div class="tab-body">' + body + '</div>';
    $$('.tab', $('#an-content')).forEach(function (b) { b.onclick = function () { AN.tab = b.dataset.tab; renderReport(); }; });
    bindReport();
    if (AN.tab === 'gm') bindGm();
    $$('[data-tabgo]', $('#an-content')).forEach(function (b) { b.onclick = function () { AN.tab = b.dataset.tabgo; renderReport(); }; });
    $$('[data-reanalyze]', $('#an-content')).forEach(function (b) { b.onclick = function () { runAnalysis(AN.rec, true); }; });
  }

  function catBars(cats, why) {
    var keys = Object.keys(Coach.CAT_LABEL);
    return '<div class="bars">' + keys.map(function (k) {
      var v = cats[k];
      return '<div class="brow" data-tip="' + esc(why ? why[k] : '') + '"><span class="bl">' + Coach.CAT_LABEL[k] + '</span><span class="bt">' + (v === null || v === undefined ? '<i class="na"></i>' : '<i style="width:' + (v * 10) + '%"></i>') + '</span><span class="bv">' + (v === null || v === undefined ? 'n/a' : v.toFixed(1)) + '</span></div>';
    }).join('') + '</div>';
  }

  function panelHtml(rec, rep) {
    var s = rep.summary, items = rep.items;
    var errs = s.counts['Imprecisão'] + s.counts['Erro'] + s.counts['Erro grave'];
    var best = items.filter(function (x) { return (x.cls === 'Brilhante' || x.cls === 'Excelente') && (x.sharp || x.ameaca.some(function (a) { return /^(Ameaça|Oportunidade)/.test(a); })); });
    if (!best.length) best = items.filter(function (x) { return x.cls === 'Brilhante' || x.cls === 'Excelente'; });
    best = best.slice(0, 3);
    var worst = items.slice().sort(function (a, b) { return b.drop - a.drop; })[0];
    var sw = s.swing, swItem = null, swText = '';
    if (sw && sw.d >= 8) {
      var mvr = rep.turns[sw.ply], mrec = rec.moves[sw.ply];
      var who = mvr === rec.userColor ? 'seu lance' : 'lance do adversário';
      swText = '<p><b>' + Math.ceil((sw.ply + 1) / 2) + (sw.ply % 2 ? '...' : '.') + ' ' + esc(sanPT(mrec.san)) + '</b> (' + who + '): a avaliação passou de ' + Coach.fmtEval(rep.whiteCps[sw.ply]) + ' para ' + Coach.fmtEval(rep.whiteCps[sw.ply + 1]) + ' (variação de ' + Math.round(sw.d) + ' pontos na probabilidade de vitória).</p><button class="btn ghost sm" data-goto="' + (mvr === rec.userColor ? 'item:' : 'ply:') + sw.ply + '">Ver no tabuleiro</button>';
    } else swText = '<p>Não houve uma virada decisiva: a avaliação oscilou pouco ao longo da partida.</p>';
    var lv = s.level;
    var caveat = 'Estimativa baseada em uma única partida e em avaliações do ' + esc(rec.engine || 'motor') + ' com tempo limitado por posição. Não é um rating Elo; várias partidas dão um retrato mais confiável.';
    var notes = [];
    if (rec.takebacks) notes.push('Você desfez ' + rec.takebacks + ' lance(s): a análise considera apenas a partida final.');
    if (rec.hints) notes.push('Você usou ' + rec.hints + ' dica(s); os lances jogados após uma dica estão marcados na lista.');
    var cmp = compareHtml(rec);
    var gd = gmData(), gw = gd.M.big[rec.userColor];
    var gmCard = '<div class="card gmteaser"><div><h4>🎓 Análise do treinador</h4><p class="sm">' + (gw ? 'Seu maior erro: <b>' + gw.moveNo + (rec.userColor === 'w' ? '. ' : '... ') + esc(gw.san) + '</b> (melhor era ' + esc(gw.bestSan || '—') + '). ' : 'Nenhum erro relevante seu nesta partida. ') + gd.M.list.length + ' momento(s) crítico(s) · prioridades: ' + esc(gd.P.map(function (x) { return x.t; }).join(' · ') || '—') + '</p></div><button class="btn primary" data-tabgo="gm">Abrir a análise do treinador →</button></div>' + (rec.analysisVersion ? '' : gmQuality(rec));
    var rt = Coach.ratingOf(s), ravg = Coach.ratingAverage(Store.games.some(function (g) { return g.id === rec.id; }) ? Store.games : Store.games.concat([rec]));
    var ratingCard = rt == null ? '' : '<div class="card rtcard"><div class="rtbox"><span class="kl">Rating desta partida</span><span class="rtv">' + rt + '<small>/1000</small></span><span class="rtb">' + esc(Coach.ratingBand(rt)) + '</span><div class="rtbar"><i style="width:' + (rt / 10) + '%"></i></div></div>' +
      (ravg ? '<div class="rtbox"><span class="kl">Sua média geral</span><span class="rtv">' + ravg.avg + '<small>/1000</small></span><span class="rtb">' + esc(ravg.band) + (ravg.trend != null ? ' · ' + (ravg.trend >= 0 ? '↑ +' : '↓ ') + ravg.trend + ' nas últimas partidas' : '') + '</span><div class="rtbar"><i style="width:' + (ravg.avg / 10) + '%"></i></div><span class="ks">' + ravg.used + ' partida(s) consideradas, as recentes pesam mais · melhor: ' + ravg.best + '</span></div>' : '') +
      '<p class="sm muted rtnote">Escala própria do aplicativo, de 0 a 1000, medida só pelas suas jogadas: precisão segundo o Stockfish, com desconto por erros graves. Não é Elo. Faixas: 0–199 iniciante absoluto · 200–399 iniciante · 400–599 básico · 600–749 intermediário · 750–899 avançado · 900+ muito forte.</p></div>';
    return gmCard + ratingCard + '<div class="kpis">' +
      '<div class="kpi big"><span class="kl">Nota geral</span><span class="kv">' + s.overall.toFixed(1) + '<small>/10</small></span><span class="ks">média das categorias e da precisão</span></div>' +
      '<div class="kpi"><span class="kl">Precisão</span><span class="kv">' + s.acc.toFixed(0) + '<small>%</small></span><span class="ks">fórmula do Lichess sobre a avaliação do motor</span></div>' +
      '<div class="kpi"><span class="kl">Imprecisões · erros · graves</span><span class="kv md">' + s.counts['Imprecisão'] + ' · ' + s.counts['Erro'] + ' · ' + s.counts['Erro grave'] + '</span><span class="ks">em ' + s.nMoves + ' lances seus</span></div>' +
      '<div class="kpi"><span class="kl">Nível estimado</span><span class="kv sm">' + esc(lv.label) + '</span><span class="ks">ver justificativa abaixo</span></div></div>' +
      (notes.length ? '<p class="note">' + notes.map(esc).join(' ') + '</p>' : '') +
      '<h3>Notas por categoria <small>(passe o mouse para ver a justificativa)</small></h3>' + catBars(s.cats, s.why) +
      '<h3>Classificação dos lances</h3><div class="cls-grid">' + Coach.CLASSES.map(function (c) { return '<div>' + clsBadge(c) + '<b>' + s.counts[c] + '</b></div>'; }).join('') + '</div>' +
      '<h3>Justificativa da nota geral</h3><p>' + overallText(s, rec) + '</p>' +
      '<div class="cards2"><div class="card"><h4>Principais acertos</h4>' + (best.length ? best.map(function (x) { return '<p><button class="lnk" data-goto="item:' + x.ply + '">' + x.moveNo + (rec.userColor === 'w' ? '.' : '...') + ' ' + esc(x.sanPT) + '</button> ' + clsBadge(x.cls) + '<br><small>' + esc((x.good[0] || x.ameaca[0] || '')) + '</small></p>'; }).join('') : '<p class="muted">Nenhum lance de destaque nesta partida.</p>') + '</div>' +
      '<div class="card"><h4>Pior decisão</h4>' + (worst && worst.drop >= 5 ? '<p><button class="lnk" data-goto="item:' + worst.ply + '">' + worst.moveNo + (rec.userColor === 'w' ? '.' : '...') + ' ' + esc(worst.sanPT) + '</button> ' + clsBadge(worst.cls) + '</p><p><small>' + esc(worst.bad[0] || worst.melhor) + '</small></p>' : '<p class="muted">Nenhuma decisão ruim relevante.</p>') + '</div>' +
      '<div class="card"><h4>Momento decisivo</h4>' + swText + '</div>' +
      '<div class="card"><h4>Diagnóstico do nível: ' + esc(lv.label) + '</h4><p><small>Precisão de ' + s.acc.toFixed(0) + '% e ' + lv.rate + ' erro(s) grave(s) a cada 20 lances. ' + levelText(lv.label) + '</small></p><p><small class="muted">' + caveat + '</small></p></div></div>' + lessonRecsHtml(s.tagCount) + cmp;
  }
  function overallText(s, rec) {
    var avail = Object.keys(s.cats).filter(function (k) { return s.cats[k] !== null; });
    var sorted = avail.slice().sort(function (a, b) { return s.cats[b] - s.cats[a]; });
    var hi = sorted.slice(0, 2).map(function (k) { return Coach.CAT_LABEL[k].toLowerCase() + ' (' + s.cats[k].toFixed(1) + ')'; });
    var lo = sorted.slice(-2).reverse().map(function (k) { return Coach.CAT_LABEL[k].toLowerCase() + ' (' + s.cats[k].toFixed(1) + ')'; });
    var r = resultText(rec);
    return 'A nota combina a média das ' + avail.length + ' categorias avaliáveis com a precisão geral (' + s.acc.toFixed(0) + '%). Pontos mais fortes: ' + hi.join(' e ') + '. Pontos mais fracos: ' + lo.join(' e ') + '. ' +
      (r === 'Vitória' && s.overall < 6 ? 'Atenção: você venceu, mas a qualidade das decisões foi irregular; o resultado veio apesar dos erros.' : (r === 'Derrota' && s.overall >= 7 ? 'Você perdeu, mas a maior parte das decisões foi boa: o resultado foi decidido por poucos lances.' : ''));
  }
  function levelText(l) {
    return {
      'Iniciante': 'Os erros graves e as peças perdidas sem compensação ainda decidem a partida; a prioridade é a segurança tática básica.',
      'Iniciante avançado': 'Você conhece os princípios, mas ainda perde material com frequência em lances isolados.',
      'Intermediário': 'Jogo razoavelmente consistente, com erros táticos pontuais e planos nem sempre claros.',
      'Intermediário avançado': 'Boa consistência; as perdas vêm mais de imprecisões posicionais e de cálculo do que de erros grosseiros.',
      'Avançado': 'Alta precisão e poucos erros; o próximo passo é aprofundar a estratégia e a técnica de finais.'
    }[l] || '';
  }
  function compareHtml(rec) {
    var games = Store.games.filter(function (g) { return g.summary && g.id !== rec.id && g.date < rec.date; });
    var prev = games[games.length - 1];
    if (!prev || !rec.summary) return '<h3>Comparação com a partida anterior</h3><p class="muted">Esta é a sua primeira partida analisada. A partir da próxima, a evolução por categoria aparece aqui e na aba Histórico.</p>';
    var rows = Object.keys(Coach.CAT_LABEL).map(function (k) {
      var a = prev.summary.cats[k], b = rec.summary.cats[k];
      if (a === null || b === null || a === undefined || b === undefined) return '<tr><td>' + Coach.CAT_LABEL[k] + '</td><td>' + (a == null ? 'n/a' : a.toFixed(1)) + '</td><td>' + (b == null ? 'n/a' : b.toFixed(1)) + '</td><td>—</td></tr>';
      var d = b - a;
      return '<tr><td>' + Coach.CAT_LABEL[k] + '</td><td>' + a.toFixed(1) + '</td><td>' + b.toFixed(1) + '</td><td class="' + (d > 0.2 ? 'up' : (d < -0.2 ? 'down' : '')) + '">' + (d > 0.2 ? '▲ +' : (d < -0.2 ? '▼ ' : '= ')) + d.toFixed(1) + '</td></tr>';
    }).join('');
    var d0 = rec.summary.overall - prev.summary.overall;
    return '<h3>Comparação com a partida anterior <small>(' + fmtDate(prev.date) + ')</small></h3><p>Nota geral: ' + prev.summary.overall.toFixed(1) + ' → <b>' + rec.summary.overall.toFixed(1) + '</b> (' + (d0 >= 0 ? '+' : '') + d0.toFixed(1) + ').</p><table class="tbl"><thead><tr><th>Categoria</th><th>Anterior</th><th>Atual</th><th>Variação</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function movesHtml(rec, rep) {
    return '<p class="muted sm">Todos os seus lances, na ordem. Clique para abrir a análise completa e ver a posição; as setas mostram o seu lance (laranja/vermelho) e o melhor lance (verde).</p><div class="mlist">' + rep.items.map(function (it) {
      var open = AN.sel === it.ply;
      return '<div class="mi' + (open ? ' open' : '') + (AN.ply === it.ply ? ' on' : '') + '" data-ply="' + it.ply + '">' +
        '<button class="mi-h" data-sel="' + it.ply + '"><span class="mi-n">' + it.moveNo + (rec.userColor === 'w' ? '.' : '...') + '</span><span class="mi-s">' + esc(it.sanPT) + (it.hint ? ' <small title="jogado após dica">💡</small>' : '') + (it.tags.indexOf('tatica_perdida') >= 0 || it.tags.indexOf('mate_perdido') >= 0 ? ' <span class="badge c-grave" title="Melhor oportunidade perdida"><b>✗</b> oportunidade perdida</span>' : '') + '</span>' + clsBadge(it.cls) + '<span class="mi-e">' + Coach.fmtEvalMover(it.cpA) + '</span></button>' +
        '<div class="mi-b">' +
        '<dl>' +
        '<dt>Lance</dt><dd>' + it.moveNo + (rec.userColor === 'w' ? '.' : '...') + ' ' + esc(it.sanPT) + ' <small class="muted">(' + it.uci + ' · ' + it.phase + (typeof it.t === 'number' ? ' · ' + (it.t / 1000).toFixed(1) + ' s' : '') + ')</small></dd>' +
        '<dt>Classificação</dt><dd>' + clsBadge(it.cls) + ' <small class="muted">perda de ' + it.drop.toFixed(1) + ' pontos de probabilidade de vitória · precisão ' + it.acc.toFixed(0) + '%</small></dd>' +
        '<dt>Avaliação</dt><dd>antes: <b>' + Coach.fmtEvalMover(it.cpB) + '</b> → depois: <b>' + Coach.fmtEvalMover(it.cpA) + '</b> <small class="muted">(do seu ponto de vista, profundidade ' + (it.depth || '?') + ')</small></dd>' +
        '<dt>Ameaças e oportunidades</dt><dd>' + it.ameaca.map(esc).join('<br>') + '</dd>' +
        (it.good.length ? '<dt>O que foi bom</dt><dd>' + it.good.map(esc).join('<br>') + '</dd>' : '') +
        (it.bad.length ? '<dt>O que foi ruim</dt><dd>' + it.bad.map(esc).join('<br>') + '</dd>' : (it.drop >= 10 ? '<dt>O que foi ruim</dt><dd>O lance piora a posição de forma relevante segundo o motor (sem um motivo tático simples detectado).</dd>' : '')) +
        '<dt>Havia algo melhor?</dt><dd>' + esc(it.melhor) + '</dd>' +
        (it.why && it.why.length ? '<dt>Por que o melhor lance funciona</dt><dd class="why">' + it.why.map(esc).join('<br>') + '</dd>' : '') +
        (it.refut && it.drop >= 10 ? '<dt>O que deu errado</dt><dd class="why bad">' + esc(it.refut.text) + '</dd>' : '') +
        (it.second && !it.isBest && it.second.uci !== it.uci ? '' : '') +
        (it.pvSan.length && !it.isBest ? '<dt>Variante do motor</dt><dd><span class="pvline">' + it.pvSan.map(esc).join(' ') + '</span></dd>' : '') +
        '<dt>Visualizar</dt><dd class="acts2">' +
          (it.pv.length ? '<button class="btn sm" data-simk="best:' + it.ply + '">▶ Simular melhor linha</button>' : '') +
          (it.refut && it.drop >= 10 ? '<button class="btn sm" data-simk="refut:' + it.ply + '">▶ Simular a resposta ao seu lance</button>' : '') +
          (it.drop >= 5 ? '<button class="btn sm primary" data-retry="' + it.ply + '">↻ Tentar de novo</button>' : '') +
          '<button class="btn sm ghost" data-teach="' + it.ply + '">🎓 Abrir no Professor</button>' +
        '</dd>' +
        '<dt>Conceito</dt><dd><b>' + esc(it.conceptT) + '.</b> ' + esc(it.conceptD) + '<br><small><b>Como perceber antes de jogar:</b> ' + esc(it.conceptComo) + '</small></dd>' +
        '</dl></div></div>';
    }).join('') + '</div><p class="muted sm">Comentários gerados automaticamente pelo aplicativo a partir das avaliações do motor e de regras de detecção (peças desprotegidas, ameaças, princípios de abertura etc.). Avaliações são do motor indicado no topo; nenhum número é inventado.</p>';
  }

  function diagHtml(rec, rep) {
    var d = Coach.diagnosis(rep, rec), C2 = Coach.CONCEPTS;
    var li = function (x) { return '<li><button class="lnk" data-goto="item:' + x.ply + '">' + x.moveNo + (rec.userColor === 'w' ? '.' : '...') + ' ' + esc(x.sanPT) + '</button> ' + clsBadge(x.cls) + ' — ' + esc(x.bad[0] || x.melhor) + '</li>'; };
    var how = function (x) { return '<li><b>' + x.moveNo + '. ' + esc(x.sanPT) + ':</b> ' + esc(C2[x.concept].como) + '</li>'; };
    var sec = function (t, list, empty) { return '<h3>' + t + '</h3>' + (list.length ? '<ul class="dl">' + list.join('') + '</ul>' : '<p class="muted">' + empty + '</p>'); };
    return sec('Os três maiores erros', d.top3.map(li), 'Nenhum erro relevante (perda ≥ 10 pontos de probabilidade).') +
      '<h3>O erro que mais comprometeu a posição</h3>' + (d.worst ? '<ul class="dl">' + li(d.worst) + '</ul><p>' + esc(d.worst.melhor) + '</p>' : '<p class="muted">Nenhum.</p>') +
      sec('Oportunidades de ataque que você deixou passar', d.missed.map(li), 'Nenhuma oportunidade tática clara perdida.') +
      sec('Ameaças do adversário que não foram percebidas', d.ignored.map(li), 'Nenhuma ameaça ignorada detectada.') +
      sec('Peças desenvolvidas de forma incorreta', d.devIssues.map(function (x) { return '<li>' + esc(x) + '</li>'; }), 'Nenhum problema de desenvolvimento detectado.') +
      sec('Peças mal posicionadas', d.misplaced.map(function (x) { return '<li>' + esc(x) + '</li>'; }), 'Nenhuma peça ficou claramente fora de jogo.') +
      sec('Momentos em que era preciso calcular mais', d.calc.map(li), 'Nas posições táticas, você não cometeu erros relevantes.') +
      sec('Como identificar cada problema antes de jogar', d.top3.concat(d.missed, d.ignored).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 6).map(how), 'Continue aplicando a checagem de segurança antes de cada lance.');
  }

  // ---------- ANÁLISE DO TREINADOR (Grande Mestre): momentos críticos, comparação de linhas, estratégia, prioridades ----------
  var GM_ICON = { maior_erro: '⚠', virada: '⇅', mate_perdido: '♚', material_perdido: '⚔', estrategica: '♜' };
  function gmData() { if (!AN.rep.gm) { var S = Coach.strategy(AN.rec, AN.rep); AN.rep.gm = { M: Coach.moments(AN.rec, AN.rep), S: S, P: Coach.priorities(AN.rep, S) }; } return AN.rep.gm; }
  function fmtW(cpMover, mover) { return Coach.fmtEval(mover === 'w' ? cpMover : -cpMover); }
  function lineSans(fen, ucis, n) { var g = new C.Game(fen), out = []; for (var i = 0; i < Math.min(n || 99, ucis.length); i++) { var m = g.moveFromUci(ucis[i]); if (!m) break; out.push(sanPT(g.san(m))); g.make(m); } return out; }
  function gmQuality(rec) {
    var ver = rec.verified, di = rec.depthInfo;
    if (!di) return '<div class="estat prov"><span class="dot warn"></span><div><b>Análise heurística, sem o Stockfish.</b> As classificações e as "melhores jogadas" desta partida vieram do motor interno e não foram verificadas. Não tire conclusões delas. <button class="btn sm" data-reanalyze>Reanalisar com o Stockfish</button></div></div>';
    if (!rec.analysisVersion) return '<div class="estat prov"><span class="dot warn"></span><div><b>Análise feita antes da verificação.</b> Nesta partida, o lance jogado e o melhor lance foram avaliados em buscas separadas, o que pode gerar classificações imprecisas. <button class="btn sm primary" data-reanalyze>Reanalisar com verificação</button></div></div>';
    return '<div class="estat ok"><span class="dot ok"></span><div><b>Análise verificada pelo ' + esc(rec.engine || 'Stockfish') + '.</b> Profundidade média ' + di.avg + ' (mínima ' + di.min + '). ' + (ver ? ver.ok + ' de ' + ver.n + ' lances que perderam avaliação foram reverificados com o lance jogado e o melhor lance comparados na mesma busca, com mais profundidade.' : '') + (di.n < di.of - 2 ? ' Atenção: ' + (di.of - di.n) + ' posição(ões) foram avaliadas sem o Stockfish e aparecem como provisórias.' : '') + '</div></div>';
  }
  function gmExplainHtml(m) {
    var p = m.p, it = itemAt(m.ply), fen = AN.rep.fens[m.ply], mine = m.color === AN.rec.userColor;
    var row = function (n, t, x) { return x ? '<div class="xrow"><span class="xic">' + n + '</span><div><b class="xl">' + t + '</b><p>' + x + '</p></div></div>' : ''; };
    var who = mine ? 'Você' : 'O adversário';
    var pd = p || (it ? { san: it.sanPT, cpBest: it.cpB, cpPl: it.cpA, bestSan: it.bestSan, bestPv: it.pv, playedPv: it.playedPv || [it.uci].concat(it.refut ? it.refut.pv : []), mover: AN.rec.userColor, drop: it.drop, verified: it.verified, prov: it.prov, depth: it.depth } : null);
    if (!pd) return '';
    var bestLine = pd.bestPv && pd.bestPv.length ? lineSans(fen, pd.bestPv, 8) : [], playedLine = pd.playedPv && pd.playedPv.length ? lineSans(fen, pd.playedPv, 8) : [];
    var why = it && mine ? (it.refut ? esc(it.refut.text) + ' ' : '') + esc((it.bad || []).join(' ')) : (playedLine.length > 1 ? 'A melhor resposta é ' + esc(playedLine[1]) + ' (linha do motor: ' + esc(playedLine.join(' ')) + ').' : '');
    var whyBest = it && mine && it.why && it.why.length ? it.why.join(' ').replace(new RegExp('^' + (pd.bestSan || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '') : '';
    var alt = pd.bestSan ? '<b>' + esc(pd.bestSan) + '</b>' + (whyBest ? ' — ' + esc(whyBest) : '') : '—';
    var concept = it && mine ? '<b>' + esc(it.conceptT) + '.</b> ' + esc(it.conceptD) : '';
    var como = it && mine ? esc(it.conceptComo) : 'Compare com os seus lances: o mesmo padrão pode aparecer contra você.';
    var lim = pd.prov && !pd.verified ? '<div class="estat prov"><span class="dot warn"></span>Esta posição não foi analisada com profundidade suficiente: a explicação é provisória.</div>' : '';
    return lim + '<div class="xcard gmx">' +
      row('1', 'O que ' + (mine ? 'você fez' : 'o adversário fez'), who + ' jogou <b>' + esc(pd.san) + '</b>. Avaliação antes do lance: ' + fmtW(pd.cpBest, pd.mover) + '; depois: ' + fmtW(pd.cpPl, pd.mover) + ' (do ponto de vista das brancas). Perda: ' + Math.round(pd.drop) + ' pontos de probabilidade de vitória.') +
      row('2', 'Por que foi um problema', why || 'O motor encontrou um lance claramente superior.') +
      row('3', 'Melhor alternativa', alt + (pd.depth ? ' <small class="muted">(verificado na profundidade ' + pd.depth + ')</small>' : '')) +
      row('4', 'Sequência provável depois da melhor jogada', bestLine.length ? esc(bestLine.join(' ')) : '—') +
      row('5', 'Conceito envolvido', concept || (m.type === 'mate_perdido' ? '<b>Padrões de xeque-mate.</b> Havia uma sequência forçada.' : m.type === 'material_perdido' ? '<b>Ganhar material.</b> Havia uma peça ou peão para ganhar com a sequência acima.' : 'Ver a linha do motor.')) +
      row('6', 'Como identificar no futuro', como) + '</div>';
  }
  function gmCompareHtml(i) { return '<div class="gmcmp"><div class="card cmpcol"><h4 class="red">✗ Lance jogado</h4><div class="gmcap" id="gml-cap-a' + i + '"></div><div class="bwrap"><div class="board" id="gml-a' + i + '"></div></div><div id="gml-ca' + i + '"></div></div><div class="card cmpcol"><h4 class="grn">✓ Melhor alternativa (Stockfish)</h4><div class="gmcap" id="gml-cap-b' + i + '"></div><div class="bwrap"><div class="board" id="gml-b' + i + '"></div></div><div id="gml-cb' + i + '"></div></div></div>'; }
  function gmMountCompare(i, m) {
    var fen = AN.rep.fens[m.ply], p = m.p || Coach.plyData(AN.rec, AN.rep)[m.ply];
    var mk = function (side, ucis, title, cpEnd) {
      var g = new C.Game(fen), moves = [];
      ucis.slice(0, 7).forEach(function (u) { var mv = g.moveFromUci(u); if (!mv) return; moves.push([u, '']); g.make(mv); });
      var cap = $('#gml-cap-' + side + i);
      new Viewer({ start: fen, moves: moves, board: $('#gml-' + side + i), ctrl: $('#gml-c' + side + i), sf: false, orient: AN.rec.userColor, startAt: moves.length ? 1 : 0, speed: 1600,
        onStep: function (k, v) { cap.innerHTML = '<b>' + esc(title) + '</b> · avaliação depois do lance: <b>' + fmtW(cpEnd, p.mover) + '</b><br><span class="muted sm">' + (k ? 'Linha: ' + esc(v.sans.slice(0, k).join(' ')) : 'Posição antes do lance (avaliação ' + fmtW(p.cpBest, p.mover) + ')') + '</span>'; } });
    };
    mk('a', p.playedPv && p.playedPv.length ? p.playedPv : [p.uci], 'Jogado: ' + p.san, p.cpPl);
    mk('b', p.bestPv && p.bestPv.length ? p.bestPv : [p.best], 'Melhor: ' + (p.bestSan || '—'), p.cpBest);
  }
  function gmHtml(rec, rep) {
    var D = gmData(), uc = rec.userColor;
    var pr = D.P.map(function (x, i) {
      var rec2 = x.key ? AL.recommend((function () { var o = {}; o[x.key] = 3; return o; })(), acProg().prog, 1)[0] : null;
      return '<div class="card gmpri"><span class="gmn">' + (i + 1) + '</span><div><h4>' + esc(x.t) + '</h4><p class="sm">' + esc(x.why) + '</p>' + (x.moves.length ? '<p class="sm"><b>Onde aconteceu:</b> ' + esc(x.moves.join('; ')) + '</p>' : '') + (x.como ? '<p class="sm"><b>Como treinar:</b> ' + esc(x.como) + '</p>' : '') + (rec2 ? '<button class="btn sm" data-lesson="' + rec2.lesson.id + '">🎓 Aula: ' + esc(rec2.lesson.title) + '</button>' : '') + '</div></div>';
    }).join('');
    var ms = D.M.list.map(function (m, i) {
      var mine = m.color === uc;
      return '<div class="gmm' + (mine ? ' mine' : '') + '" data-gmi="' + i + '"><div class="gmh"><span class="gmic">' + (GM_ICON[m.type] || '•') + '</span><div class="gmt"><b>' + esc(m.title) + '</b><span class="sm muted">' + esc(m.text) + '</span></div>' + (m.cls ? clsBadge(m.cls) : '') + '</div>' +
        '<div class="row"><button class="btn sm" data-goto="' + (mine && itemAt(m.ply) ? 'item:' + m.ply : 'ply:' + m.ply) + '">Ver no tabuleiro</button><button class="btn sm primary" data-gmopen="' + i + '">Explicação e comparação das linhas</button></div><div class="gmbody" id="gmb' + i + '" hidden></div></div>';
    }).join('');
    var st = D.S.map(function (s) { return '<li class="' + (s.ok === false ? 'warn' : 'ok') + '"><b>' + (s.ok === false ? '⚠ ' : '✓ ') + esc(s.t) + ':</b> ' + esc(s.text) + '</li>'; }).join('');
    return gmQuality(rec) +
      '<h3>As três prioridades de treino desta partida</h3><p class="sm muted">Tiradas apenas dos erros encontrados nesta partida (ordem: quanto cada tema custou em probabilidade de vitória).</p>' + (pr || '<p>Nenhum erro relevante foi encontrado: todos os seus lances ficaram a menos de 5 pontos de probabilidade de vitória da melhor jogada.</p>') +
      '<h3>Momentos críticos</h3><p class="sm muted">Maior erro de cada jogador, mudanças de vantagem, oportunidades perdidas (mate e material, medidas na linha do motor) e decisões estratégicas que pioraram a posição.</p>' + (ms || '<p>Nenhum momento crítico: a avaliação não mudou de forma relevante durante a partida.</p>') +
      '<h3>Avaliação estratégica</h3><ul class="gmst">' + st + '</ul>';
  }
  function bindGm() {
    var root = $('#an-content'), D = AN.rep.gm;
    $$('[data-gmopen]', root).forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.gmopen, body = $('#gmb' + i), m = D.M.list[i];
        var open = body.hidden; $$('.gmbody', root).forEach(function (x) { x.hidden = true; x.innerHTML = ''; });
        if (!open) return;
        stopViewers();
        body.innerHTML = gmExplainHtml(m) + gmCompareHtml(i); body.hidden = false;
        gmMountCompare(i, m);
        AN.variation = null; navTo(m.ply, false);
      };
    });
    $$('[data-reanalyze]', root).forEach(function (b) { b.onclick = function () { runAnalysis(AN.rec, true); }; });
  }

  function planHtml(rec, rep) {
    var p = Coach.studyPlan(rep.summary, rec.userColor, rep.items);
    var tc = rep.summary.tagCount;
    return lessonRecsHtml(rep.summary.tagCount) + '<p>Plano gerado a partir das deficiências encontradas nesta partida' + (Store.games.length > 1 ? ' (veja na aba Histórico os erros que se repetem entre partidas)' : '') + '.</p>' +
      '<h3>1. As três prioridades</h3>' + p.priorities.map(function (x, i) {
        return '<div class="card"><h4>' + (i + 1) + 'ª — ' + esc(x.tema) + ' <small>(' + esc(x.label) + ': ' + x.score.toFixed(1) + ')</small></h4><p><small>' + esc(x.why) + '</small></p><ul>' + x.ex.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul><p class="links">' + x.links.map(function (l) { return '<a href="' + l.u + '" target="_blank" rel="noopener">' + esc(l.t) + '</a>'; }).join(' · ') + '</p></div>';
      }).join('') +
      '<h3>2. Padrões táticos para aprender</h3><ul>' + p.patterns.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<h3>3. Exercícios de cálculo</h3><ul><li>Resolva 3 problemas por dia sem mover as peças: escreva a variante completa (lances seus e respostas) e só então confira.</li><li>Antes de cada lance nas partidas, liste para os dois lados: xeques, capturas e ameaças.</li>' + (tc.peca_pendurada || tc.ameaca_ignorada ? '<li>Para o seu erro mais frequente nesta partida (peças desprotegidas): depois de escolher o lance, conte atacantes e defensores de cada peça sua.</li>' : '') + '</ul>' +
      '<h3>4. Conceitos estratégicos</h3><p class="sm muted">Clique para ver o conceito acontecendo no tabuleiro, com exercícios.</p><div class="oplist">' + p.strategic.map(function (x) { var cid = CONCEPT_BY_TEMA[x], k = cid && Concepts.get(cid); return k ? '<button class="oprow" data-concept="' + cid + '">' + conceptThumb(k) + '<span><b>' + esc(x) + '</b><small>' + esc(k.sum) + '</small></span><span class="chev">›</span></button>' : '<p>' + esc(x) + '</p>'; }).join('') + '</div><button class="lnk sm" data-allconcepts>Ver todos os conceitos →</button>' +
      '<h3>5. Aberturas recomendadas</h3><p class="sm muted">Clique para ver a demonstração lance a lance, com a explicação de cada movimento.</p><div class="oplist">' + p.openings.map(function (o) { var op = o.id && Openings.get(o.id); return op ? openingRow(op).replace('</small></span>', ' — ' + esc(o.d) + '</small></span>') : '<p><b>' + esc(o.n) + '</b>: ' + esc(o.d) + '</p>'; }).join('') + '</div>' +
      '<h3>6. Rotina diária (30 minutos)</h3><ol class="routine">' + p.routine.map(function (r) { return '<li><span class="min">' + r.min + ' min</span>' + esc(r.t) + '</li>'; }).join('') + '</ol>' +
      '<p class="muted sm">Os links levam aos temas de treino gratuitos do Lichess.</p>';
  }

  function buildPgn(rec, rep) {
    var d = new Date(rec.date), ds = d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
    var eng = 'Claude (' + (rec.levelLabel || '') + ')';
    var h = [['Event', 'Treino com Claude'], ['Site', 'Aplicativo de xadrez com treinador'], ['Date', ds], ['White', rec.userColor === 'w' ? 'Você' : eng], ['Black', rec.userColor === 'b' ? 'Você' : eng], ['Result', rec.result || '*']];
    if (rec.reason) h.push(['Termination', REASONS[rec.reason] || rec.reason]);
    if (rec.clock && rec.clock.enabled) h.push(['TimeControl', (rec.clock.base / 1000) + '+' + (rec.clock.inc / 1000)]);
    if (rec.startFen !== C.START) { h.push(['SetUp', '1']); h.push(['FEN', rec.startFen]); }
    var map = {}; if (rep) rep.items.forEach(function (it) { map[it.ply] = it; });
    var out = h.map(function (x) { return '[' + x[0] + ' "' + x[1].replace(/"/g, "'") + '"]'; }).join('\n') + '\n\n';
    var black = rec.startFen.split(' ')[1] === 'b', num = +rec.startFen.split(' ')[5] || 1, txt = '';
    rec.moves.forEach(function (m, i) {
      var white = black ? i % 2 === 1 : i % 2 === 0;
      if (white) txt += num + '. '; else if (i === 0) txt += num + '... ';
      txt += m.san;
      var it = map[i];
      if (it) { if (it.nag) txt += it.nag; txt += ' {' + it.cls + (it.bestSan && !it.isBest && it.drop > 2 ? '; melhor: ' + it.bestSan : '') + '}'; }
      if (rep && rep.whiteCps[i + 1] !== undefined) txt += ' {[%eval ' + (Math.abs(rep.whiteCps[i + 1]) >= 9000 ? '#' + (rep.whiteCps[i + 1] > 0 ? '' : '-') + Math.max(1, Math.round((10000 - Math.abs(rep.whiteCps[i + 1])) / 10)) : (rep.whiteCps[i + 1] / 100).toFixed(2)) + ']}';
      txt += ' ';
      if (!white) num++;
    });
    return out + txt + (rec.result || '*') + '\n';
  }
  function pgnHtml(rec, rep) {
    var pgn = buildPgn(rec, rep);
    return '<p>PGN com as classificações (notação internacional, em inglês, para importar em qualquer plataforma).</p><textarea class="pgn" readonly id="pgn-text">' + esc(pgn) + '</textarea><div class="row"><button class="btn primary" id="pgn-copy">Copiar PGN</button><button class="btn ghost" id="pgn-dl">Baixar arquivo .pgn</button></div>';
  }
  async function copyText(text, ta) {
    try { await navigator.clipboard.writeText(text); toast('PGN copiado.'); }
    catch (e) { if (ta) { ta.focus(); ta.select(); } toast('Não foi possível copiar automaticamente: o texto foi selecionado, use Ctrl+C.'); }
  }
  async function downloadText(name, text) {
    try {
      var dl = window.claude && window.claude.use ? await withTimeout(window.claude.use('downloads'), 8000) : null;
      if (!dl) { toast('Download indisponível nesta visualização: use "Copiar PGN".'); return; }
      await dl.save({ filename: name, data: text });
    } catch (e) { toast('Download não concluído. Use "Copiar PGN".'); }
  }

  function bindReport() {
    var root = $('#an-content');
    $$('[data-opening]', root).forEach(function (b) { b.onclick = function () { openOpening(b.dataset.opening, 'analysis'); }; });
    $$('[data-concept]', root).forEach(function (b) { b.onclick = function () { openConcept(b.dataset.concept, 'analysis'); }; });
    $$('[data-allconcepts]', root).forEach(function (b) { b.onclick = function () { LIB.from = 'analysis'; openConcepts(); }; });
    $$('[data-sel]', root).forEach(function (b) {
      b.onclick = function () {
        var ply = +b.dataset.sel, item = b.closest('.mi');
        var wasOpen = item.classList.contains('open');
        $$('.mi', root).forEach(function (x) { x.classList.remove('open'); });
        AN.sel = wasOpen ? null : ply;
        if (!wasOpen) item.classList.add('open');
        AN.variation = null; AN.ply = ply; renderAnalysisBoard();
      };
    });
    $$('[data-var]', root).forEach(function (b) { b.onclick = function () { startVariation(itemAt(+b.dataset.var), 'best'); }; });
    $$('[data-simk]', root).forEach(function (b) { b.onclick = function () { var s = b.dataset.simk.split(':'); startVariation(itemAt(+s[1]), s[0]); }; });
    $$('[data-retry]', root).forEach(function (b) { b.onclick = function () { startRetry(itemAt(+b.dataset.retry)); }; });
    $$('[data-teach]', root).forEach(function (b) { b.onclick = function () { var it = itemAt(+b.dataset.teach); openTeacher(AN.rep.fens[it.ply], '(Posição da sua partida, antes do lance ' + it.moveNo + '.)'); }; });
    $$('[data-lesson]', root).forEach(function (b) { b.onclick = function () { openLesson(b.dataset.lesson); }; });
    $$('[data-goto]', root).forEach(function (b) {
      b.onclick = function () {
        var v = b.dataset.goto.split(':');
        if (v[0] === 'item') selectItem(+v[1]); else { AN.variation = null; navTo(+v[1], false); }
        if (window.innerWidth < 900) $('#an-board-col').scrollIntoView({ behavior: 'smooth' });
      };
    });
    $$('.brow', root).forEach(function (r) { r.onmousemove = function (e) { if (r.dataset.tip) showTip(e, esc(r.dataset.tip)); }; r.onmouseleave = hideTip; r.onclick = function () { toast(r.dataset.tip, 6000); }; });
    var cp = $('#pgn-copy'); if (cp) cp.onclick = function () { copyText($('#pgn-text').value, $('#pgn-text')); };
    var dl = $('#pgn-dl'); if (dl) dl.onclick = function () { downloadText('partida-' + new Date(AN.rec.date).toISOString().slice(0, 10) + '.pgn', $('#pgn-text').value); };
  }

  // =====================================================================
  // HISTÓRICO E EVOLUÇÃO
  // =====================================================================
  function renderHistory() {
    var games = Store.games.filter(function (g) { return g.summary; });
    var el = $('#hist-content');
    var mode = Store.mode === 'nuvem' ? 'Histórico salvo na sua conta (privado).' : 'Histórico salvo apenas neste navegador; faça backup (.json) nas configurações ou exporte em PGN.';
    if (!games.length) {
      el.innerHTML = '<p class="muted">' + mode + '</p><p>Nenhuma partida analisada ainda. Jogue uma partida ou importe um PGN abaixo.</p>' + importHtml();
      bindImport(); return;
    }
    var last = games[games.length - 1], prev = games[games.length - 2];
    // erros recorrentes
    var tagGames = {};
    games.forEach(function (g) { Object.keys(g.summary.tagCount || {}).forEach(function (t) { if (!Coach.CONCEPTS[t]) return; tagGames[t] = tagGames[t] || { n: 0, total: 0, recent: 0 }; tagGames[t].n++; tagGames[t].total += g.summary.tagCount[t]; }); });
    games.slice(-3).forEach(function (g) { Object.keys(g.summary.tagCount || {}).forEach(function (t) { if (tagGames[t]) tagGames[t].recent++; }); });
    var rec = Object.keys(tagGames).sort(function (a, b) { return tagGames[b].n - tagGames[a].n || tagGames[b].total - tagGames[a].total; }).slice(0, 8);
    // médias por categoria
    var catKeys = Object.keys(Coach.CAT_LABEL);
    var avgCats = {}; catKeys.forEach(function (k) { var v = games.map(function (g) { return g.summary.cats[k]; }).filter(function (x) { return x !== null && x !== undefined; }); avgCats[k] = v.length ? Math.round(Coach.mean(v) * 10) / 10 : null; });
    var wins = games.filter(function (g) { return resultText(g) === 'Vitória'; }).length, draws = games.filter(function (g) { return resultText(g) === 'Empate'; }).length;
    var RA = Coach.ratingAverage(games);
    var html = '<p class="muted">' + mode + '</p>' +
      (RA ? '<div class="card rtcard"><div class="rtbox"><span class="kl">Sua média geral (0 a 1000)</span><span class="rtv">' + RA.avg + '<small>/1000</small></span><span class="rtb">' + esc(RA.band) + (RA.trend != null ? ' · ' + (RA.trend >= 0 ? '↑ +' : '↓ ') + RA.trend + ' nas últimas partidas' : '') + '</span><div class="rtbar"><i style="width:' + (RA.avg / 10) + '%"></i></div><span class="ks">' + RA.used + ' das ' + RA.n + ' partida(s) consideradas (as recentes pesam mais) · melhor partida: ' + RA.best + '</span></div>' +
        '<div class="rtbox">' + lineChart(RA.series.map(function (x) { return { v: x.r, l: fmtDate(x.d) }; }), 1000, 'rating') + '</div><p class="sm muted rtnote">Rating do aplicativo: medido só pelas suas jogadas (precisão segundo o Stockfish, com desconto por erros graves). Não é Elo.</p></div>' : '') +
      '<div class="kpis"><div class="kpi"><span class="kl">Partidas analisadas</span><span class="kv">' + games.length + '</span><span class="ks">' + wins + ' vitória(s) · ' + draws + ' empate(s) · ' + (games.length - wins - draws) + ' derrota(s)</span></div>' +
      '<div class="kpi"><span class="kl">Última nota geral</span><span class="kv">' + last.summary.overall.toFixed(1) + '</span><span class="ks">' + (prev ? (last.summary.overall - prev.summary.overall >= 0 ? '▲ +' : '▼ ') + (last.summary.overall - prev.summary.overall).toFixed(1) + ' sobre a anterior' : 'primeira partida') + '</span></div>' +
      '<div class="kpi"><span class="kl">Precisão média</span><span class="kv">' + Coach.mean(games.map(function (g) { return g.summary.acc; })).toFixed(0) + '<small>%</small></span><span class="ks">todas as partidas</span></div>' +
      '<div class="kpi"><span class="kl">Nível (última partida)</span><span class="kv sm">' + esc(last.summary.level.label) + '</span><span class="ks">estimativa, não é Elo</span></div></div>' +
      '<h3>Evolução da nota geral</h3>' + lineChart(games.map(function (g) { return { v: g.summary.overall, l: fmtDate(g.date) + ' · ' + resultText(g) }; }), 10, 'nota geral') +
      '<h3>Evolução da precisão</h3>' + lineChart(games.map(function (g) { return { v: g.summary.acc, l: fmtDate(g.date) + ' · ' + resultText(g) }; }), 100, 'precisão') +
      phaseHtml(games) + colorHtml(games) + trainingHistHtml() +
      '<h3>Evolução por categoria</h3><div class="smalls">' + catKeys.map(function (k) {
        var pts = games.map(function (g) { return { v: g.summary.cats[k], l: fmtDate(g.date) }; });
        var lastV = last.summary.cats[k];
        return '<div class="small"><div class="sh"><span>' + Coach.CAT_LABEL[k] + '</span><b>' + (lastV == null ? 'n/a' : lastV.toFixed(1)) + '</b></div>' + sparkline(pts) + '<small class="muted">média ' + (avgCats[k] == null ? 'n/a' : avgCats[k].toFixed(1)) + '</small></div>';
      }).join('') + '</div>' +
      '<h3>Erros recorrentes e dificuldades persistentes</h3>' + (rec.length ? '<table class="tbl"><thead><tr><th>Padrão</th><th>Partidas</th><th>Ocorrências</th><th>Situação</th></tr></thead><tbody>' + rec.map(function (t) {
        var x = tagGames[t], persist = x.recent >= 2;
        return '<tr><td>' + esc(Coach.CONCEPTS[t].t) + '</td><td>' + x.n + ' de ' + games.length + '</td><td>' + x.total + '</td><td>' + (persist ? '<span class="badge c-erro"><b>!</b> persistente</span>' : (games.length >= 3 && x.recent === 0 ? '<span class="badge c-excelente"><b>✓</b> corrigido recentemente</span>' : '<span class="badge c-boa"><b>•</b> observar</span>')) + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="muted">Nenhum padrão de erro recorrente detectado.</p>') +
      '<h3>Recomendação de estudo atual</h3>' + historyAdvice(avgCats, rec, tagGames, games) +
      '<h3>Partidas</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Data</th><th>Cor</th><th>Nível</th><th>Resultado</th><th>Rating</th><th>Nota</th><th>Precisão</th><th>Erros graves</th><th></th></tr></thead><tbody>' +
      games.slice().reverse().map(function (g) {
        return '<tr><td>' + fmtDate(g.date) + '</td><td>' + (g.userColor === 'w' ? 'Brancas' : 'Pretas') + '</td><td>' + esc(g.levelLabel || '') + '</td><td>' + resultText(g) + ' <small class="muted">' + esc(g.result) + '</small></td><td><b>' + (Coach.ratingOf(g.summary) == null ? '—' : Coach.ratingOf(g.summary)) + '</b></td><td>' + g.summary.overall.toFixed(1) + '</td><td>' + g.summary.acc.toFixed(0) + '%</td><td>' + g.summary.counts['Erro grave'] + '</td><td class="acts"><button class="btn ghost sm" data-review="' + g.id + '">Revisar</button><button class="btn ghost sm" data-del="' + g.id + '" aria-label="Excluir partida">Excluir</button></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="row"><button class="btn ghost" id="export-all">Copiar todas as partidas em PGN</button><button class="btn ghost" id="export-dl">Baixar todas (.pgn)</button></div>' + importHtml();
    el.innerHTML = html;
    $$('[data-review]', el).forEach(function (b) { b.onclick = function () { openReview(b.dataset.review); }; });
    $$('[data-del]', el).forEach(function (b) { b.onclick = async function () { var ok = await dialog('Excluir partida', '<p>Excluir esta partida e sua análise do histórico? Essa ação não pode ser desfeita.</p>', [{ label: 'Cancelar', value: false }, { label: 'Excluir', danger: true, value: true }]); if (ok) { await Store.remove(b.dataset.del); renderHistory(); } }; });
    var all = function () { return games.map(function (g) { return buildPgn(g, safeRep(g)); }).join('\n'); };
    $('#export-all').onclick = function () { copyText(all()); };
    $('#export-dl').onclick = function () { downloadText('minhas-partidas.pgn', all()); };
    $$('.lc-wrap', el).forEach(bindLineChart);
    $$('[data-nav]', el).forEach(function (b) { b.onclick = function () { show(b.dataset.nav); }; });
    bindImport();
  }
  function phaseAccOf(g) {
    if (g.summary && g.summary.phaseAcc) return g.summary.phaseAcc;
    var rep = repOf(g); if (!rep) return null;
    var pa = {}; ['abertura', 'meio-jogo', 'final'].forEach(function (ph) { var v = rep.items.filter(function (x) { return x.phase === ph; }).map(function (x) { return x.acc; }); pa[ph] = v.length >= 2 ? Math.round(Coach.mean(v)) : null; });
    return pa;
  }
  function phaseHtml(games) {
    var rows = ['abertura', 'meio-jogo', 'final'].map(function (ph) {
      var vals = games.map(function (g) { var p = phaseAccOf(g); return p ? p[ph] : null; }).filter(function (v) { return v !== null && v !== undefined; });
      var last = (function () { for (var i = games.length - 1; i >= 0; i--) { var p = phaseAccOf(games[i]); if (p && p[ph] != null) return p[ph]; } return null; })();
      return '<tr><td>' + ph.charAt(0).toUpperCase() + ph.slice(1) + '</td><td>' + (vals.length ? Math.round(Coach.mean(vals)) + '%' : 'n/a') + '</td><td>' + (last == null ? 'n/a' : last + '%') + '</td><td>' + vals.length + '</td></tr>';
    }).join('');
    return '<h3>Precisão por fase da partida</h3><table class="tbl"><thead><tr><th>Fase</th><th>Média</th><th>Última partida</th><th>Partidas com dados</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function colorHtml(games) {
    var rows = ['w', 'b'].map(function (c) {
      var gs = games.filter(function (g) { return g.userColor === c; }); if (!gs.length) return '';
      var w = gs.filter(function (g) { return resultText(g) === 'Vitória'; }).length, d = gs.filter(function (g) { return resultText(g) === 'Empate'; }).length;
      return '<tr><td>' + (c === 'w' ? 'Brancas' : 'Pretas') + '</td><td>' + gs.length + '</td><td>' + w + ' / ' + d + ' / ' + (gs.length - w - d) + '</td><td>' + Math.round(Coach.mean(gs.map(function (g) { return g.summary.acc; }))) + '%</td><td>' + Coach.mean(gs.map(function (g) { return g.summary.overall; })).toFixed(1) + '</td></tr>';
    }).join('');
    return '<h3>Desempenho por cor</h3><table class="tbl"><thead><tr><th>Cor</th><th>Partidas</th><th>V / E / D</th><th>Precisão média</th><th>Nota média</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  function trainingHistHtml() {
    var st = Training.stats(), d = Training.data(), byTheme = {};
    Training.puzzles().forEach(function (p) { var t = byTheme[p.theme] || (byTheme[p.theme] = { n: 0, ok: 0 }); t.n++; if (d[p.key] && d[p.key].ok) t.ok++; });
    var themes = Object.keys(byTheme);
    return '<h3>Treino dos seus erros</h3><p class="sm">' + st.okNow + ' posição(ões) resolvida(s), ' + st.attempts + ' tentativa(s), ' + (st.attempts ? Math.round(st.first / st.attempts * 100) : 0) + '% acertadas de primeira. <button class="lnk" data-nav="train">Ir para o treino →</button></p>' +
      (themes.length ? '<table class="tbl"><thead><tr><th>Tema</th><th>Posições</th><th>Resolvidas</th></tr></thead><tbody>' + themes.map(function (t) { return '<tr><td>' + esc(t) + '</td><td>' + byTheme[t].n + '</td><td>' + byTheme[t].ok + '</td></tr>'; }).join('') + '</tbody></table>' : '');
  }
  function safeRep(g) { try { return g.evals ? Coach.analyze(g) : null; } catch (e) { return null; } }
  function historyAdvice(avgCats, rec, tagGames, games) {
    var keys = Object.keys(avgCats).filter(function (k) { return avgCats[k] !== null; }).sort(function (a, b) { return avgCats[a] - avgCats[b]; }).slice(0, 3);
    var persist = rec.filter(function (t) { return tagGames[t].recent >= 2; });
    return '<ul>' + keys.map(function (k) { return '<li><b>' + Coach.CAT_LABEL[k] + '</b> (média ' + avgCats[k].toFixed(1) + '): é uma das três categorias mais fracas no conjunto das partidas.</li>'; }).join('') +
      (persist.length ? '<li>Dificuldades persistentes nas últimas partidas: ' + persist.map(function (t) { return '<b>' + esc(Coach.CONCEPTS[t].t) + '</b>'; }).join(', ') + '. ' + esc(Coach.CONCEPTS[persist[0]].como) + '</li>' : '') + '</ul><p class="muted sm">Abra a última partida e veja a aba "Plano de estudos" para os exercícios detalhados.</p>';
  }
  function lineChart(pts, max, name) {
    var W = 600, H = 160, pad = 24, n = pts.length;
    var x = function (i) { return n <= 1 ? W / 2 : pad + i / (n - 1) * (W - 2 * pad); };
    var y = function (v) { return H - 18 - v / max * (H - 30); };
    var s = '<div class="lc-wrap" data-pts="' + esc(JSON.stringify(pts)) + '" data-max="' + max + '"><svg viewBox="0 0 ' + W + ' ' + H + '" class="lc" role="img" aria-label="Gráfico da ' + name + ' por partida">';
    [0, max / 2, max].forEach(function (g) { s += '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + y(g) + '" y2="' + y(g) + '" class="grid"/><text x="2" y="' + (y(g) + 4) + '" class="ax">' + g + '</text>'; });
    s += '<polyline points="' + pts.map(function (p, i) { return x(i) + ',' + y(p.v); }).join(' ') + '" class="lc-line"/>';
    pts.forEach(function (p, i) { s += '<circle cx="' + x(i) + '" cy="' + y(p.v) + '" r="4.5" class="lc-dot"/>'; });
    if (n) s += '<text x="' + x(n - 1) + '" y="' + (y(pts[n - 1].v) - 10) + '" class="lbl" text-anchor="middle">' + pts[n - 1].v.toFixed(max > 10 ? 0 : 1) + '</text>';
    return s + '</svg></div>';
  }
  function bindLineChart(w) {
    var pts = JSON.parse(w.dataset.pts), n = pts.length;
    var mx = +w.dataset.max;
    w.onmousemove = function (e) { var r = w.getBoundingClientRect(); var fx = (e.clientX - r.left) / r.width * 600; var i = n <= 1 ? 0 : Math.round((fx - 24) / (552) * (n - 1)); i = Math.max(0, Math.min(n - 1, i)); showTip(e, 'Partida ' + (i + 1) + ' · ' + esc(pts[i].l) + '<br><b>' + pts[i].v.toFixed(mx > 10 ? 0 : 1) + (mx > 10 ? '%' : '') + '</b>'); };
    w.onmouseleave = hideTip;
  }
  function sparkline(pts) {
    var W = 140, H = 40, v = pts.filter(function (p) { return p.v !== null && p.v !== undefined; });
    if (!v.length) return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="spark"><text x="4" y="24" class="ax">sem dados</text></svg>';
    var n = pts.length, x = function (i) { return n <= 1 ? W / 2 : 4 + i / (n - 1) * (W - 8); }, y = function (val) { return H - 4 - val / 10 * (H - 8); };
    var segs = [], cur = [];
    pts.forEach(function (p, i) { if (p.v === null || p.v === undefined) { if (cur.length) segs.push(cur); cur = []; } else cur.push(x(i) + ',' + y(p.v)); });
    if (cur.length) segs.push(cur);
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="spark" aria-hidden="true"><line x1="0" x2="' + W + '" y1="' + y(5) + '" y2="' + y(5) + '" class="grid"/>';
    segs.forEach(function (sg) { s += '<polyline points="' + sg.join(' ') + '" class="lc-line"/>'; });
    var li = -1; pts.forEach(function (p, i) { if (p.v !== null && p.v !== undefined) li = i; });
    if (li >= 0) s += '<circle cx="' + x(li) + '" cy="' + y(pts[li].v) + '" r="3" class="lc-dot"/>';
    return s + '</svg>';
  }

  // ---------- importação de PGN ----------
  function importHtml() {
    return '<h3>Importar partida em PGN</h3><p class="muted sm">Cole o PGN ou escolha um arquivo. A partida será analisada com o motor disponível e entrará no seu histórico.</p>' +
      '<textarea id="imp-text" class="pgn" placeholder="[Event &quot;...&quot;]&#10;1. e4 e5 2. Nf3 ..."></textarea>' +
      '<div class="row"><input type="file" id="imp-file" accept=".pgn,.txt" aria-label="Arquivo PGN"><label class="inl">Eu joguei de <select id="imp-color"><option value="w">brancas</option><option value="b">pretas</option></select></label><button class="btn primary" id="imp-go">Analisar partida importada</button></div>';
  }
  function bindImport() {
    var f = $('#imp-file'); if (!f) return;
    f.onchange = function () { var file = f.files[0]; if (!file) return; var r = new FileReader(); r.onload = function () { $('#imp-text').value = String(r.result); }; r.readAsText(file); };
    $('#imp-go').onclick = function () {
      var txt = $('#imp-text').value.trim(); if (!txt) { toast('Cole um PGN primeiro.'); return; }
      var p;
      try { p = C.parsePgn(txt.split(/\n\s*\n(?=\[)/)[0]); } catch (e) { toast(e.message, 5000); return; }
      if (!p.moves.length) { toast('Nenhum lance encontrado no PGN.'); return; }
      var rec = { kind: 'game', id: uid(), date: Date.now(), startFen: p.startFen, moves: p.moves.map(function (m) { return { uci: m.uci, san: m.san }; }), userColor: $('#imp-color').value, level: 'importada', levelLabel: 'Importada', result: /^(1-0|0-1|1\/2-1\/2)$/.test(p.result) ? p.result : '*', reason: 'imported', clock: { enabled: false }, hints: 0, takebacks: 0 };
      runAnalysis(rec, true);
    };
  }

  // =====================================================================
  // TREINO: "Treinar meus erros" (posições reais das suas partidas)
  // =====================================================================
  var repCache = {};
  function repOf(g) {
    if (!g.evals) return null;
    var key = g.id + ':' + (g.evals.length) + ':' + (g.analysisQuality || '');
    if (repCache[g.id] && repCache[g.id].key === key) return repCache[g.id].rep;
    var r = null; try { r = Coach.analyze(g); } catch (e) { r = null; }
    repCache[g.id] = { key: key, rep: r };
    return r;
  }
  var Training = {
    data: function () { return Store.meta.training || (Store.meta.training = {}); },
    record: function (key, ok, tries) {
      var d = this.data(), e = d[key] || { attempts: 0, solved: 0, firstTry: 0 };
      e.attempts++; if (ok) e.solved++; if (ok && tries === 1) e.firstTry++;
      e.ok = !!ok; e.last = Date.now(); d[key] = e;
      Store.saveMeta();
    },
    puzzles: function () {
      var out = [];
      Store.games.forEach(function (g) {
        var rep = repOf(g); if (!rep) return;
        rep.items.forEach(function (it) {
          if (it.drop < 15 || !it.best || it.isBest) return;
          out.push({ key: g.id + ':' + it.ply, rec: g, rep: rep, item: it, theme: it.conceptT, date: g.date });
        });
      });
      var d = this.data();
      out.forEach(function (p) { p.state = d[p.key] || null; });
      return out;
    },
    stats: function () {
      var d = this.data(), keys = Object.keys(d), att = 0, sol = 0, first = 0, ok = 0;
      keys.forEach(function (k) { att += d[k].attempts; sol += d[k].solved; first += d[k].firstTry || 0; if (d[k].ok) ok++; });
      return { tried: keys.length, attempts: att, solved: sol, first: first, okNow: ok };
    }
  };
  var TR = { list: [], idx: 0, cur: null, filter: 'pendentes' };
  var tboard;
  function renderTraining() {
    var all = Training.puzzles();
    var list = all.filter(function (p) {
      if (TR.filter === 'pendentes') return !p.state || !p.state.ok;
      if (TR.filter === 'todos') return true;
      return p.theme === TR.filter;
    });
    list.sort(function (a, b) { return (a.state ? 1 : 0) - (b.state ? 1 : 0) || b.date - a.date; });
    TR.list = list;
    var themes = {}; all.forEach(function (p) { themes[p.theme] = (themes[p.theme] || 0) + 1; });
    $('#t-filter').innerHTML = '<option value="pendentes">Pendentes</option><option value="todos">Todos</option>' + Object.keys(themes).map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + ' (' + themes[t] + ')</option>'; }).join('');
    $('#t-filter').value = TR.filter;
    var st = Training.stats();
    $('#t-stats').innerHTML = '<div class="kpis k3"><div class="kpi"><span class="kl">Posições</span><span class="kv md">' + all.length + '</span><span class="ks">' + list.length + ' no filtro</span></div><div class="kpi"><span class="kl">Resolvidas</span><span class="kv md">' + st.okNow + '</span><span class="ks">' + st.attempts + ' tentativa(s)</span></div><div class="kpi"><span class="kl">De primeira</span><span class="kv md">' + (st.attempts ? Math.round(st.first / st.attempts * 100) : 0) + '%</span><span class="ks">sem dica</span></div></div>';
    if (!all.length) {
      TR.cur = null;
      tboard.interactive = false; tboard.set(new C.Game().b, {}, []);
      $('#t-body').innerHTML = '<p>Ainda não há posições para treinar. Elas são criadas automaticamente a partir dos seus erros (perda de 15 pontos ou mais de probabilidade de vitória) em partidas analisadas.</p>';
      return;
    }
    if (!list.length) { TR.cur = null; tboard.interactive = false; tboard.set(new C.Game().b, {}, []); $('#t-body').innerHTML = '<p>Nenhuma posição pendente neste filtro. 🎉</p><button class="btn" id="t-all">Revisar as já resolvidas</button>'; $('#t-all').onclick = function () { TR.filter = 'todos'; renderTraining(); }; return; }
    if (!TR.cur || list.map(function (p) { return p.key; }).indexOf(TR.cur.p.key) < 0) loadPuzzle(0);
    else drawPuzzle();
  }
  function loadPuzzle(i) {
    TR.idx = (i + TR.list.length) % TR.list.length;
    var p = TR.list[TR.idx];
    TR.cur = { p: p, tries: 0, done: false, msg: '', kind: 'info', showHint: false, showSol: false };
    var g = new C.Game(p.rep.fens[p.item.ply]);
    tboard.setOrientation(g.turn);
    drawPuzzle();
  }
  function drawPuzzle() {
    var c = TR.cur, p = c.p, it = p.item, g = new C.Game(p.rep.fens[it.ply]);
    var arrows = [], rings = [];
    if (it.ply > 0) { var lu = p.rec.moves[it.ply - 1].uci; }
    if (c.showHint) rings.push(C.sqIndex(it.best.slice(0, 2)));
    if (c.showSol) { var bm = g.moveFromUci(it.best); if (bm) arrows.push({ from: bm.from, to: bm.to, color: 'best' }); }
    if (c.lastWrong) { arrows.push({ from: c.lastWrong.from, to: c.lastWrong.to, color: 'bad', faint: true }); if (c.reply) arrows.push({ from: c.reply.from, to: c.reply.to, color: 'refut' }); }
    tboard.interactive = !c.done; tboard.el.classList.toggle('live', !c.done);
    tboard.sel = null; tboard.targets = [];
    tboard.set(g.b, lu ? { last: [C.sqIndex(lu.slice(0, 2)), C.sqIndex(lu.slice(2, 4))], check: g.inCheck() ? g.kings[g.turn] : undefined } : {}, arrows, { rings: rings });
    var side = g.turn === 'w' ? 'brancas' : 'pretas';
    $('#t-head').innerHTML = '<div class="pname"><span class="pcol ' + g.turn + '"></span>' + (side === 'brancas' ? 'Brancas' : 'Pretas') + ' jogam</div><span class="muted sm">posição ' + (TR.idx + 1) + ' de ' + TR.list.length + '</span>';
    $('#t-body').innerHTML =
      '<p class="sm muted">Da sua partida de ' + fmtDate(p.date) + ', lance ' + it.moveNo + '. Na partida você jogou <b>' + esc(it.sanPT) + '</b> (' + esc(it.cls) + ').</p>' +
      '<p class="tprompt">Encontre o melhor lance para as ' + side + '.</p>' +
      (c.showHint || c.done ? '<p class="sm"><b>Tema:</b> ' + esc(it.conceptT) + '</p>' : '') +
      (c.msg ? '<div class="varbar retry ' + c.kind + '"><div class="vb-c">' + esc(c.msg) + '</div></div>' : '') +
      '<div class="row">' + (!c.done ? '<button class="btn" id="t-hint">💡 Dica</button><button class="btn" id="t-sol">Mostrar solução</button>' : '<button class="btn" id="t-line">▶ Ver a linha</button>') + '<button class="btn primary" id="t-next">Próxima →</button></div>' +
      '<p class="sm"><button class="lnk" id="t-open">Abrir esta posição na análise da partida</button></p>';
    $('#t-hint') && ($('#t-hint').onclick = function () { c.showHint = true; c.msg = 'Dica: a peça destacada é a que deve se mover. Tema: ' + it.conceptT + '.'; drawPuzzle(); });
    $('#t-sol') && ($('#t-sol').onclick = function () { c.showSol = true; c.done = true; c.kind = 'info'; c.msg = 'Solução: ' + it.bestSan + '. ' + (it.why.join(' ') || it.melhor); Training.record(p.key, false, c.tries + 1); drawPuzzle(); renderTrainStatsOnly(); });
    $('#t-next').onclick = function () { loadPuzzle(TR.idx + 1); };
    $('#t-line') && ($('#t-line').onclick = function () { playTrainLine(); });
    $('#t-open').onclick = function () { openReview(p.rec.id); setTimeout(function () { if (AN && AN.rep) selectItem(it.ply); }, 50); };
  }
  function renderTrainStatsOnly() { var keep = TR.cur; renderTraining(); if (keep && TR.list.some(function (x) { return x.key === keep.p.key; })) { TR.cur = keep; drawPuzzle(); } }
  function playTrainLine() {
    var p = TR.cur.p, g = new C.Game(p.rep.fens[p.item.ply]), k = 0, pv = p.item.pv;
    clearInterval(TR.timer);
    TR.timer = setInterval(function () {
      if (App.view !== 'train' || k >= pv.length) { clearInterval(TR.timer); return; }
      var m = g.moveFromUci(pv[k++]); if (!m) { clearInterval(TR.timer); return; }
      g.make(m); tboard.interactive = false; tboard.set(g.b, { last: [m.from, m.to] }, []); tboard.animate([{ from: m.from, to: m.to }]); Sound.play(m.captured ? 'capture' : 'move');
    }, 1100);
  }
  async function trainMove(from, to) {
    var c = TR.cur; if (!c || c.done) return;
    var p = c.p, it = p.item, g = new C.Game(p.rep.fens[it.ply]);
    var cands = g.moves().filter(function (m) { return m.from === from && m.to === to; });
    if (!cands.length) return;
    var m = cands[0];
    if (cands.length > 1) { var pr = await choosePromotion(g.turn, '#tpromo'); if (!pr) return; m = cands.filter(function (x) { return x.promotion === pr; })[0]; }
    c.tries++; c.msg = 'Avaliando ' + sanPT(g.san(m)) + '…'; c.kind = 'info'; c.lastWrong = null; c.reply = null; drawPuzzle();
    var prefix = p.rec.moves.slice(0, it.ply).map(function (x) { return x.uci; });
    var res = await judgeAttempt(p.rep.fens[it.ply], p.rec.startFen, prefix, C.uci(m), it);
    if (!TR.cur || TR.cur !== c) return;
    if (res.ok) { c.done = true; c.kind = 'ok'; c.msg = res.msg; c.showSol = true; Sound.play('ok'); Training.record(p.key, true, c.tries); renderTrainStatsOnly(); return; }
    c.kind = 'bad'; c.msg = res.msg; c.lastWrong = m; c.reply = res.reply; Sound.play('bad');
    if (c.tries >= 2) c.showHint = true;
    if (c.tries >= 4) { c.done = true; c.showSol = true; c.msg = 'Solução: ' + it.bestSan + '. ' + (it.why.join(' ') || it.melhor); Training.record(p.key, false, c.tries); renderTrainStatsOnly(); return; }
    drawPuzzle();
  }

  // =====================================================================
  // CONFIGURAÇÕES, STOCKFISH LOCAL E USO OFFLINE
  // =====================================================================
  var APP_HTML = null;
  try { APP_HTML = '<!DOCTYPE html>\n' + document.documentElement.outerHTML; } catch (e) { }
  async function offlineHtml() {
    if (!APP_HTML) return null;
    try {
      var d = new DOMParser().parseFromString(APP_HTML, 'text/html');
      $$('script:not([data-app])', d).forEach(function (s) { s.remove(); });
      $$('iframe', d).forEach(function (s) { s.remove(); });
      var j18 = $('#sf18-js', d), w18 = $('#sf18-wasm', d);
      if ((!j18 || !w18) && location.protocol !== 'file:') { // embute o Stockfish 18 (WebAssembly) no arquivo baixado
        try {
          var rj = await fetch('engine/stockfish-18-lite-single.js'), rw = await fetch('engine/stockfish-18-lite-single.wasm');
          if (rj.ok && rw.ok) {
            var jt = await rj.text(), wb = new Uint8Array(await rw.arrayBuffer()), s64 = '', CH = 0x8000;
            for (var i = 0; i < wb.length; i += CH) s64 += String.fromCharCode.apply(null, wb.subarray(i, i + CH));
            if (jt.toLowerCase().indexOf('<' + '/script') < 0) {
              j18 = d.createElement('script'); j18.id = 'sf18-js'; j18.type = 'text/plain'; j18.setAttribute('data-app', ''); j18.textContent = jt; d.body.appendChild(j18);
              w18 = d.createElement('script'); w18.id = 'sf18-wasm'; w18.type = 'text/plain'; w18.setAttribute('data-app', ''); w18.textContent = btoa(s64); d.body.appendChild(w18);
              var old = $('#sf-embedded', d); if (old) old.remove();
              return '<!DOCTYPE html>\n' + d.documentElement.outerHTML;
            }
          }
        } catch (e) { }
      }
      if (j18 && w18) return '<!DOCTYPE html>\n' + d.documentElement.outerHTML;
      var emb = $('#sf-embedded', d);
      if (!emb || emb.textContent.length < 100000) { // embute o Stockfish no arquivo baixado
        var src = null;
        if (location.protocol !== 'file:') try { var r = await fetch('engine/stockfish.asm.js'); if (r.ok) src = await r.text(); } catch (e) { }
        if (src && src.toLowerCase().indexOf('<' + '/script') < 0) { if (!emb) { emb = d.createElement('script'); emb.id = 'sf-embedded'; emb.type = 'text/plain'; emb.setAttribute('data-app', ''); d.body.appendChild(emb); } emb.textContent = src; }
        else toast('O Stockfish não pôde ser embutido; o arquivo usará o motor interno (ou o Stockfish carregado manualmente).', 7000);
      }
      return '<!DOCTYPE html>\n' + d.documentElement.outerHTML;
    } catch (e) { return APP_HTML; }
  }
  async function saveFile(name, text, mime) {
    try {
      var dl = window.claude && window.claude.use ? await withTimeout(window.claude.use('downloads'), 8000) : null;
      if (dl) { await dl.save({ filename: name, data: text }); return true; }
    } catch (e) { }
    try { // fora do claude.ai (arquivo aberto localmente)
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      return true;
    } catch (e) { return false; }
  }
/*TUTOR_UI*/
  function openSettings() {
    var s = App.settings, k = Engine.kind;
    var engineState = Engine.isSF() ? '<span class="dot ok"></span> <b>' + esc(Engine.label()) + '</b> ativo' : '<span class="dot warn"></span> <b>Motor interno</b> ativo' + (Engine.sfError ? ' <small class="muted">(último erro: ' + esc(Engine.sfError) + ')</small>' : '');
    var html =
      '<div class="set"><h4>Motor de xadrez</h4><p class="sm">' + engineState + '</p>' +
      '<p class="sm">O aplicativo traz o <b>Stockfish 18</b> embutido (versão oficial do projeto Stockfish.js em WebAssembly, "lite" de uma linha de execução, a recomendada para celulares) e o <b>Stockfish 11</b> como reserva para aparelhos que não rodam WebAssembly. Tudo roda no seu navegador, sem internet e sem tokens. Em uso agora: <b>' + esc(Engine.label()) + '</b>. Licença GPL v3; código-fonte: github.com/nmrugg/stockfish.js (versão 18.0.0 e ramo Stockfish11) e stockfishchess.org.</p>' +
      '<p class="sm muted">Opcional: carregue outro arquivo do motor do motor no formato JavaScript (por exemplo, a versão ASM-JS de arquivo único do projeto Stockfish.js, <i>stockfish-…-asm.js</i>, ou o par <i>…-lite-single.js</i> + <i>.wasm</i>). Ele fica guardado no seu navegador.</p>' +
      '<div class="row"><label class="btn sm">Carregar arquivo do Stockfish<input type="file" id="sf-file" accept=".js,.wasm" multiple hidden></label>' + (k === 'stockfish' ? '<button class="btn ghost sm" id="sf-del">Remover Stockfish local</button>' : '') + '</div>' +
      '<label class="chk"><input type="checkbox" id="set-cdn"' + (s.allowCdn ? ' checked' : '') + '> Permitir baixar o Stockfish 10 do cdnjs quando não houver arquivo local (usa a internet, não usa tokens)</label></div>' +
      '<div class="set"><h4>Análise</h4><label class="inl">Qualidade <select id="set-q">' + Object.keys(QUALITY).map(function (q) { return '<option value="' + q + '"' + (s.quality === q ? ' selected' : '') + '>' + QUALITY[q].label + ' (' + (QUALITY[q].ms / 1000) + ' s, profundidade até ' + (QUALITY[q].depth + (Engine.isModern() ? 8 : 0)) + ')</option>'; }).join('') + '<option value="custom"' + (s.quality === 'custom' ? ' selected' : '') + '>Personalizada</option></select></label>' +
      '<div class="row" id="set-custom"' + (s.quality === 'custom' ? '' : ' hidden') + '><label class="inl">Profundidade <input type="number" id="set-depth" min="8" max="24" value="' + (s.depth || 14) + '" style="width:64px"></label><label class="inl">Tempo máximo (s) <input type="number" id="set-ms" min="0.5" max="30" step="0.5" value="' + ((s.maxMs || 2000) / 1000) + '" style="width:64px"></label></div>' +
      '<p class="sm muted">Recomendações só são chamadas de "melhor jogada" quando o Stockfish atinge pelo menos a profundidade ' + RELIABLE_DEPTH + '; abaixo disso aparecem como provisórias. O Professor usa o dobro do tempo para comparar 5 lances candidatos.</p>' +
      '<label class="inl">Nível das explicações <select id="set-xl"><option value="auto"' + ((s.explainLevel || 'auto') === 'auto' ? ' selected' : '') + '>Automático (pelo seu nível na Academia)</option><option value="iniciante"' + (s.explainLevel === 'iniciante' ? ' selected' : '') + '>Iniciante (linguagem simples)</option><option value="intermediario"' + (s.explainLevel === 'intermediario' ? ' selected' : '') + '>Intermediário (estrutura, espaço, tempos, casas fracas, iniciativa)</option></select></label></div>' +
      '<div class="set"><h4>Aparência</h4><label class="inl">Tema <select id="set-theme"><option value="azul"' + ((s.theme || 'azul') === 'azul' ? ' selected' : '') + '>Azul-noite (padrão)</option><option value="claro"' + (s.theme === 'claro' ? ' selected' : '') + '>Claro</option><option value="auto"' + (s.theme === 'auto' ? ' selected' : '') + '>Automático (segue o sistema)</option></select></label></div>' +
      '<div class="set"><h4>Relatos de erro</h4><p class="sm">Problemas que você registrou com o botão <b>⚑ Informar erro</b> (salvos só neste navegador). Daqui você pode consultar, copiar e exportar.</p><button class="btn sm" data-reports>⚑ Ver relatos de erro<span data-repcount></span></button></div>' +
      '<div class="set"><h4>Atualizações</h4><p class="sm">Versão instalada: <b>' + APP_VERSION + '</b>. O aplicativo <b>não procura nem baixa atualizações sozinho</b> e não consulta servidores externos. Aulas, aberturas, exercícios e o Stockfish ficam dentro do próprio aplicativo, e o seu progresso fica salvo neste dispositivo (e na sua conta, quando disponível).</p><p class="sm muted">Quando houver uma atualização relevante, ela será proposta na conversa com o Claude, informando o que muda, por que é necessária e quais melhorias traz — e só será aplicada com a sua aprovação.</p><details><summary class="sm">O que mudou na versão ' + APP_VERSION + '</summary><ul class="sm">' + CHANGELOG[APP_VERSION].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details></div>' +
      tutorSettingsHtml(s) +
      '<div class="set"><h4>Interface</h4><label class="chk"><input type="checkbox" id="set-sound"' + (s.sound ? ' checked' : '') + '> Sons dos lances</label><label class="chk"><input type="checkbox" id="set-coords"' + (s.coords !== false ? ' checked' : '') + '> Mostrar coordenadas no tabuleiro</label></div>' +
      '<div class="set"><h4>Uso offline</h4><p class="sm muted">O aplicativo não usa tokens nem serviços externos: regras, motor interno, análise e explicações rodam no seu navegador. Para jogar sem internet, baixe o app como arquivo HTML e abra-o no navegador; com o Stockfish carregado no arquivo baixado, a análise também é local.</p><div class="row"><button class="btn sm" id="set-offline">Baixar o app (.html)</button><button class="btn ghost sm" id="set-backup">Fazer backup (partidas e progresso, .json)</button><label class="btn ghost sm">Restaurar backup<input type="file" id="set-restore" accept=".json" hidden></label></div></div>';
    dialog('Configurações', html, [{ label: 'Fechar', primary: true, value: true }]);
    updateReportBadges();
    $('#sf-file').onchange = async function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      var js = files.filter(function (f) { return /\.js$/i.test(f.name); })[0], wasm = files.filter(function (f) { return /\.wasm$/i.test(f.name); })[0];
      if (!js) { toast('Selecione o arquivo .js do Stockfish (e o .wasm, se a versão tiver um).', 5000); return; }
      closeModal(); toast('Carregando ' + js.name + '…', 8000);
      var rec = { name: js.name, js: new Blob([await js.arrayBuffer()], { type: 'text/javascript' }), wasm: wasm ? new Blob([await wasm.arrayBuffer()], { type: 'application/wasm' }) : null, date: Date.now() };
      if (wasm) { rec.jsText = await js.text(); var wb = new Uint8Array(await wasm.arrayBuffer()), s64 = ''; for (var bi = 0; bi < wb.length; bi += 0x8000) s64 += String.fromCharCode.apply(null, wb.subarray(bi, bi + 0x8000)); rec.wasmB64 = btoa(s64); }
      Engine.stopSF();
      var ok = await Engine.startFromFile(rec);
      if (ok) { try { await IDB.put('stockfish', rec); toast('Stockfish local ativo: ' + Engine.label() + '. Ele fica salvo neste navegador.', 6000); } catch (er) { toast('Stockfish ativo nesta sessão, mas o navegador não permitiu guardá-lo; será preciso carregar de novo da próxima vez.', 7000); } }
      else { toast('Não foi possível iniciar esse arquivo como motor UCI (' + (Engine.sfError || 'erro') + '). Use a versão ASM-JS de arquivo único.', 8000); Engine.startBest(); }
    };
    var del = $('#sf-del'); if (del) del.onclick = async function () { await IDB.del('stockfish'); closeModal(); toast('Stockfish local removido.'); Engine.startBest(); };
    $('#set-cdn').onchange = function (e) { s.allowCdn = e.target.checked; saveCfg(); if (s.allowCdn && !Engine.isSF()) Engine.startBest(); };
    $('#set-q').onchange = function (e) { s.quality = e.target.value; saveCfg(); $('#set-custom').hidden = s.quality !== 'custom'; };
    $('#set-depth').onchange = function (e) { s.depth = Math.max(8, Math.min(24, +e.target.value || 14)); saveCfg(); };
    $('#set-ms').onchange = function (e) { s.maxMs = Math.round(Math.max(0.5, Math.min(30, +e.target.value || 2)) * 1000); saveCfg(); };
    $('#set-xl').onchange = function (e) { s.explainLevel = e.target.value; saveCfg(); };
    $('#set-theme').onchange = function (e) { s.theme = e.target.value; saveCfg(); applyTheme(); };
    tutorSettingsBind(s);
    $('#set-sound').onchange = function (e) { s.sound = e.target.checked; saveCfg(); if (s.sound) Sound.play('move'); };
    $('#set-coords').onchange = function (e) { s.coords = e.target.checked; saveCfg(); board.render(); aboard.render(); tboard.render(); };
    $('#set-offline').onclick = async function () { toast('Preparando o arquivo com o Stockfish embutido…', 4000); var h = await offlineHtml(); if (!h) { toast('Não foi possível gerar o arquivo.'); return; } var ok = await saveFile('xadrez-com-treinador.html', h, 'text/html'); if (!ok) toast('O download não foi permitido nesta visualização.'); };
    $('#set-backup').onclick = async function () { var data = JSON.stringify({ app: 'xadrez-com-treinador', version: 2, date: Date.now(), games: Store.games, meta: Store.meta }); var ok = await saveFile('backup-xadrez-' + new Date().toISOString().slice(0, 10) + '.json', data, 'application/json'); if (!ok) toast('O download não foi permitido nesta visualização.'); };
    $('#set-restore').onchange = function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = async function () {
        try {
          var d = JSON.parse(String(r.result)); if (!d || !Array.isArray(d.games)) throw new Error('arquivo inválido');
          var n = 0;
          for (var i = 0; i < d.games.length; i++) { var g = d.games[i]; if (g && g.kind === 'game' && g.id && Array.isArray(g.moves)) { if (!Store.games.some(function (x) { return x.id === g.id; })) { await Store.save(g); n++; } } }
          if (d.meta) { Store.meta = Store.mergeMeta(Store.meta, d.meta); Store.saveMeta(); }
          var na = d.meta && d.meta.academy && d.meta.academy.prog ? Object.keys(d.meta.academy.prog).length : 0;
          closeModal(); toast(n + ' partida(s) restaurada(s)' + (na ? ' e progresso de ' + na + ' aula(s) juntado ao atual' : '') + '.', 5000); if (App.view === 'academy') renderAcademy(); if (App.view === 'history') renderHistory();
        } catch (er) { toast('Backup inválido: ' + er.message, 5000); }
      };
      r.readAsText(f);
    };
  }

/*ACADEMY_UI*/
/*LIBRARY_UI*/
/*REPORT_UI*/
  // =====================================================================
  // INICIALIZAÇÃO
  // =====================================================================
  function applyTheme() { document.documentElement.setAttribute('data-theme', App.settings.theme || 'azul'); }
  function init() {
    applyTheme();
    $('#view-game .side').insertAdjacentHTML('afterbegin', tutorDock('tutor-game'));
    $('#view-analysis .an-nav').insertAdjacentHTML('afterend', tutorDock('tutor-an'));
    $('#tutor-game').hidden = !tutorOn(); $('#tutor-an').hidden = true;
    $$('[data-piece]').forEach(function (el) { el.innerHTML = Pieces.svg(el.dataset.piece); });
    board = new Board($('#board'), {
      canSelect: canSelect, targetsFor: legalTargets,
      onMove: function (f, t, anim) { userMove(f, t, anim); }
    });
    aboard = new Board($('#aboard'), {
      canSelect: function (sq) { if (!AN || !AN.retry || AN.retry.done) return false; var g = new C.Game(AN.rep.fens[AN.retry.item.ply]); var p = g.b[sq]; return !!p && C.isWhite(p) === (g.turn === 'w'); },
      targetsFor: function (sq) { if (!AN || !AN.retry) return []; var g = new C.Game(AN.rep.fens[AN.retry.item.ply]), out = {}; g.moves().forEach(function (m) { if (m.from === sq) out[m.to] = { to: m.to, capture: !!m.captured }; }); return Object.keys(out).map(function (k) { return out[k]; }); },
      onMove: function (f, t) { retryMove(f, t); }
    });
    initAcademy();
    tboard = new Board($('#tboard'), {
      canSelect: function (sq) { if (!TR.cur || TR.cur.done) return false; var g = new C.Game(TR.cur.p.rep.fens[TR.cur.p.item.ply]); var p = g.b[sq]; return !!p && C.isWhite(p) === (g.turn === 'w'); },
      targetsFor: function (sq) { if (!TR.cur) return []; var g = new C.Game(TR.cur.p.rep.fens[TR.cur.p.item.ply]), out = {}; g.moves().forEach(function (m) { if (m.from === sq) out[m.to] = { to: m.to, capture: !!m.captured }; }); return Object.keys(out).map(function (k) { return out[k]; }); },
      onMove: function (f, t) { trainMove(f, t); }
    });
    $('#t-filter').onchange = function (e) { TR.filter = e.target.value; TR.cur = null; renderTraining(); };
    $('#btn-settings').onclick = openSettings;
    $('#mv-form').onsubmit = function (e) { e.preventDefault(); var i = $('#mv-input'); if (textMove(i.value)) i.value = ''; };
    $('#view-back').onclick = function () { if (G) { G.view = null; renderGame(); } };
    $('#an-threats').onchange = function (e) { if (AN) { AN.showThreats = e.target.checked; renderAnalysisBoard(); } };
    $$('.nav button').forEach(function (b) { b.onclick = function () { if (b.dataset.view === 'academy') { LP = null; TP = null; stopLessonTimers(); show('academy'); renderAcademy(); return; } if (b.dataset.view === 'game' && !G) { show('home'); return; }  show(b.dataset.view); }; });
    $$('#home-color button').forEach(function (b) { b.onclick = function () { App.settings.color = b.dataset.v; saveCfg(); renderHome(); }; });
    $('#btn-start').onclick = startGame;
    $('#btn-undo').onclick = undo;
    $('#btn-hint').onclick = hint;
    $('#btn-flip').onclick = function () { board.setOrientation(board.orient === 'w' ? 'b' : 'w'); renderGame(); };
    $('#btn-draw').onclick = offerDraw;
    $('#btn-resign').onclick = async function () {
      if (!G || G.over) return;
      var ok = await dialog('Abandonar a partida?', '<p>A partida será registrada como derrota e analisada em seguida.</p>', [{ label: 'Continuar jogando', value: false }, { label: 'Abandonar', danger: true, value: true }]);
      if (ok) endGame(G.userColor === 'w' ? '0-1' : '1-0', 'resign');
    };
    $('#btn-restart').onclick = async function () {
      if (G && !G.over && G.moves.length) {
        var ok = await dialog('Reiniciar a partida?', '<p>A partida atual será descartada (não entra no histórico).</p>', [{ label: 'Cancelar', value: false }, { label: 'Reiniciar', primary: true, value: true }]);
        if (!ok) return;
      }
      if (G) { G.token++; G.over = true; }
      startGame();
    };
    $('#btn-new').onclick = function () { if (G && !G.over && G.moves.length) { dialog('Sair da partida?', '<p>A partida em andamento será descartada.</p>', [{ label: 'Voltar à partida', value: false }, { label: 'Sair', danger: true, value: true }]).then(function (ok) { if (ok) { G.token++; G.over = true; clearInterval(clockTimer); show('home'); } }); } else show('home'); };
    $('#btn-analyze-now').onclick = function () { if (AN) show('analysis'); };
    $('#an-first').onclick = function () { navTo('first'); };
    $('#an-prev').onclick = function () { navTo('prev'); };
    $('#an-next').onclick = function () { navTo('next'); };
    $('#an-last').onclick = function () { navTo('last'); };
    $('#an-flip').onclick = function () { aboard.setOrientation(aboard.orient === 'w' ? 'b' : 'w'); renderAnalysisBoard(); };
    document.addEventListener('keydown', function (e) {
      if (/input|textarea|select/i.test((e.target.tagName || ''))) return;
      if (App.view === 'game' && G && G.moves.length) {
        var cur = G.view === null || G.view === undefined ? G.moves.length : G.view, nx = cur;
        if (e.key === 'ArrowLeft') nx = Math.max(0, cur - 1); else if (e.key === 'ArrowRight') nx = Math.min(G.moves.length, cur + 1); else if (e.key === 'Home') nx = 0; else if (e.key === 'End') nx = G.moves.length; else return;
        e.preventDefault(); G.view = nx >= G.moves.length ? null : nx; renderGame(); return;
      }
      if (App.view !== 'analysis' || !AN || !AN.rep) return;
      if (e.key === 'ArrowRight') { navTo('next'); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { navTo('prev'); e.preventDefault(); }
      if (e.key === 'Home') { navTo('first'); e.preventDefault(); }
      if (e.key === 'End') { navTo('last'); e.preventDefault(); }
    });
    Engine.onChange(function () { renderStatus(); if (G) renderGame(); });
    if (location.protocol === 'file:') document.body.classList.add('offline-file');
    Store.onChange(function () {
      renderStatus(); if (App.view === 'home') renderHome();
      if (App.view === 'academy' && !$('#ac-home').hidden) renderAcademy();
      if (App.view === 'analysis' && !AN) renderAnalysisHome();
    });
    Engine.init();
    Store.init();
    show('home');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.__app = { Engine: Engine, Store: Store, get G() { return G; }, get AN() { return AN; } };
})();
