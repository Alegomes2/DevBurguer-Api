import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

// O banco é mockado: nada aqui toca no PostgreSQL real.
// O módulo de conexão é mockado para nem tentar conectar.
vi.mock("../src/database/index.js", () => ({}));

vi.mock("../src/app/models/Product.js", () => ({
  default: {
    findAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("../src/app/models/Category.js", () => ({
  default: {
    findAll: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

// Upload em memória: o teste não grava nenhum arquivo em uploads/
// (o multer real do projeto grava em disco).
vi.mock("../src/config/multer.cjs", async () => {
  const multer = (await import("multer")).default;
  return { default: { storage: multer.memoryStorage() } };
});

import app from "../src/app.js";
import Product from "../src/app/models/Product.js";
import Category from "../src/app/models/Category.js";
import authConfig from "../src/config/auth.js";

// Silencia os console.log do CORS nos testes
vi.spyOn(console, "log").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

function token(admin = false) {
  return jwt.sign({ id: "user-uuid-1", admin }, authConfig.secret);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /products", () => {
  it("exige autenticação (401)", async () => {
    const res = await request(app).get("/products");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Token not provided" });
    expect(Product.findAll).not.toHaveBeenCalled();
  });

  it("lista produtos com a categoria (200)", async () => {
    const produtos = [
      {
        id: 1,
        name: "Cheeseburger",
        price: "25.90",
        category: { id: 1, name: "Lanches" },
      },
    ];
    Product.findAll.mockResolvedValue(produtos);

    const res = await request(app)
      .get("/products")
      .set("Authorization", `Bearer ${token()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(produtos);
    expect(Product.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({ as: "category" }),
      })
    );
  });
});

describe("POST /products", () => {
  it("rejeita payload inválido (400)", async () => {
    const res = await request(app)
      .post("/products")
      .set("Authorization", `Bearer ${token(true)}`)
      .send({ name: "Cheeseburger" });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors");
    expect(Product.create).not.toHaveBeenCalled();
  });

  it("exige imagem quando o payload é válido (400)", async () => {
    const res = await request(app)
      .post("/products")
      .set("Authorization", `Bearer ${token(true)}`)
      .send({ name: "Cheeseburger", price: 25.9, category_id: 1 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Image file is required" });
    expect(Product.create).not.toHaveBeenCalled();
  });

  it("rejeita usuário que não é admin (401)", async () => {
    const res = await request(app)
      .post("/products")
      .set("Authorization", `Bearer ${token(false)}`)
      .field("name", "Cheeseburger")
      .field("price", "25.90")
      .field("category_id", "1")
      .attach("file", Buffer.from("imagem-falsa"), "burger.jpg");

    expect(res.status).toBe(401);
    expect(Product.create).not.toHaveBeenCalled();
  });

  it("cria o produto com imagem (201)", async () => {
    const criado = { id: 1, name: "Cheeseburger", price: "25.90", category_id: 1 };
    Product.create.mockResolvedValue(criado);

    const res = await request(app)
      .post("/products")
      .set("Authorization", `Bearer ${token(true)}`)
      .field("name", "Cheeseburger")
      .field("price", "25.90")
      .field("category_id", "1")
      .attach("file", Buffer.from("imagem-falsa"), "burger.jpg");

    expect(res.status).toBe(201);
    expect(res.body).toEqual(criado);
    // O Yup valida, mas o controller usa o corpo cru da requisição:
    // no multipart os campos chegam como string.
    expect(Product.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Cheeseburger" })
    );
  });
});

describe("POST /categories", () => {
  it("exige imagem quando o payload é válido (400)", async () => {
    const res = await request(app)
      .post("/categories")
      .set("Authorization", `Bearer ${token(true)}`)
      .send({ name: "Lanches" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Image file is required" });
    expect(Category.create).not.toHaveBeenCalled();
  });

  it("rejeita categoria duplicada (400)", async () => {
    Category.findOne.mockResolvedValue({ id: 1, name: "Lanches" });

    const res = await request(app)
      .post("/categories")
      .set("Authorization", `Bearer ${token(true)}`)
      .field("name", "Lanches")
      .attach("file", Buffer.from("imagem-falsa"), "lanches.jpg");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Category already exists" });
    expect(Category.create).not.toHaveBeenCalled();
  });

  it("cria a categoria com imagem (201)", async () => {
    Category.findOne.mockResolvedValue(null);
    const criada = { id: 1, name: "Lanches" };
    Category.create.mockResolvedValue(criada);

    const res = await request(app)
      .post("/categories")
      .set("Authorization", `Bearer ${token(true)}`)
      .field("name", "Lanches")
      .attach("file", Buffer.from("imagem-falsa"), "lanches.jpg");

    expect(res.status).toBe(201);
    expect(res.body).toEqual(criada);
    expect(Category.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Lanches" })
    );
  });
});

describe("PUT /categories/:id", () => {
  it("atualiza a categoria sem imagem (201) — imagem é opcional no update", async () => {
    Category.findOne.mockResolvedValue(null);
    Category.update.mockResolvedValue([1]);

    const res = await request(app)
      .put("/categories/1")
      .set("Authorization", `Bearer ${token(true)}`)
      .field("name", "Lanches");

    expect(res.status).toBe(201);
    expect(Category.update).toHaveBeenCalled();
  });

  it("atualiza a categoria com imagem (201)", async () => {
    Category.findOne.mockResolvedValue(null);
    Category.update.mockResolvedValue([1]);

    const res = await request(app)
      .put("/categories/1")
      .set("Authorization", `Bearer ${token(true)}`)
      .field("name", "Lanches")
      .attach("file", Buffer.from("imagem-falsa"), "lanches.jpg");

    expect(res.status).toBe(201);
    expect(Category.update).toHaveBeenCalled();
  });
});

describe("GET /categories", () => {
  it("lista categorias (200)", async () => {
    const categorias = [{ id: 1, name: "Lanches" }];
    Category.findAll.mockResolvedValue(categorias);

    const res = await request(app)
      .get("/categories")
      .set("Authorization", `Bearer ${token()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(categorias);
  });
});
