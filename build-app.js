// Monta a pasta www/ que vai dentro do app de celular (Capacitor). O site continua sendo os arquivos da raiz.
//
// O app não traz o painel "congelado": ao abrir, ele baixa do GitHub Pages a versão mais nova
// (index.html, style.css e script.js) e guarda uma cópia. Assim toda mudança publicada no site
// chega sozinha no app, sem instalar outro APK. Sem internet, usa a última cópia guardada e,
// se nunca tiver baixado nada, a cópia que veio dentro do APK (pasta www/site).
// As tarefas continuam no localStorage do próprio app, então nada se perde.
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, ...p);
const WWW = R('www');
fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(path.join(WWW, 'site'), { recursive: true });
for (const f of ['index.html', 'script.js', 'style.css']) fs.copyFileSync(R(f), path.join(WWW, 'site', f));
fs.cpSync(R('assets'), path.join(WWW, 'assets'), { recursive: true });

const carregador = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#05030f">
<title>Apenas comece</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<style>html,body{background:#05030f;margin:0}</style>
</head>
<body>
<script>
(function () {
    var BASE = 'https://gabrielmartins05.github.io/importante/';
    var CHAVE = 'app_codigo';
    var ARQUIVOS = ['index.html', 'style.css', 'script.js'];

    function baixar(base, semCache) {
        return Promise.all(ARQUIVOS.map(function (f) {
            return fetch(base + f + (semCache ? '?v=' + Date.now() : ''), { cache: semCache ? 'no-store' : 'default' })
                .then(function (r) { if (!r.ok) throw new Error(f); return r.text(); });
        })).then(function (t) { return { html: t[0], css: t[1], js: t[2] }; });
    }
    function comPrazo(p, ms) {
        return Promise.race([p, new Promise(function (_, nao) { setTimeout(function () { nao(new Error('tempo')); }, ms); })]);
    }
    function guardada() {
        try { var c = JSON.parse(localStorage.getItem(CHAVE)); return c && c.html && c.css && c.js ? c : null; } catch (e) { return null; }
    }
    function montar(c, origem) {
        window.APP_ORIGEM = origem;
        var doc = new DOMParser().parseFromString(c.html, 'text/html');
        doc.querySelectorAll('script').forEach(function (s) { s.remove(); });
        var estilo = document.createElement('style');
        estilo.textContent = c.css;
        document.head.appendChild(estilo);
        document.body.innerHTML = doc.body.innerHTML;
        var s = document.createElement('script');
        s.textContent = c.js;
        document.body.appendChild(s);
    }

    comPrazo(baixar(BASE, true), 3500)
        .then(function (c) {
            try { localStorage.setItem(CHAVE, JSON.stringify(c)); } catch (e) { /* sem espaço: segue sem guardar */ }
            montar(c, 'rede');
        })
        .catch(function () {
            var c = guardada();
            if (c) return montar(c, 'guardada');
            return baixar('site/', false).then(function (c2) { montar(c2, 'embutida'); });
        });
})();
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(WWW, 'index.html'), carregador);
console.log('www/ pronta');
