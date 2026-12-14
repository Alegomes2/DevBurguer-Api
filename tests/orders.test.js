import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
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

vi.mock("../src/app/models/Product.js", () => ({
  default: {
    findAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("../src/app/models/Order.js", () => ({
  default: {
    findAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("../src/app/models/OrderItem.js", () => ({
  default: {
    bulkCreate: vi.fn(),
  },
}));

import app from "../src/app.js";
import User from "../src/app/models/User.js";
import Product from "../src/app/models/Product.js";
import Order from "../src/app/models/Order.js";
import OrderItem from "../src/app/models/OrderItem.js";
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

const usuario = { id: "user-uuid-1", name: "Alexandre", admin: false };

describe("POST /orders", () => {
  it("exige autenticação (401)", async () => {
    const res = await request(app)
      .post("/orders")
      .send({ products: [{ id: 1, quantity: 2 }] });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Token not provided" });
  });

  it("rejeita payload sem produtos (400)", async () => {
    const res = await request(app)
      .post("/orders")
      .set("Authorization", `Bearer ${token()}`)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("error");
    expect(User.findByPk).not.toHaveBeenCalled();
  });

  it("retorna 404 quando o usuário do token não existe", async () => {
    User.findByPk.mockResolvedValue(null);

    const res = await request(app)
      .post("/orders")
      .set("Authorization", `Bearer ${token()}`)
      .send({ products: [{ id: 1, quantity: 2 }] });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "User not found" });
    expect(Order.create).not.toHaveBeenCalled();
  });

  it("cria o pedido com status 'Pedido Realizado' (201)", async () => {
    User.findByPk.mockResolvedValue(usuario);
    Product.findAll.mockResolvedValue([
      {
        id: 1,
        name: "Cheeseburger",
        price: "25.90",
        category: { name: "Lanches" },
        url: "http://localhost:3001/product-file/burger.jpg",
      },
    ]);
    Order.create.mockResolvedValue({ id: 10, status: "Pedido Realizado" });
    OrderItem.bulkCreate.mockResolvedValue([]);

    const res = await request(app)
      .post("/orders")
      .set("Authorization", `Bearer ${token()}`)
      .send({ products: [{ id: 1, quantity: 2 }] });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("Pedido Realizado");
    expect(res.body.user).toEqual({ id: "user-uuid-1", name: "Alexandre" });
    expect(res.body.products).toEqual([
      expect.objectContaining({
        id: 1,
        name: "Cheeseburger",
        category: "Lanches",
        quantity: 2,
      }),
    ]);
    expect(Order.create).toHaveBeenCalledWith({
      user_id: "user-uuid-1",
      status: "Pedido Realizado",
    });
    expect(OrderItem.bulkCreate).toHaveBeenCalledWith([
      { order_id: 10, product_id: 1, quantity: 2 },
    ]);
  });
});

describe("PUT /orders/:id", () => {
  it("rejeita usuário que não é admin (401)", async () => {
    User.findByPk.mockResolvedValue({ ...usuario, admin: false });

    const res = await request(app)
      .put("/orders/10")
      .set("Authorization", `Bearer ${token(false)}`)
      .send({ status: "Pedido em preparo" });

    expect(res.status).toBe(401);
    expect(Order.update).not.toHaveBeenCalled();
  });

  it("atualiza o status como admin (200)", async () => {
    User.findByPk.mockResolvedValue({ ...usuario, admin: true });
    Order.update.mockResolvedValue([1]);

    const res = await request(app)
      .put("/orders/10")
      .set("Authorization", `Bearer ${token(true)}`)
      .send({ status: "Pedido em preparo" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Status updated successfully" });
    expect(Order.update).toHaveBeenCalledWith(
      { status: "Pedido em preparo" },
      { where: { id: "10" } }
    );
  });
});

describe("GET /orders", () => {
  it("lista pedidos (200)", async () => {
    const pedidos = [
      { id: 10, status: "Pedido Realizado", user: { id: "user-uuid-1", name: "Alexandre" } },
    ];
    Order.findAll.mockResolvedValue(pedidos);

    const res = await request(app)
      .get("/orders")
      .set("Authorization", `Bearer ${token()}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(pedidos);
  });
});
