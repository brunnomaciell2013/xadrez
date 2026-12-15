# Gera a versão web pública (PWA) em pwa/ a partir do index.html já compilado. Não altera a versão atual.
import os, re, shutil, hashlib, json, subprocess
assert os.path.exists('index.html')
OUT='pwa'; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT+'/engine'); os.makedirs(OUT+'/icons')
t=open('index.html').read()
ver=re.search(r"APP_VERSION = '([^']+)'", t).group(1)
head=('<link rel="manifest" href="manifest.webmanifest">\n'
      '<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">\n'
      '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n'
      '<meta name="apple-mobile-web-app-title" content="Xadrez">\n'
      '<meta name="mobile-web-app-capable" content="yes">\n'
      '<meta name="description" content="Jogue xadrez contra o computador, faça aulas e receba análise das suas partidas. Funciona offline.">\n'
      '<script>window.XADREZ_PWA=1;</script>\n')
t=t.replace('<title>', head+'<title>',1)
# sem a espera pelo ambiente do claude.ai: no site público o histórico fica só no aparelho de cada pessoa
old="for (var i = 0; i < 100 && !(window.claude"
assert old in t; t=t.replace(old,"for (var i = 0; i < (window.XADREZ_PWA ? 0 : 100) && !(window.claude",1)
old2="Quando houver uma atualização relevante, ela será proposta na conversa com o Claude, informando o que muda, por que é necessária e quais melhorias traz — e só será aplicada com a sua aprovação."
assert old2 in t; t=t.replace(old2,"Versão web: quando uma nova versão for publicada, ela é baixada uma única vez e passa a valer na próxima abertura do aplicativo; o seu progresso e o histórico são mantidos.",1)
reg=('<script>if("serviceWorker" in navigator&&location.protocol!=="file:"){window.addEventListener("load",function(){'
     'navigator.serviceWorker.register("sw.js").catch(function(e){console.warn("sw",e)});});}</script>\n')
t=t.replace('</body>', reg+'</body>',1)
open(OUT+'/index.html','w').write(t)
# arquivos grandes divididos em partes de até ~2,5 MB (limite de envio pelo navegador no GitHub); o worker junta as partes
def split(src, n):
    b=open(src,'rb').read(); k=-(-len(b)//n); names=[]
    for i in range(n):
        nm='%s.part%d'%(os.path.basename(src), i+1); open(OUT+'/engine/'+nm,'wb').write(b[i*k:(i+1)*k]); names.append(nm)
    return names
XHR="function __xadrezParts(ns){var bufs=[],t=0;ns.forEach(function(n){var x=new XMLHttpRequest();x.open('GET',n,false);x.responseType='arraybuffer';x.send();if(x.status!==200&&x.status!==0)throw new Error('falha ao ler '+n);var u=new Uint8Array(x.response);bufs.push(u);t+=u.length;});var out=new Uint8Array(t),o=0;bufs.forEach(function(u){out.set(u,o);o+=u.length;});return out;}\n"
wparts=split('engine/stockfish-18-lite-single.wasm',3)
js=open('engine/stockfish-18-lite-single.js').read(); mark='u=function(n){r={locateFile'; assert mark in js
js=XHR+'self.__SF_WASM=__xadrezParts('+json.dumps(wparts)+');\n'+js.replace(mark,'u=function(n){r={wasmBinary:self.__SF_WASM,locateFile',1)
open(OUT+'/engine/stockfish-18-lite-single.js','w').write(js)
aparts=split('engine/stockfish.asm.js',2)
open(OUT+'/engine/stockfish.asm.js','w').write(XHR+'(0,eval)(new TextDecoder().decode(__xadrezParts('+json.dumps(aparts)+')));\n')
shutil.copy('engine/COPYING.txt', OUT+'/engine/COPYING.txt')
# ícones
svg=open('icon.svg').read()
for name,size,src in [('icon-192.png',192,svg),('icon-512.png',512,svg),('apple-touch-icon.png',180,svg),('maskable-512.png',512,open('icon-maskable.svg').read())]:
    open('/tmp/_ic.svg','w').write(src)
    subprocess.check_call(['rsvg-convert','-w',str(size),'-h',str(size),'/tmp/_ic.svg','-o',OUT+'/icons/'+name])
man={"name":"Xadrez com Treinador","short_name":"Xadrez","description":"Xadrez contra o computador, aulas e análise de partidas. Funciona offline.",
     "lang":"pt-BR","start_url":"./","scope":"./","display":"standalone","orientation":"any","background_color":"#0b1322","theme_color":"#0b1322",
     "icons":[{"src":"icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icons/icon-512.png","sizes":"512x512","type":"image/png"},
              {"src":"icons/maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}
json.dump(man, open(OUT+'/manifest.webmanifest','w'), ensure_ascii=False, indent=1)
pre=['./','index.html','manifest.webmanifest','engine/stockfish-18-lite-single.js']+['engine/'+x for x in wparts]+['engine/COPYING.txt',
     'icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','icons/maskable-512.png']
h=hashlib.sha256()
for p in pre[1:]: h.update(open(OUT+'/'+p,'rb').read())
cache='xadrez-'+ver+'-'+h.hexdigest()[:10]
sw=open('sw_template.js').read().replace('__CACHE__',cache).replace('__PRECACHE__',json.dumps(pre))
open(OUT+'/sw.js','w').write(sw)
open(OUT+'/.nojekyll','w').write('')
open(OUT+'/_headers','w').write('/sw.js\n  Cache-Control: no-cache\n/index.html\n  Cache-Control: no-cache\n/*.wasm\n  Content-Type: application/wasm\n')
print('pwa ok', cache, sum(os.path.getsize(os.path.join(d,f)) for d,_,fs in os.walk(OUT) for f in fs))
