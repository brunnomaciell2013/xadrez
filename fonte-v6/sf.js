// Stockfish 11 (asm.js) via UCI no Node — usado para auditar aulas
const {spawn}=require('child_process');
class SF{
  constructor(path){ this.p=spawn('node',[path||(__dirname+'/engine/stockfish.asm.js')]); this.buf=''; this.listeners=[]; this.p.stdout.on('data',d=>{this.buf+=d; let i; while((i=this.buf.indexOf('\n'))>=0){const l=this.buf.slice(0,i).trim(); this.buf=this.buf.slice(i+1); this.listeners.slice().forEach(f=>f(l));}}); this.q=Promise.resolve(); }
  send(c){ this.p.stdin.write(c+'\n'); }
  waitFor(pred){ return new Promise(r=>{ const f=l=>{ if(pred(l)){ this.listeners.splice(this.listeners.indexOf(f),1); r(l);} }; this.listeners.push(f); }); }
  async init(){ this.send('uci'); await this.waitFor(l=>l==='uciok'); this.send('setoption name Hash value 64'); this.send('isready'); await this.waitFor(l=>l==='readyok'); return this; }
  analyse(fen,{depth=16,multipv=1,movetime,searchmoves}={}){ const run=async()=>{ const info={}; const f=l=>{ if(l.startsWith('info')&&l.includes(' pv ')){ const t=l.split(' '); const k=t.includes('multipv')?+t[t.indexOf('multipv')+1]:1; const o=info[k]||(info[k]={}); o.depth=+t[t.indexOf('depth')+1]; const si=t.indexOf('score'); if(si>=0&&t[si+3]!=='lowerbound'&&t[si+3]!=='upperbound') o.score=t[si+1]==='cp'?{cp:+t[si+2]}:{mate:+t[si+2]}; o.pv=t.slice(t.indexOf('pv')+1).filter((x,i,a)=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x)&&a.slice(0,i).every(y=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(y)));} }; this.listeners.push(f);
      this.send('setoption name MultiPV value '+multipv); this.send('position fen '+fen); this.send('go '+(movetime?'movetime '+movetime:'depth '+depth)+(searchmoves?' searchmoves '+searchmoves.join(' '):'')); const bm=await this.waitFor(l=>l.startsWith('bestmove')); this.listeners.splice(this.listeners.indexOf(f),1);
      const lines=Object.keys(info).map(Number).sort((a,b)=>a-b).map(k=>({uci:info[k].pv[0],score:info[k].score,pv:info[k].pv,depth:info[k].depth}));
      return {bestmove:bm.split(' ')[1],lines}; }; const p=this.q.then(run); this.q=p.catch(()=>{}); return p; }
  quit(){ this.send('quit'); setTimeout(()=>this.p.kill(),200); }
}
module.exports=SF;
