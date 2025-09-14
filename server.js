import http from "http";
import { readFileSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import crypto from "crypto"; // needed for randomUUID

// ---------- Setup ----------
const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_FILE = join(__dirname, "db.json");
const PORT = process.env.PORT || 5000;

// ---------- Tiny DB ----------
function readDB() {
  try {
    return JSON.parse(readFileSync(DB_FILE, "utf8"));
  } catch {
    const empty = { products: [], sales: [], transactions: [], customers: [] };
    writeFileSync(DB_FILE, JSON.stringify(empty, null, 2));
    return empty;
  }
}
function writeDB(data) {
  writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// ---------- Helpers ----------
function send(res, obj, code = 200) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(obj));
}
async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString());
}

// ---------- Request Handler ----------
async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const method = req.method;

  // ---- CORS pre-flight ----
  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  // ---- PRODUCTS ----
  if (url.pathname === "/api/products" && method === "GET") {
    const db = readDB();
    return send(res, db.products);
  }

  if (url.pathname === "/api/products" && method === "POST") {
    const db = readDB();
    const product = { id: crypto.randomUUID(), ...(await body(req)) };
    db.products.push(product);
    writeDB(db);
    return send(res, product, 201);
  }

  if (url.pathname.startsWith("/api/products/") && method === "DELETE") {
    const id = url.pathname.split("/")[3];
    const db = readDB();
    db.products = db.products.filter((p) => p.id !== id);
    writeDB(db);
    return send(res, {}, 204);
  }

  // ---- SALES ----
  if (url.pathname === "/api/sales" && method === "GET") {
    const db = readDB();
    return send(res, db.sales.slice(-50));
  }

  if (url.pathname === "/api/sales" && method === "POST") {
    const db = readDB();
    const sale = {
      id: crypto.randomUUID(),
      ...(await body(req)),
      date: new Date().toISOString(),
    };
    db.sales.push(sale);

    for (const item of sale.items || []) {
      const p = db.products.find((pr) => pr.id === item.productId);
      if (p) p.quantity -= item.qty;
    }

    writeDB(db);
    return send(res, sale, 201);
  }

  // ---- CUSTOMERS ----
  if (url.pathname === "/api/customers" && method === "GET") {
    const db = readDB();
    return send(res, db.customers || []);
  }

  if (url.pathname === "/api/customers" && method === "POST") {
    const db = readDB();
    const cust = { id: crypto.randomUUID(), ...(await body(req)) };
    db.customers = db.customers || [];
    db.customers.push(cust);
    writeDB(db);
    return send(res, cust, 201);
  }

  // ---- REPORTS ----
  if (url.pathname === "/api/reports/low-stock" && method === "GET") {
    const db = readDB();
    return send(res, db.products.filter((p) => p.quantity < 5));
  }

  if (url.pathname === "/api/reports/ytd" && method === "GET") {
    const db = readDB();
    const ytd = db.sales.reduce((t, s) => t + s.total, 0);
    return send(res, { total: ytd, currency: "USD" });
  }

  if (url.pathname === "/api/reports/monthly" && method === "GET") {
    const db = readDB();
    const month = new Date().getMonth();
    const monthly = db.sales
      .filter((s) => new Date(s.date).getMonth() === month)
      .reduce((t, s) => t + s.total, 0);
    return send(res, { total: monthly, currency: "USD" });
  }

  if (url.pathname === "/api/reports/yearly" && method === "GET") {
    const db = readDB();
    const yr = new Date().getFullYear();
    const yrSales = Array(12).fill(0);
    db.sales.forEach((s) => {
      const d = new Date(s.date);
      if (d.getFullYear() === yr) yrSales[d.getMonth()] += s.total;
    });
    return send(res, yrSales);
  }

  // ---- 404 ----
  send(res, { message: "Not found" }, 404);
}

// ---------- Start Server ----------
http.createServer(handler).listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});
