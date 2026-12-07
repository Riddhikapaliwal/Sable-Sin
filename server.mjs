import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, createReadStream, statSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import vm from "node:vm";
const base = dirname(fileURLToPath(import.meta.url)),
  root = resolve(base, "public");
const catalog = vm.runInNewContext(
  readFileSync(root + "/catalog.js", "utf8") + "\nproducts",
);
mkdirSync(base + "/data", { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || base + "/data/store.sqlite");
db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, data TEXT NOT NULL, price INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cart(user_id INTEGER REFERENCES users(id),product_id TEXT REFERENCES products(id),size TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 20),PRIMARY KEY(user_id,product_id,size));
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),address TEXT NOT NULL,total INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'placed_demo',created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(order_id INTEGER REFERENCES orders(id),product_id TEXT REFERENCES products(id),size TEXT,quantity INTEGER,price INTEGER,PRIMARY KEY(order_id,product_id,size));`);
for (const p of catalog)
  db.prepare(
    "INSERT INTO products VALUES(?,?,?) ON CONFLICT(id) DO NOTHING",
  ).run(p.id, JSON.stringify(p), p.price);
const hash = (x) => createHash("sha256").update(x).digest("hex");
function password(p, s = randomBytes(16).toString("hex")) {
  return s + ":" + scryptSync(p, s, 64).toString("hex");
}
function valid(p, h) {
  const [s] = h.split(":");
  return timingSafeEqual(Buffer.from(password(p, s)), Buffer.from(h));
}
function user(req) {
  const t = (req.headers.cookie || "").match(
    /(?:^|;\s*)of_session=([a-f0-9]+)/,
  )?.[1];
  return (
    t &&
    db
      .prepare(
        "SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=? AND expires>?",
      )
      .get(hash(t), Date.now())
  );
}
function session(res, id) {
  let t = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    hash(t),
    id,
    Date.now() + 7 * 86400000,
  );
  res.setHeader(
    "Set-Cookie",
    `of_session=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${process.env.SECURE_COOKIE === "1" ? "; Secure" : ""}`,
  );
}
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
async function body(req) {
  let a = "";
  for await (const b of req) {
    a += b;
    if (a.length > 20000) throw fail("Request too large", 413);
  }
  try {
    return JSON.parse(a || "{}");
  } catch {
    throw fail("Invalid JSON");
  }
}
const rows = (id) =>
  db
    .prepare(
      "SELECT c.product_id,c.size,c.quantity,p.price,p.data FROM cart c JOIN products p ON p.id=c.product_id WHERE user_id=?",
    )
    .all(id)
    .map(({ data, ...x }) => ({ ...x, name: JSON.parse(data).name }));
const json = (res, x, status = 200) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(x));
};
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".css": "text/css",
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost"),
      p = url.pathname,
      m = req.method;
    if (!p.startsWith("/api/")) {
      if (!["GET", "HEAD"].includes(m)) throw fail("Method not allowed", 405);
      let f = resolve(
        root,
        "." + decodeURIComponent(p === "/" ? "/index.html" : p),
      );
      if (!f.startsWith(root + sep)) throw fail("Not found", 404);
      let st;
      try {
        st = statSync(f);
      } catch {
        throw fail("Not found", 404);
      }
      if (!st.isFile()) throw fail("Not found", 404);
      res.writeHead(200, {
        "Content-Type": mime[extname(f)] || "application/octet-stream",
        "Content-Length": st.size,
        "X-Content-Type-Options": "nosniff",
      });
      if (m === "HEAD") res.end();
      else createReadStream(f).pipe(res);
      return;
    }
    if (
      !["GET", "HEAD"].includes(m) &&
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    )
      throw fail("Invalid origin", 403);
    if (p === "/api/products" && m === "GET")
      return json(
        res,
        db
          .prepare("SELECT data,price FROM products")
          .all()
          .map((x) => ({ ...JSON.parse(x.data), price: x.price })),
      );
    if (p === "/api/me" && m === "GET")
      return json(res, { user: user(req) || null });
    if (["/api/register", "/api/login"].includes(p) && m === "POST") {
      let b = await body(req),
        email = String(b.email || "")
          .trim()
          .toLowerCase(),
        pw = String(b.password || "");
      if (
        !/^\S+@\S+\.\S+$/.test(email) ||
        email.length > 254 ||
        pw.length < 8 ||
        pw.length > 128
      )
        throw fail("Enter a valid email and a password of 8–128 characters");
      let u;
      if (p.endsWith("register")) {
        let name = String(b.name || "").trim();
        if (!name || name.length > 80) throw fail("Enter your name");
        if (db.prepare("SELECT id FROM users WHERE email=?").get(email))
          throw fail("Email already registered", 409);
        let r = db
          .prepare("INSERT INTO users(email,name,password) VALUES(?,?,?)")
          .run(email, name, password(pw));
        u = { id: Number(r.lastInsertRowid), name, email };
      } else {
        let r = db.prepare("SELECT * FROM users WHERE email=?").get(email);
        if (!r || !valid(pw, r.password))
          throw fail("Invalid credentials", 401);
        u = { id: r.id, name: r.name, email: r.email };
      }
      session(res, u.id);
      return json(res, { user: u });
    }
    if (p === "/api/logout" && m === "POST") {
      let t = (req.headers.cookie || "").match(
        /(?:^|;\s*)of_session=([a-f0-9]+)/,
      )?.[1];
      if (t) db.prepare("DELETE FROM sessions WHERE token=?").run(hash(t));
      res.setHeader(
        "Set-Cookie",
        "of_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      );
      return json(res, { ok: true });
    }
    let u = user(req);
    if (!u) throw fail("Sign in first", 401);
    if (p === "/api/cart" && m === "GET") return json(res, rows(u.id));
    if (p === "/api/cart" && m === "POST") {
      let b = await body(req);
      if (
        !["S", "M", "L", "XL"].includes(b.size) ||
        !catalog.some((x) => x.id === b.product_id) ||
        !Number.isInteger(b.quantity) ||
        b.quantity < 0 ||
        b.quantity > 20
      )
        throw fail("Invalid cart item");
      if (!b.quantity)
        db.prepare(
          "DELETE FROM cart WHERE user_id=? AND product_id=? AND size=?",
        ).run(u.id, b.product_id, b.size);
      else
        db.prepare(
          "INSERT INTO cart VALUES(?,?,?,?) ON CONFLICT(user_id,product_id,size) DO UPDATE SET quantity=excluded.quantity",
        ).run(u.id, b.product_id, b.size, b.quantity);
      return json(res, rows(u.id));
    }
    if (p === "/api/orders" && m === "GET")
      return json(
        res,
        db
          .prepare(
            "SELECT id,total,status,created FROM orders WHERE user_id=? ORDER BY id DESC",
          )
          .all(u.id),
      );
    if (p === "/api/orders" && m === "POST") {
      let b = await body(req),
        address = String(b.address || "").trim();
      if (address.length < 10 || address.length > 500)
        throw fail("Enter a delivery address (10–500 characters)");
      db.exec("BEGIN IMMEDIATE");
      try {
        let items = rows(u.id);
        if (!items.length) throw fail("Bag is empty");
        let total = items.reduce((a, x) => a + x.quantity * x.price, 0);
        let id = Number(
          db
            .prepare("INSERT INTO orders(user_id,address,total) VALUES(?,?,?)")
            .run(u.id, address, total).lastInsertRowid,
        );
        for (let x of items)
          db.prepare("INSERT INTO order_items VALUES(?,?,?,?,?)").run(
            id,
            x.product_id,
            x.size,
            x.quantity,
            x.price,
          );
        db.prepare("DELETE FROM cart WHERE user_id=?").run(u.id);
        db.exec("COMMIT");
        return json(res, { id, total, status: "placed_demo" }, 201);
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    throw fail("Not found", 404);
  } catch (e) {
    if (!e.status) console.error(e);
    json(
      res,
      { error: e.status ? e.message : "Server error" },
      e.status || 500,
    );
  }
});
server.listen(Number(process.env.PORT || 3000), "127.0.0.1", () =>
  console.log(
    "Sable & Sin running at http://localhost:" + server.address().port,
  ),
);
