// Setup dos testes: define um segredo JWT só para os testes.
//
// src/config/auth.js lê process.env.JWT_SECRET na importação, e nem
// src/app.js nem src/server.js carregam .env — em produção o segredo
// vem do ambiente (Render). Sem isso, authConfig.secret fica undefined
// e jwt.sign quebra com "secretOrPrivateKey must have a value".
// Este valor é usado apenas nos testes e nunca vai para produção.
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "devburguer-test-secret";
}
