  // =====================================================================
  // PROFESSOR VIRTUAL — avatar, balão e voz ligados aos eventos reais da partida e da análise.
  // Toda frase vem do módulo Tutor, que só comenta o que o Stockfish e o tabuleiro confirmam.
  // =====================================================================
  var TUT = { tok: 0, watch: null, watchFor: null, marks: [], marksFen: null, shownAt: 0, cur: null, timer: null, anKey: null, anTimer: null };
  var TV = Tutor.Voice;
  function tutorOn() { return App.settings.tutor !== false; }
  function tutorHints() { return App.settings.tutorHints !== false; }
  function tutorLight() { return window.innerWidth < 860 || (navigator.hardwareConcurrency || 4) <= 4; }
  function tutorSync() { TV.on = !!App.settings.tutorVoice; TV.rate = App.settings.tutorRate || 1; TV.uri = App.settings.tutorVoiceURI || ''; }
  function tutorDock(id) {
    return '<div class="tutor" id="' + id + '" aria-live="polite">' +
      '<div class="tav expr-neutral" title="Professor">' + Tutor.avatarSVG() + '</div>' +
      '<div class="tbub"><div class="tb-h"><b class="tb-t">Professor</b><span class="tb-a">' +
      '<button class="tb-btn" data-tvoice title="Ativar ou desativar a voz do professor" aria-label="Voz do professor"></button>' +
      '<button class="tb-btn" data-trep title="Ouvir de novo" aria-label="Ouvir de novo">↺</button></span></div>' +
      '<div class="tb-x"></div><div class="tb-acts"></div></div></div>';
  }
  function tutorEls(id) { var el = document.getElementById(id); return el ? { el: el, av: $('.tav', el), t: $('.tb-t', el), x: $('.tb-x', el), acts: $('.tb-acts', el) } : null; }
  function tutorVoiceBtns() {
    $$('[data-tvoice]').forEach(function (b) { b.textContent = TV.on ? '🔊' : '🔇'; b.classList.toggle('on', TV.on); b.title = TV.supported ? (TV.on ? 'Voz ligada (toque para desligar)' : 'Voz desligada (toque para ligar)') : 'Este navegador não oferece voz'; });
  }
  function tutorExpr(E, expr, talk) {
    if (!E) return;
    E.av.className = 'tav expr-' + (expr || 'neutral') + (talk ? ' talk' : '');
    if (expr === 'happy' || expr === 'surprise') { E.av.classList.remove('pop'); void E.av.offsetWidth; E.av.classList.add('pop'); }
  }
  // mostra uma mensagem no balão; fala se ela for importante e a voz estiver ligada
  function tutorShow(id, msg, acts) {
    var E = tutorEls(id); if (!E || !msg) return;
    E.t.textContent = msg.title || 'Professor';
    E.x.textContent = msg.text || '';
    E.el.dataset.speech = msg.text || '';
    E.el.classList.remove('idle'); E.el.classList.toggle('alert', /worry|surprise/.test(msg.expr || ''));
    E.acts.innerHTML = (acts || []).map(function (a, i) { return '<button class="btn sm' + (a.primary ? ' primary' : ' ghost') + '" data-tact="' + i + '">' + a.label + '</button>'; }).join('');
    $$('[data-tact]', E.acts).forEach(function (b) { b.onclick = function () { acts[+b.dataset.tact].fn(); }; });
    var spoke = msg.speak && TV.say(msg.text, msg.key, msg.prio || 1);
    tutorExpr(E, msg.expr, true);
    clearTimeout(E.el._talk);
    E.el._talk = setTimeout(function () { if (!TV.speaking) tutorExpr(E, msg.expr === 'surprise' ? 'worry' : msg.expr, false); }, spoke ? 1800 : Math.min(2600, 700 + (msg.text || '').length * 18));
    if (id === 'tutor-game') { TUT.cur = msg; TUT.shownAt = Date.now(); }
  }
  TV.onState = function (on) {
    ['tutor-game', 'tutor-an'].forEach(function (id) { var E = tutorEls(id); if (!E) return; E.av.classList.toggle('talk', on); });
  };
  // fila curta: um aviso novo não apaga um comentário importante antes de ele ser lido
  function tutorQueue(msg, acts) {
    var tok = TUT.tok, wait = 0;
    if (TUT.cur && TUT.cur.speak && TUT.cur.expr !== 'neutral') wait = Math.max(0, 2600 - (Date.now() - TUT.shownAt));
    clearTimeout(TUT.timer);
    TUT.timer = setTimeout(function () { if (tok === TUT.tok && G && !G.over) tutorShow('tutor-game', msg, acts); }, wait);
  }
  function posOf(fen) { return { fen: fen, startFen: G.startFen, moves: G.moves.map(function (x) { return x.uci; }) }; }
  function tutorParams() { return tutorLight() ? { ms: 350, depth: 14, vms: 300 } : { ms: 600, depth: 16, vms: 450 }; }

  // ---- eventos da partida ----
  function tutorNewGame() {
    TUT.tok++; TUT.watch = null; TUT.watchFor = null; TUT.marks = []; TV.forget(); TV.stop();
    var E = tutorEls('tutor-game'); if (!E) return;
    E.el.hidden = !tutorOn(); if (!tutorOn()) return;
    tutorVoiceBtns();
    var sfOk = Engine.isSF();
    tutorShow('tutor-game', { title: 'Boa partida!', text: sfOk ? 'Vou acompanhar a partida com o Stockfish 18: comento seus lances, aviso de ameaças e aponto oportunidades táticas. Você joga de ' + (G.userColor === 'w' ? 'brancas' : 'pretas') + '.' : 'O Stockfish ainda não carregou. Assim que ele estiver ativo, passo a comentar seus lances.', expr: 'happy', speak: true, key: 'hello' });
    if (G.game.turn === G.userColor) tutorWatch();
  }
  // análise da posição enquanto o aluno pensa (não atrasa o adversário: roda na vez do aluno)
  function tutorWatch() {
    if (!tutorOn() || !G || G.over || !Engine.isSF() || G.game.turn !== G.userColor) return;
    var fen = G.game.fen(), tok = TUT.tok, P = tutorParams();
    TUT.watchFor = fen;
    TUT.watch = Engine.watch(posOf(fen), 3, P.ms, P.depth).then(function (lines) {
      if (tok !== TUT.tok || !G || G.game.fen() !== fen) return lines;
      if (tutorHints()) {
        var hs = Tutor.watchHints({ fen: fen, lines: lines });
        var h = hs.filter(function (x) { return x.k !== 'check'; })[0];
        if (h) {
          TUT.marks = (h.marks || []).slice(); TUT.marksFen = fen; renderGame();
          var acts = [];
          if (h.hintSq !== undefined) acts.push({ label: 'Mostrar a peça', fn: function () { TUT.marks = [h.hintSq]; TUT.marksFen = fen; renderGame(); } });
          tutorQueue(h, acts);
        }
      }
      return lines;
    }).catch(function () { return null; });
  }
  // o aluno jogou `uci` a partir de `fen` (chamado ANTES de o motor começar a responder)
  function tutorUserMoved(fen, uci, prefix) {
    if (!tutorOn() || !Engine.isSF()) return;
    var tok = ++TUT.tok, P = tutorParams();
    TUT.marks = []; clearTimeout(TUT.timer);
    if (TV.speaking) TV.stop();
    var pos = { fen: fen, startFen: G.startFen, moves: prefix };
    var finish = function (best, played) {
      if (tok !== TUT.tok || !G) return;
      var r = Tutor.judgeMove({ fen: fen, uci: uci, best: best, played: played });
      if (!r) return;
      r.prio = 2;
      var acts = [];
      if (r.drop >= 10 && G && !G.over && App.settings.allowUndoTutor !== false) acts.push({ label: '↶ Voltar e tentar outro lance', fn: function () { $('#btn-undo').click(); } });
      tutorShow('tutor-game', r, acts);
      G.tutorLog = G.tutorLog || []; G.tutorLog.push({ ply: prefix.length, cls: r.cls, text: r.text });
    };
    var useLines = function (lines) {
      var played = lines && lines.filter(function (l) { return l.u === uci; })[0];
      if (lines && lines.length && played) { finish(lines[0], played); return; }
      var bestU = lines && lines.length ? lines[0].u : null;
      Engine.verify(pos, bestU ? [bestU, uci] : [uci], P.depth - 2, P.vms).then(function (v) {
        var b = bestU && v[bestU] ? { u: bestU, s: v[bestU].s, pv: v[bestU].pv } : (lines && lines[0]) || null;
        if (!v[uci] || !b) return;   // sem a referência do melhor lance, o professor não arrisca um veredito
        finish(b, { s: v[uci].s, pv: v[uci].pv });
      }).catch(function () { });
    };
    // sem a análise prévia da posição (aluno jogou muito rápido): busca as linhas principais agora
    var lp = (TUT.watch && TUT.watchFor === fen) ? TUT.watch : Engine.watch(pos, 3, P.vms, P.depth - 2).catch(function () { return null; });
    lp.then(function (lines) { if (lines && lines.length) useLines(lines); });
  }
  function tutorEngineMoved(fenBefore, uci) {
    if (!tutorOn() || !G || G.over) return;
    var n = Tutor.opponentNote(fenBefore, uci);
    if (n && tutorHints()) { TUT.marks = n.marks || []; TUT.marksFen = G.game.fen(); tutorQueue(n); }
    tutorWatch();
  }
  function tutorGameOver(result, reason) {
    if (!tutorOn()) return;
    TUT.tok++; clearTimeout(TUT.timer); TUT.marks = [];
    var uc = G.userColor, win = (result === '1-0' && uc === 'w') || (result === '0-1' && uc === 'b'), draw = result === '1/2-1/2';
    var msg = win ? { title: 'Vitória!', text: 'Parabéns pela vitória' + (reason === 'checkmate' ? ' por xeque-mate' : '') + '! Na análise, vamos ver os momentos decisivos e o que ainda pode melhorar.', expr: 'happy' }
      : draw ? { title: 'Empate', text: 'Partida empatada (' + (REASONS[reason] || reason) + '). Na análise, mostro onde havia chances de jogar pela vitória.', expr: 'neutral' }
      : { title: 'Fim de partida', text: 'Não foi desta vez, mas cada derrota ensina. Vou mostrar na análise os lances que mudaram a partida e como evitá-los.', expr: 'worry' };
    msg.speak = true; msg.key = 'end:' + result; msg.prio = 2;
    tutorShow('tutor-game', msg);
  }
  function tutorReset() { TUT.tok++; TUT.watch = null; TUT.watchFor = null; TUT.marks = []; clearTimeout(TUT.timer); if (G && G.game.turn === G.userColor && !G.over) setTimeout(tutorWatch, 50); }

  // ---- análise pós-partida ----
  function tutorAnalysis() {
    var E = tutorEls('tutor-an'); if (!E) return;
    E.el.hidden = !tutorOn() || !AN || !AN.rep; if (E.el.hidden) return;
    tutorVoiceBtns();
    var uc = AN.rec.userColor, msg, acts = [], key;
    if (AN.retry) {
      var rr = AN.retry; key = 'rt:' + rr.item.ply + ':' + rr.tries + ':' + rr.kind + ':' + rr.done;
      msg = { title: 'Tentar de novo — lance ' + rr.item.moveNo, text: rr.msg, expr: rr.kind === 'ok' ? 'happy' : rr.kind === 'bad' ? 'worry' : 'think', speak: rr.tries > 0 || rr.done, key: key };
    } else if (AN.variation) {
      var p = analysisPosition(); key = 'var:' + AN.variation.title + AN.variation.k;
      msg = { title: AN.variation.title, text: p.caption || (AN.variation.k === 0 ? 'Aperte ▶ para ver a variante lance a lance; eu explico cada passo.' : AN.variation.sans.slice(0, AN.variation.k).join(' ')), expr: 'neutral', speak: !!p.caption, key: key };
    } else {
      var it = itemAt(AN.ply - 1) || itemAt(AN.ply);
      if (!it) {
        key = 'an:none:' + AN.ply;
        var s = AN.rep.summary, worst = AN.rep.items.filter(function (x) { return x.drop >= 10; }).length;
        msg = { title: 'Análise da partida', text: 'Precisão ' + Math.round(s.acc) + '% e rating ' + (s.rating !== undefined ? s.rating : Coach.ratingOf(s)) + '/1000 nesta partida. ' + (worst ? 'Encontrei ' + worst + ' momento' + (worst > 1 ? 's' : '') + ' em que a avaliação caiu bastante: use "Próximo erro" para revê-los comigo.' : 'Nenhum erro grave: partida sólida! Veja os lances em que havia algo ainda melhor.'), expr: worst ? 'think' : 'happy', speak: false, key: key };
      } else {
        key = 'an:' + it.ply;
        var rv = Tutor.reviewOf(it, uc);
        msg = { title: rv.title, text: rv.text, expr: rv.expr, speak: it.drop >= 5 || it.cls === 'Brilhante', key: key };
        if (it.pv && it.pv.length && !it.isBest) acts.push({ label: '▶ Melhor linha', fn: function () { startVariation(it, 'best'); } });
        if (it.refut && it.drop >= 10) acts.push({ label: '▶ Resposta ao seu lance', fn: function () { startVariation(it, 'refut'); } });
        if (it.drop >= 5) acts.push({ label: '↻ Tentar de novo', primary: true, fn: function () { startRetry(it); } });
      }
      var nx = AN.rep.items.filter(function (x) { return x.drop >= 10 && x.ply > (AN.ply - 1); })[0];
      if (nx) acts.push({ label: 'Próximo erro ›', fn: function () { selectItem(nx.ply); } });
    }
    if (key === TUT.anKey) return;
    TUT.anKey = key;
    clearTimeout(TUT.anTimer);
    msg.speak = msg.speak && !!TV.on;
    tutorShow('tutor-an', Object.assign({}, msg, { speak: false }), acts);
    if (msg.speak) TUT.anTimer = setTimeout(function () { if (TUT.anKey === key) TV.say(msg.text, key, 2); }, 450);   // espera a navegação parar antes de falar
  }

  // ---- botões do balão (voz liga/desliga, repetir) ----
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tvoice],[data-trep]');
    TV.unlock();
    if (!b) return;
    if (b.hasAttribute('data-tvoice')) {
      if (!TV.supported) { toast('Este navegador não oferece síntese de voz.'); return; }
      App.settings.tutorVoice = !App.settings.tutorVoice; saveCfg(); tutorSync(); tutorVoiceBtns();
      if (TV.on) { if (!TV.voices().length) toast('Nenhuma voz em português foi encontrada neste aparelho; será usada a voz padrão.', 4500); TV.forget(); TV.say('Voz ativada.', 'voz-on', 2); } else TV.stop();
    } else {
      var host = b.closest('.tutor'); if (!host) return;
      var txt = host.dataset.speech; if (!txt) return;
      if (!TV.on) { toast('Ative a voz (🔇) para ouvir o professor.'); return; }
      TV.recent = TV.recent.filter(function (k) { return k !== 'rep:' + txt; }); TV.say(txt, 'rep:' + txt + Date.now(), 2);
    }
  });
  if (TV.supported && window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', function () { tutorVoiceBtns(); });
  tutorSync();

  function tutorSettingsHtml(s) {
    var vs = TV.voices();
    return '<div class="set"><h4>Professor virtual</h4>' +
      '<label class="chk"><input type="checkbox" id="set-tutor"' + (s.tutor !== false ? ' checked' : '') + '> Mostrar o professor durante as partidas e na análise</label>' +
      '<label class="chk"><input type="checkbox" id="set-thints"' + (s.tutorHints !== false ? ' checked' : '') + '> Avisar sobre ameaças e oportunidades táticas durante a partida</label>' +
      '<label class="chk"><input type="checkbox" id="set-tvoice"' + (s.tutorVoice ? ' checked' : '') + (TV.supported ? '' : ' disabled') + '> Voz do professor (fala só os comentários importantes, sem repetir)</label>' +
      '<label class="inl">Velocidade da fala <input type="range" id="set-trate" min="0.7" max="1.5" step="0.05" value="' + (s.tutorRate || 1) + '"> <span id="set-trate-v">' + (s.tutorRate || 1).toFixed(2) + '×</span></label>' +
      (vs.length ? '<label class="inl">Voz <select id="set-tvuri">' + vs.map(function (v) { return '<option value="' + esc(v.voiceURI) + '"' + (s.tutorVoiceURI === v.voiceURI ? ' selected' : '') + '>' + esc(v.name) + (v.localService ? ' (no aparelho, funciona offline)' : ' (on-line)') + '</option>'; }).join('') + '</select></label> <button class="btn sm ghost" id="set-ttest">Testar voz</button>' : '<p class="sm muted">' + (TV.supported ? 'Nenhuma voz em português encontrada neste aparelho; o navegador usará a voz padrão. No Windows, instale "Português (Brasil)" em Configurações → Hora e idioma → Fala.' : 'Este navegador não oferece síntese de voz.') + '</p>') +
      '<p class="sm muted">A voz usa a síntese do próprio aparelho (Windows, Android ou iPhone): não consome tokens nem internet quando a voz escolhida é "no aparelho". Os comentários vêm da análise do Stockfish 18 e do tabuleiro; nada é inventado.</p></div>';
  }
  function tutorSettingsBind(s) {
    var q = function (id) { return document.getElementById(id); };
    if (q('set-tutor')) q('set-tutor').onchange = function (e) { s.tutor = e.target.checked; saveCfg(); var d = q('tutor-game'); if (d) d.hidden = !s.tutor; TUT.anKey = null; tutorAnalysis(); };
    if (q('set-thints')) q('set-thints').onchange = function (e) { s.tutorHints = e.target.checked; saveCfg(); };
    if (q('set-tvoice')) q('set-tvoice').onchange = function (e) { s.tutorVoice = e.target.checked; saveCfg(); tutorSync(); tutorVoiceBtns(); if (!TV.on) TV.stop(); };
    if (q('set-trate')) q('set-trate').oninput = function (e) { s.tutorRate = +e.target.value; q('set-trate-v').textContent = s.tutorRate.toFixed(2) + '×'; saveCfg(); tutorSync(); };
    if (q('set-tvuri')) q('set-tvuri').onchange = function (e) { s.tutorVoiceURI = e.target.value; saveCfg(); tutorSync(); };
    if (q('set-ttest')) q('set-ttest').onclick = function () { var was = TV.on; TV.on = true; TV.unlock(); TV.forget(); TV.say('Olá! Eu sou o seu professor de xadrez. Depois de Cf3, o cavalo controla o centro.', 'teste' + Date.now(), 2); TV.on = was; };
  }
  // o professor nunca pode travar a partida: qualquer falha dele é isolada
  function tsafe(f) { return function () { try { return f.apply(null, arguments); } catch (e) { try { console.warn('professor:', e && e.message); } catch (e2) { } } }; }
  tutorNewGame = tsafe(tutorNewGame); tutorUserMoved = tsafe(tutorUserMoved); tutorEngineMoved = tsafe(tutorEngineMoved);
  tutorGameOver = tsafe(tutorGameOver); tutorReset = tsafe(tutorReset); tutorAnalysis = tsafe(tutorAnalysis); tutorWatch = tsafe(tutorWatch);
