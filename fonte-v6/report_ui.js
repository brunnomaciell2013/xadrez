  // =====================================================================
  // INFORMAR ERRO: registro local de problemas nas aulas e demonstrações
  // Tudo fica neste navegador (localStorage). Nada é enviado para servidores.
  // =====================================================================
  var REP_KEY = LS_KEY + '-relatos';
  var REP_TYPES = ['Movimento não funciona', 'Peça ou posição incorreta', 'Explicação incorreta ou confusa', 'Não consigo avançar na aula', 'Exercício não reconhece minha resposta', 'Outro problema'];
  var STEP_KIND = { info: 'Explicação', demo: 'Demonstração', move: 'Exercício de lance', seq: 'Combinação', quiz: 'Pergunta', click: 'Exercício de casas', reach: 'Exercício de rota' };
  var Reports = {
    all: function () { try { var a = JSON.parse(localStorage.getItem(REP_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
    save: function (list) { try { localStorage.setItem(REP_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } },
    add: function (r) { var a = this.all(); a.push(r); return this.save(a); },
    remove: function (id) { this.save(this.all().filter(function (r) { return r.id !== id; })); },
    update: function (id, f) { var a = this.all(); a.forEach(function (r) { if (r.id === id) f(r); }); this.save(a); }
  };
  // PGN a partir de uma posição inicial e de lances em UCI
  function pgnOf(startFen, ucis) {
    var g = new C.Game(startFen || C.START), parts = [], num = g.full || 1, first = true;
    for (var i = 0; i < ucis.length; i++) {
      var m = g.moveFromUci(ucis[i]); if (!m) { parts.push('{lance inválido: ' + ucis[i] + '}'); break; }
      var s = g.san(m);
      if (g.turn === 'w') parts.push(num + '. ' + s); else { parts.push(first ? num + '... ' + s : s); num++; }
      first = false; g.make(m);
    }
    var head = (startFen && startFen.split(' ').slice(0, 4).join(' ') !== C.START.split(' ').slice(0, 4).join(' ')) ? '[SetUp "1"]\n[FEN "' + startFen + '"]\n\n' : '';
    return head + (parts.join(' ') || '(nenhum lance)');
  }
  function pgnUcis(pgn) { var g = new C.Game(), out = []; String(pgn || '').trim().split(/\s+/).filter(Boolean).forEach(function (s) { var m = g.moveFromInput(s); if (m) { out.push(C.uci(m)); g.make(m); } }); return out; }
  // contexto técnico de onde o aluno está
  function reportContext() {
    var ctx = { versao: APP_VERSION, data: new Date().toISOString(), dataLocal: new Date().toLocaleString('pt-BR'), motor: Engine.label(), tela: App.view };
    var lessonOn = App.view === 'academy' && LP && !$('#ac-lesson').hidden;
    var libOn = App.view === 'academy' && !$('#ac-lib').hidden && LIB.viewers.length;
    if (lessonOn) {
      var l = LP.lesson, s = curStep(), st = LP.st, n = AL.norm(s);
      ctx.area = 'Aula'; ctx.aula = l.title; ctx.aulaId = l.id; ctx.modulo = l.mod;
      ctx.etapa = (LP.i + 1) + ' de ' + l.steps.length + ' (' + (STEP_KIND[s.t] || s.t) + ')';
      ctx.enunciado = String(s.q || s.text || '').replace(/\*\*/g, '').slice(0, 300);
      ctx.fen = st.g.fen(); ctx.fenInicial = st.g0;
      var pre = s.pgn && String(s.pgn).trim() ? pgnUcis(s.pgn) : [];
      ctx.pgn = pgnOf(s.pgn && String(s.pgn).trim() ? C.START : st.g0, pre.concat(st.hist || []));
      ctx.lancesNaEtapa = (st.hist || []).length ? pgnOf(st.g0, st.hist).replace(/^\[[\s\S]*?\n\n/, '') : '(nenhum)';
      var g0 = new C.Game(st.g0), sanOf = function (u) { var m = g0.moveFromUci(u); return m ? sanPT(g0.san(m)) : u; };
      if (s.t === 'move') ctx.esperado = Object.keys(n.ok || {}).map(sanOf).join(' ou ') + (Object.keys(n.alt || {}).length ? ' (também aceitos: ' + Object.keys(n.alt).map(sanOf).join(', ') + ')' : '');
      if (s.t === 'seq' && n.line) { var gs = new C.Game(st.g0), ss = []; n.line.forEach(function (u) { var m = gs.moveFromUci(u); if (m) { ss.push(sanPT(gs.san(m))); gs.make(m); } }); ctx.esperado = 'sequência ' + ss.join(' ') + ' (próximo lance: ' + (ss[st.k] || '—') + ')'; }
      if (s.t === 'reach') ctx.esperado = 'levar a peça de ' + s.from + ' até ' + s.to;
      if (s.t === 'click') ctx.esperado = 'casas ' + (n.ans || []).join(', ');
      if (s.t === 'quiz') ctx.esperado = String((s.opts.filter(function (o) { return o[1]; })[0] || [''])[0]).replace(/\*\*/g, '');
      if (st.lastTry) ctx.realizado = st.lastTry.san + ' (' + st.lastTry.uci + ')';
      if (s.t === 'quiz' && st.picked && st.picked.length) ctx.realizado = st.picked.map(function (i) { return String(s.opts[i][0]).replace(/\*\*/g, ''); }).join(' / ');
      ctx.situacao = st.solved ? 'etapa resolvida' : (st.tries ? st.tries + ' tentativa(s) sem acerto' : 'etapa em andamento');
    } else if (libOn) {
      var v = LIB.viewers[LIB.viewers.length - 1], h = $('.lib-head h2', $('#ac-lib'));
      ctx.area = 'Biblioteca (demonstração)'; ctx.aula = h ? h.textContent : ''; ctx.etapa = 'lance ' + v.i + ' de ' + v.mv.length;
      ctx.fen = v.states[v.i].fen; ctx.fenInicial = v.states[0].fen;
      ctx.pgn = pgnOf(v.states[0].fen, v.mv.slice(0, v.i).map(function (x) { return x.u; }));
      if (v.i > 0) ctx.enunciado = String(v.mv[v.i - 1].e[1] || '').slice(0, 300);
    } else if (App.view === 'academy' && TP && !$('#ac-teacher').hidden) {
      ctx.area = 'Professor de jogadas'; ctx.fen = TP.g.fen(); ctx.fenInicial = TP.start; ctx.pgn = pgnOf(TP.start, TP.moves);
    } else ctx.area = { home: 'Início', game: 'Partida', analysis: 'Análise', train: 'Treino', history: 'Histórico', academy: 'Academia' }[App.view] || App.view;
    return ctx;
  }
  var CTX_LABELS = [['area', 'Área'], ['aula', 'Aula / página'], ['aulaId', 'Identificador'], ['etapa', 'Etapa'], ['enunciado', 'Enunciado'], ['esperado', 'Movimento esperado'], ['realizado', 'Movimento realizado'], ['situacao', 'Situação'], ['fen', 'Posição atual (FEN)'], ['fenInicial', 'Posição inicial da etapa (FEN)'], ['lancesNaEtapa', 'Lances feitos na etapa'], ['pgn', 'Sequência de lances (PGN)'], ['versao', 'Versão do aplicativo'], ['motor', 'Motor'], ['dataLocal', 'Data e horário']];
  function reportText(r) {
    var c = r.ctx || {}, out = ['RELATO DE ERRO — Professor de Xadrez', '#' + r.n + ' · ' + r.tipo + (r.status === 'resolvido' ? ' · RESOLVIDO' : ''), '', 'O que aconteceu:', r.desc || '(sem descrição)', ''];
    CTX_LABELS.forEach(function (k) { if (c[k[0]] !== undefined && c[k[0]] !== '') out.push(k[1] + ': ' + (k[0] === 'pgn' ? '\n' + c[k[0]] : c[k[0]])); });
    return out.join('\n');
  }
  function copyReportText(t) {
    var done = function () { toast('Relato copiado. Agora é só colar na conversa com o desenvolvedor.', 4000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
    function fallback() { try { var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); var ok = document.execCommand('copy'); ta.remove(); if (ok) done(); else toast('Não foi possível copiar automaticamente; use Exportar.', 5000); } catch (e) { toast('Não foi possível copiar automaticamente; use Exportar.', 5000); } }
  }
  async function openReportForm() {
    var ctx = reportContext();
    var preview = CTX_LABELS.filter(function (k) { return ctx[k[0]] !== undefined && ctx[k[0]] !== '' && ['area', 'aula', 'etapa', 'esperado', 'realizado', 'fen', 'versao', 'dataLocal'].indexOf(k[0]) >= 0; })
      .map(function (k) { return '<li><b>' + k[1] + ':</b> <span class="mono">' + esc(String(ctx[k[0]]).slice(0, 160)) + '</span></li>'; }).join('');
    var html = '<p class="sm">Conte o que aconteceu. As informações técnicas abaixo são anexadas automaticamente. O relato fica salvo <b>só neste aparelho</b>; nada é enviado pela internet.</p>' +
      '<fieldset class="reptypes"><legend class="sm"><b>Tipo de problema</b></legend>' + REP_TYPES.map(function (t, i) { return '<label class="chk"><input type="radio" name="reptype" value="' + i + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(t) + '</label>'; }).join('') + '</fieldset>' +
      '<label class="sm"><b>O que aconteceu?</b><textarea id="rep-desc" class="pgn" style="min-height:90px" placeholder="Ex.: cliquei no cavalo de g8 e tentei ir para c6, mas a peça não se moveu."></textarea></label>' +
      '<details class="sm" open><summary>Informações técnicas anexadas</summary><ul class="repctx">' + preview + '</ul><p class="muted sm">Também são anexados a sequência de lances (PGN), a posição inicial da etapa e o motor em uso.</p></details>';
    var v = await dialog('⚑ Informar erro', html, [{ label: 'Cancelar', value: null }, { label: 'Registrar problema', primary: true, collect: function (m) { var r = $('input[name="reptype"]:checked', m); return { tipo: REP_TYPES[r ? +r.value : 5], desc: $('#rep-desc', m).value.trim() }; } }]);
    if (!v) return;
    var all = Reports.all(), n = all.reduce(function (mx, r) { return Math.max(mx, r.n || 0); }, 0) + 1;
    var rec = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: n, tipo: v.tipo, desc: v.desc, ctx: ctx, status: 'aberto', criado: Date.now() };
    if (Reports.add(rec)) toast('Problema #' + n + ' registrado neste aparelho. Veja em ⚙ Configurações › Relatos de erro.', 5000);
    else toast('Não foi possível salvar o relato (armazenamento do navegador indisponível). Copie o texto antes de fechar.', 7000);
    updateReportBadges();
  }
  function exportReports(list, fmt) {
    var date = new Date().toISOString().slice(0, 10);
    if (fmt === 'json') return saveFile('relatos-xadrez-' + date + '.json', JSON.stringify({ app: 'professor-de-xadrez', versao: APP_VERSION, exportado: new Date().toISOString(), relatos: list }, null, 2), 'application/json');
    return saveFile('relatos-xadrez-' + date + '.txt', list.map(reportText).join('\n\n' + '-'.repeat(60) + '\n\n'), 'text/plain');
  }
  function openReportsList() {
    var list = Reports.all().slice().reverse();
    var item = function (r) {
      var c = r.ctx || {};
      return '<div class="repitem' + (r.status === 'resolvido' ? ' done' : '') + '" data-rid="' + r.id + '"><div class="reph"><b>#' + r.n + ' · ' + esc(r.tipo) + '</b><span class="muted sm">' + fmtDate(r.criado) + (r.status === 'resolvido' ? ' · resolvido' : '') + '</span></div>' +
        '<p class="sm">' + esc(c.area || '') + (c.aula ? ' — ' + esc(c.aula) : '') + (c.etapa ? ' · etapa ' + esc(c.etapa) : '') + '</p>' + (r.desc ? '<p class="sm">“' + esc(r.desc) + '”</p>' : '') +
        '<details class="sm"><summary>Detalhes técnicos</summary><pre class="reppre">' + esc(reportText(r)) + '</pre></details>' +
        '<div class="row"><button class="btn sm" data-rcopy>Copiar</button><button class="btn sm ghost" data-rdone>' + (r.status === 'resolvido' ? 'Reabrir' : 'Marcar como resolvido') + '</button><button class="btn sm ghost" data-rdel>Excluir</button></div></div>';
    };
    var html = '<p class="sm">Os relatos ficam salvos apenas neste navegador e continuam aqui depois de fechar e reabrir o aplicativo. Para enviá-los ao desenvolvedor, copie ou exporte e cole o conteúdo na conversa.</p>' +
      (list.length ? '<div class="row"><button class="btn sm primary" id="rep-copyall">Copiar todos (' + list.length + ')</button><button class="btn sm" id="rep-txt">Exportar .txt</button><button class="btn sm" id="rep-json">Exportar .json</button></div><div class="replist">' + list.map(item).join('') + '</div>' : '<p class="muted">Nenhum relato registrado ainda. Use o botão <b>⚑ Informar erro</b> nas aulas e demonstrações.</p>');
    dialog('Relatos de erro', html, [{ label: 'Fechar', primary: true, value: true }]);
    var root = $('#modal');
    var all = function () { return Reports.all(); };
    var b1 = $('#rep-copyall', root); if (b1) b1.onclick = function () { copyReportText(all().map(reportText).join('\n\n' + '-'.repeat(60) + '\n\n')); };
    var b2 = $('#rep-txt', root); if (b2) b2.onclick = async function () { var ok = await exportReports(all(), 'txt'); if (!ok) toast('O download não foi permitido nesta visualização; use Copiar.'); };
    var b3 = $('#rep-json', root); if (b3) b3.onclick = async function () { var ok = await exportReports(all(), 'json'); if (!ok) toast('O download não foi permitido nesta visualização; use Copiar.'); };
    $$('[data-rid]', root).forEach(function (el) {
      var id = el.dataset.rid, r = all().filter(function (x) { return x.id === id; })[0];
      $('[data-rcopy]', el).onclick = function () { copyReportText(reportText(r)); };
      $('[data-rdone]', el).onclick = function () { Reports.update(id, function (x) { x.status = x.status === 'resolvido' ? 'aberto' : 'resolvido'; }); openReportsList(); updateReportBadges(); };
      $('[data-rdel]', el).onclick = function () { Reports.remove(id); openReportsList(); updateReportBadges(); };
    });
  }
  function updateReportBadges() {
    var open = Reports.all().filter(function (r) { return r.status !== 'resolvido'; }).length;
    $$('[data-repcount]').forEach(function (e) { e.textContent = open ? ' (' + open + ')' : ''; });
  }
  // qualquer botão com data-report abre o formulário; data-reports abre a lista
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-report],[data-reports]');
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-report')) openReportForm(); else openReportsList();
  });
