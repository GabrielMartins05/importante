# importante

meu painel de tarefas ("apenas comece"). é so html, css e js, as tarefas ficam salvas no navegador.

site: https://gabrielmartins05.github.io/importante/

pra usar no pc é so abrir o index.html.

## app de celular (android)

o mesmo painel tambem vira app, com notificacao as 9h do que e hoje e amanha (funciona com o app fechado).

- `npm run cap:sync` copia o site pra pasta www e atualiza o projeto android
- depois, em `android/`, com o JDK 21: `gradlew.bat assembleRelease`
- o apk sai em `android/app/build/outputs/apk/release/app-release.apk`
- a chave de assinatura (`android/apenas-comece.jks` e `android/keystore.properties`) fica fora do git
