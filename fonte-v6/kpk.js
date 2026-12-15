// Base completa de Rei+Peão contra Rei (brancas com o peão). Índice 0=a8..63=h1.
const N=64; const R=s=>s>>3, F=s=>s&7;
const adj=(a,b)=>Math.max(Math.abs(R(a)-R(b)),Math.abs(F(a)-F(b)))<=1;
const KM=[];for(let s=0;s<64;s++){KM[s]=[];for(let dr=-1;dr<=1;dr++)for(let df=-1;df<=1;df++){if(!dr&&!df)continue;const r=R(s)+dr,f=F(s)+df;if(r>=0&&r<8&&f>=0&&f<8)KM[s].push(r*8+f);}}
const pAtt=(p,s)=>(F(p)>0&&p-9===s)||(F(p)<7&&p-7===s);
const idx=(stm,wk,bk,wp)=>((stm*64+wk)*64+bk)*64+wp;
const UNK=0,WIN=1,DRAW=2,ILL=3;
const T=new Uint8Array(2*64*64*64);
function legal(stm,wk,bk,wp){ if(wk===bk||wp===wk||wp===bk) return false; if(R(wp)===0||R(wp)===7) return false; if(adj(wk,bk)) return false; if(stm===0&&pAtt(wp,bk)) return false; return true; }
function promoResult(wk,bk,q){ // black to move after promotion on q
  // can black capture queen?
  if(adj(bk,q)&&!adj(wk,q)) return DRAW;
  // stalemate?
  const att=s=>adj(wk,s)||queenAtt(q,s,wk,bk);
  const moves=KM[bk].filter(s=>!adj(wk,s)&&(s===q? !adj(wk,q): !att(s)));
  if(!moves.length&&!att(bk)) return DRAW;
  return WIN;
}
function queenAtt(q,s,wk,bk){ if(q===s) return false; const dr=Math.sign(R(s)-R(q)), df=Math.sign(F(s)-F(q)); if(!(R(s)===R(q)||F(s)===F(q)||Math.abs(R(s)-R(q))===Math.abs(F(s)-F(q)))) return false; let r=R(q)+dr,f=F(q)+df; while(r*8+f!==s){ const t=r*8+f; if(t===wk) return false; if(t===bk) {} r+=dr; f+=df; } return true; }
function wMoves(wk,bk,wp){ const out=[]; KM[wk].forEach(s=>{ if(s!==wp&&!adj(s,bk)) out.push({t:'k',to:s}); }); const one=wp-8; if(one!==wk&&one!==bk){ out.push({t:'p',to:one}); if(R(wp)===6){const two=wp-16; if(two!==wk&&two!==bk) out.push({t:'p',to:two});} } return out; }
function bMoves(wk,bk,wp){ return KM[bk].filter(s=>!adj(s,wk)&&!pAtt(wp,s)&&!(s===wp&&adj(wk,wp))); }
for(let stm=0;stm<2;stm++)for(let wk=0;wk<64;wk++)for(let bk=0;bk<64;bk++)for(let wp=0;wp<64;wp++) T[idx(stm,wk,bk,wp)]=legal(stm,wk,bk,wp)?UNK:ILL;
let changed=true,it=0;
while(changed&&it<200){changed=false;it++;
 for(let wk=0;wk<64;wk++)for(let bk=0;bk<64;bk++)for(let wp=8;wp<56;wp++){
  const iw=idx(0,wk,bk,wp);
  if(T[iw]===UNK){ for(const m of wMoves(wk,bk,wp)){ let r; if(m.t==='p'&&R(m.to)===0) r=promoResult(wk,bk,m.to); else r=T[idx(1,m.t==='k'?m.to:wk,bk,m.t==='p'?m.to:wp)]; if(r===WIN){T[iw]=WIN;changed=true;break;} } }
  const ib=idx(1,wk,bk,wp);
  if(T[ib]===UNK){ const ms=bMoves(wk,bk,wp); if(!ms.length){ T[ib]=pAtt(wp,bk)?WIN:DRAW; changed=true; continue; } let all=true; for(const s of ms){ if(s===wp){all=false;break;} if(T[idx(0,s,s,0)]===undefined){} const r=T[idx(0,wk,s,wp)]; if(r!==WIN){all=false;break;} } if(all){T[ib]=WIN;changed=true;} }
 }}
function sq(n){return (8-(+n[1]))*8+'abcdefgh'.indexOf(n[0]);}
function name(s){return 'abcdefgh'[F(s)]+(8-R(s));}
function probe(stm,wk,bk,wp){ const v=T[idx(stm,wk,bk,wp)]; return v===WIN?'win':(v===ILL?'illegal':'draw'); }
// a partir de FEN com rei+peão branco x rei preto (ou espelhado para pretas com peão)
function fromFen(fen){ const p=fen.split(' '); const rows=p[0].split('/'); let wk,bk,wp,bp; for(let r=0;r<8;r++){let f=0;for(const ch of rows[r]){ if(/\d/.test(ch)) f+=+ch; else { const s=r*8+f; if(ch==='K')wk=s; if(ch==='k')bk=s; if(ch==='P')wp=s; if(ch==='p')bp=s; f++; } } }
  if(wp!==undefined) return {stm:p[1]==='w'?0:1,wk,bk,wp,flip:false};
  const m=s=>(7-R(s))*8+F(s); return {stm:p[1]==='b'?0:1,wk:m(bk),bk:m(wk),wp:m(bp),flip:true}; }
function result(fen){ const x=fromFen(fen); return probe(x.stm,x.wk,x.bk,x.wp); } // 'win' = vitória do lado com o peão
module.exports={probe,result,sq,name,wMoves,bMoves,idx,T,R,F};
