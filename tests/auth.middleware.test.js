import { describe, it, expect, vi } from "vitest";
import jwt from "jsonwebtoken";
import authMiddleware from "../src/middlewares/auth.js";
import adminMiddleware from "../src/middlewares/admin.js";
import authConfig from "../src/config/auth.js";

// Os testes assinam o token com o mesmo segredo que a API usa
// (src/config/auth.js), sem precisar conhecer o valor dele.
function token(payload = { id: "user-uuid-1", admin: false }) {
  return jwt.sign(payload, authConfig.secret);
}

function mockRes() {
  const res = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("middleware/auth", () => {
  it("rejeita requisição sem header Authorization (401)", () => {
    const req = { headers: {} };
    const res = mockRes();
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Token not provided" });
    expect(next).not.toHaveBeenCalled();
  });

  it("rejeita token inválido (401)", () => {
    const req = { headers: { authorization: "Bearer token.invalido.aqui" } };
    const res = mockRes();
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Token is invalid" });
    expect(next).not.toHaveBeenCalled();
  });

  it("rejeita token assinado com outro segredo (401)", () => {
    const outroToken = jwt.sign({ id: "user-uuid-1", admin: true }, "segredo-errado");
    const req = { headers: { authorization: `Bearer ${outroToken}` } };
    const res = mockRes();
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Token is invalid" });
    expect(next).not.toHaveBeenCalled();
  });

  it("aceita token válido e expõe id e admin na requisição", () => {
    const req = {
      headers: { authorization: `Bearer ${token({ id: "user-uuid-1", admin: true })}` },
    };
    const res = mockRes();
    const next = vi.fn();

    authMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.userId).toBe("user-uuid-1");
    expect(req.userIsAdmin).toBe(true);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("middleware/admin", () => {
  it("rejeita usuário que não é admin (401)", () => {
    const req = { userIsAdmin: false };
    const res = mockRes();
    const next = vi.fn();

    adminMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("libera usuário admin", () => {
    const req = { userIsAdmin: true };
    const res = mockRes();
    const next = vi.fn();

    adminMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});
