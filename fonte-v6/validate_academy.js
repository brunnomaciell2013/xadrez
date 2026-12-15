global.ChessCore=require('./core.js');global.Coach=require('./coach.js');global.AcademyContent=require('./academy_content.js');
const C=ChessCore, L=require('./academy_logic.js'), K=require('./kpk.js');
const cp=s=>Coach.cpOf(s);
let errors=0,warns=0;
function err(l,i,m){errors++;console.log('ERRO ',l.id,'#'+i,m);} function warn(l,i,m){warns++;console.log('aviso',l.id,'#'+i,m);}
function evalAfter(fen,u,ms){const g=new C.Game(fen);const m=g.moveFromUci(u);g.make(m);const st=g.status();if(st)return st.reason==='checkmate'?10000:0;const r=C.think(g.fen(),{timeMs:ms||500});return -cp(r.score);}
const fast=process.argv.includes('--fast');
L.lessons.forEach(l=>{
 l.steps.forEach((s,i)=>{
  const n=L.norm(s);
  n.errs.forEach(e=>err(l,i,e));
  if(n.errs.length) return;
  if(s.t==='move'){
   const all=Object.assign({},n.ok,n.alt,n.bad);
   if(!Object.keys(n.ok).length) err(l,i,'sem resposta correta');
   if(s.kpk){
     Object.keys(n.ok).forEach(u=>{const g=new C.Game(n.fen);g.make(g.moveFromUci(u));const r=K.result(g.fen());const want=s.defend?'draw':'win';if(r!==want)err(l,i,'KPK ok '+u+' dá '+r);});
     Object.keys(n.bad).forEach(u=>{const g=new C.Game(n.fen);g.make(g.moveFromUci(u));const r=K.result(g.fen());const want=s.defend?'win':'draw';if(r!==want)warn(l,i,'KPK bad '+u+' dá '+r+' (esperado '+want+')');});
     // existe outro lance que também resolve?
     const g0=new C.Game(n.fen);g0.moves().forEach(m=>{const u=C.uci(m);if(n.ok[u])return;const g=new C.Game(n.fen);g.make(m);if(m.promotion)return;const r=K.result(g.fen());if(r===(s.defend?'draw':'win'))warn(l,i,'KPK: '+g0.san(m)+' também resolve');});
     return;
   }
   if(fast) return;
   const best=C.think(n.fen,{timeMs:1500});const bcp=cp(best.score);
   const g=new C.Game(n.fen);const bsan=best.bestmove?g.san(g.moveFromUci(best.bestmove)):'-';
   const res=[];
   Object.keys(all).forEach(u=>{const v=evalAfter(n.fen,u,600);const loss=bcp-v;const kind=n.ok[u]!==undefined?'ok':(n.alt[u]!==undefined?'alt':'bad');res.push(kind+':'+g.san(g.moveFromUci(u))+'('+loss+')');
     if(kind==='ok'&&loss>80&&!(v>=9000))warn(l,i,'ok '+g.san(g.moveFromUci(u))+' perde '+loss+'cp (melhor '+bsan+' '+bcp+')');
     if(kind==='bad'&&loss<25)warn(l,i,'bad '+g.san(g.moveFromUci(u))+' perde só '+loss+'cp');});
   if(!n.ok[best.bestmove]&&!n.alt[best.bestmove]&&s.engine) console.log('  info',l.id,'#'+i,'motor prefere',bsan,bcp,'| ',res.join(' '));
  }
  if(s.t==='seq'){
   const t=new C.Game(n.fen);n.line.forEach(u=>t.make(t.moveFromUci(u)));
   const last=s.line[s.line.length-1];if(/#/.test(last)){const st=t.status();if(!st||st.reason!=='checkmate')err(l,i,'sequência não termina em mate');}
   if(!fast){const r=C.think(n.fen,{timeMs:1500});if(r.bestmove!==n.line[0]){const v=evalAfter(n.fen,n.line[0],800);if(cp(r.score)-v>80&&v<9000)warn(l,i,'1º lance da sequência não é o do motor ('+r.bestmove+') perda '+(cp(r.score)-v));}}
  }
  if(s.t==='click'&&(!n.ans||!n.ans.length))err(l,i,'clique sem resposta');
  if(s.t==='quiz'){if(s.opts.filter(o=>o[1]).length!==1)err(l,i,'quiz deve ter 1 correta');
    if(s.kpkq){const r=K.result(n.fen);console.log('  kpkq',l.id,r,'resposta:',s.opts.find(o=>o[1])[0]);}}
  if(s.t==='reach'){ // BFS do cavalo
    const g=new C.Game(n.fen);const p=g.b[C.sqIndex(n.from)];if(!p)err(l,i,'sem peça em '+n.from);}
 });
});
console.log('\n'+L.lessons.length+' aulas, erros:',errors,'avisos:',warns);
process.exit(errors?1:0);
