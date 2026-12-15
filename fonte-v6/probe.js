// uso: node probe.js "FEN" [ms]
global.ChessCore=require('./core.js');const C=ChessCore;
const fen=process.argv[2], ms=+process.argv[3]||2500;
const g=new C.Game(fen);
const r=C.think(fen,{timeMs:ms,multipv:2});
const pv=[];const t=new C.Game(fen);for(const u of r.pv){const m=t.moveFromUci(u);if(!m)break;pv.push(t.san(m));t.make(m);}
const pv2=[];if(r.second){const t2=new C.Game(fen);for(const u of r.second.pv){const m=t2.moveFromUci(u);if(!m)break;pv2.push(t2.san(m));t2.make(m);}}
console.log(fen,'\n best',JSON.stringify(r.score),pv.join(' '),'d'+r.depth,'\n 2nd ',r.second?JSON.stringify(r.second.score):'',pv2.join(' '));
