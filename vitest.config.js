import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // tests/setup.js roda antes de cada arquivo de teste e define
    // process.env.JWT_SECRET (só para os testes), pois authConfig
    // lê o segredo na importação e a API não carrega .env.
    setupFiles: ["./tests/setup.js"],
  },
});
