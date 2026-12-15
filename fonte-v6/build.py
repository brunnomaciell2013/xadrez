t=open('template.html').read()
app=open('app.js').read().replace('/*ACADEMY_UI*/', open('academy_ui.js').read()).replace('/*LIBRARY_UI*/', open('library_ui.js').read()).replace('/*REPORT_UI*/', open('report_ui.js').read()).replace('/*TUTOR_UI*/', open('tutor_ui.js').read())
for k,f in [('PIECES','pieces.js'),('CORE','core.js'),('COACH','coach.js'),('TUTOR','tutor.js'),('ACCONTENT','academy_content.js'),('ACLOGIC','academy_logic.js'),('OPENINGS','openings.js'),('CONCEPTS','concepts.js'),('ACEVALS','academy_evals.js'),('APP',None)]:
    s=app if f is None else open(f).read()
    assert '</script' not in s.lower(), f
    t=t.replace('/*%s*/'%k, s)
open('index.html','w').write(t)
print(len(t))

# versão offline: Stockfish embutido como texto
import sys
eng=open('engine/stockfish.asm.js').read()
assert '</script' not in eng.lower()
import os, base64
J18,W18='engine/stockfish-18-lite-single.js','engine/stockfish-18-lite-single.wasm'
if os.path.exists(J18) and os.path.exists(W18):
    js18=open(J18).read(); assert '</script' not in js18.lower()
    w64=base64.b64encode(open(W18,'rb').read()).decode()
    # Stockfish 18 (WebAssembly) embutido; o Stockfish 11 fica de fora do arquivo offline para não pesar no celular
    off=t.replace('</body>','<script id="sf18-js" type="text/plain" data-app="1">'+js18+'</script>\n<script id="sf18-wasm" type="text/plain" data-app="1">'+w64+'</script>\n</body>',1)  # OFFLINE
    print('offline com Stockfish 18')
else:
    off=t.replace('</body>','<script id="sf-embedded" type="text/plain" data-app="1">'+eng+'</script>\n</body>',1)  # OFFLINE
open('xadrez-com-treinador.html','w').write(off)
