// Monta a pasta www/ que vai dentro do app de celular (Capacitor). O site continua sendo os arquivos da raiz.
const fs = require('fs');
const path = require('path');
const R = (...p) => path.join(__dirname, ...p);
const WWW = R('www');
fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW);
for (const f of ['index.html', 'script.js', 'style.css']) fs.copyFileSync(R(f), path.join(WWW, f));
fs.cpSync(R('assets'), path.join(WWW, 'assets'), { recursive: true });
console.log('www/ pronta');
