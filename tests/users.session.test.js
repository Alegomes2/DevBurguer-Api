import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

// O banco é mockado: nada aqui toca no PostgreSQL real.
// O módulo de conexão é mockado para nem tentar conectar.
vi.mock("../src/database/index.js", () => ({}));

vi.mock("../src/app/models/User.js", () => ({
  default: {
    findOne: vi.fn(),
    findByPk: vi.fn(),
    create: vi.fn(),
  },
}));

import app from "../src/app.js";
import User from "../src/app/models/User.js";
import authConfig from "../src/config/auth.js";

// Silencia os console.log do CORS e os erros esperados nos testes
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

let senhaHash;

beforeAll(async () => {
  // Hash real da senha usada nos testes de login
  senhaHash = await bcrypt.hash("senha123", 10);
});

beforeEach(() => {
  vi.clearAllMocks();
});

const novoUsuario = {
  name: "Alexandre",
  email: "alexandre@email.com",
  password: "senha123",
};

describe("POST /users", () => {
  it("rejeita senha com menos de 6 caracteres (400)", async () => {
    const res = await request(app)
      .post("/users")
      .send({ ...novoUsuario, password: "123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation fails");
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it("rejeita e-mail já cadastrado (409)", async () => {
    User.findOne.mockResolvedValue({ email: "alexandre@email.com" });

    const res = await request(app).post("/users").send(novoUsuario);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Email already taken!" });
    expect(User.findOne).toHaveBeenCalledWith({
      where: { email: "alexandre@email.com" },
    });
    expect(User.create).not.toHaveBeenCalled();
  });

  it("cria o usuário com a senha criptografada (201)", async () => {
    User.findOne.mockResolvedValue(null);
    User.create.mockResolvedValue({
      id: "uuid-gerado",
      name: "Alexandre",
      email: "alexandre@email.com",
      admin: false,
    });

    const res = await request(app).post("/users").send(novoUsuario);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: "uuid-gerado",
      name: "Alexandre",
      email: "alexandre@email.com",
      admin: false,
    });
    // A senha que chega ao model NÃO pode ser a senha em texto puro
    const salvo = User.create.mock.calls[0][0];
    expect(salvo.password_hash).not.toBe("senha123");
    expect(await bcrypt.compare("senha123", salvo.password_hash)).toBe(true);
    expect(salvo).toHaveProperty("password_hash");
    expect(res.body).not.toHaveProperty("password_hash");
  });
});

describe("POST /session", () => {
  it("rejeita payload inválido (400)", async () => {
    const res = await request(app)
      .post("/session")
      .send({ email: "email-invalido", password: "123" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Email or password incorrect" });
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it("rejeita e-mail não cadastrado (400)", async () => {
    User.findOne.mockResolvedValue(null);

    const res = await request(app)
      .post("/session")
      .send({ email: "ninguem@email.com", password: "senha123" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Email or password incorrect" });
  });

  it("rejeita senha errada (400)", async () => {
    User.findOne.mockResolvedValue({
      id: "user-uuid-1",
      name: "Alexandre",
      email: "alexandre@email.com",
      password_hash: senhaHash,
      admin: false,
    });

    const res = await request(app)
      .post("/session")
      .send({ email: "alexandre@email.com", password: "senha-errada" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Email or password incorrect" });
  });

  it("retorna token JWT válido no login correto (200)", async () => {
    User.findOne.mockResolvedValue({
      id: "user-uuid-1",
      name: "Alexandre",
      email: "alexandre@email.com",
      password_hash: senhaHash,
      admin: false,
    });

    const res = await request(app)
      .post("/session")
      .send({ email: "alexandre@email.com", password: "senha123" });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Alexandre");
    expect(res.body.email).toBe("alexandre@email.com");
    expect(typeof res.body.token).toBe("string");

    // O token precisa ser aceito pelo middleware de autenticação
    const decoded = jwt.verify(res.body.token, authConfig.secret);
    expect(decoded.id).toBe("user-uuid-1");
    expect(decoded.admin).toBe(false);
  });
});
