require("dotenv").config();
const express = require("express");
const path = require("path");
const bodyParser = require("body-parser");
const cors = require("cors");

const { db, run, get, all } = require("./db");
const {
  hashPassword,
  comparePassword,
  signToken,
  authMiddleware,
  adminOnly,
} = require("./helpers");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, "public")));

// ---------- DB SETUP ----------
async function createTables() {
  await run(`CREATE TABLE IF NOT EXISTS cities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL
  )`);

  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','customer')),
    city_id INTEGER
  )`);

  await run(`CREATE TABLE IF NOT EXISTS cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model TEXT NOT NULL,
    brand TEXT NOT NULL,
    price_per_day REAL NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('available','unavailable')),
    city_id INTEGER NOT NULL
  )`);

  await run(`CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    total_price REAL NOT NULL,
    city_id INTEGER NOT NULL
  )`);

  console.log("Database tables ensured");
}

async function seedInitial() {
  // seed cities
  const city = await get("SELECT * FROM cities LIMIT 1");
  if (!city) {
    await run(
      `INSERT INTO cities (name) VALUES ('Bengaluru'), ('Mumbai'), ('Delhi')`
    );
    console.log("Cities seeded");
  }

  // seed cars
  const car = await get("SELECT * FROM cars LIMIT 1");
  if (!car) {
    await run(
      `INSERT INTO cars (model, brand, price_per_day, status, city_id) VALUES
      ('Swift Dzire','Maruti',2000,'available',1),
      ('i20 Sportz','Hyundai',1800,'available',1),
      ('Honda City','Honda',3000,'available',2)`
    );
    console.log("Cars seeded");
  }

  // seed default admin
  const admin = await get("SELECT * FROM users WHERE role='admin' LIMIT 1");
  if (!admin) {
    const hashed = await hashPassword("admin123");
    await run(
      `INSERT INTO users (name,email,password,role,city_id) VALUES (?,?,?,?,?)`,
      ["Admin", "admin@example.com", hashed, "admin", null]
    );
    console.log("Default admin -> email: admin@example.com / password: admin123");
  }
}

createTables().then(seedInitial).catch(console.error);

// ---------- AUTH ----------
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, city_id = null } = req.body;
  try {
    const hashed = await hashPassword(password);
    const result = await run(
      `INSERT INTO users (name,email,password,role,city_id)
       VALUES (?,?,?,?,?)`,
      [name, email, hashed, "customer", city_id]
    );
    const user = await get(
      `SELECT id,name,email,role,city_id FROM users WHERE id=?`,
      [result.id]
    );
    const token = signToken(user);
    res.json({ user, token });
  } catch (err) {
    res.status(400).json({ error: "Email already exists" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const user = await get(`SELECT * FROM users WHERE email=?`, [
    req.body.email,
  ]);
  if (!user) return res.status(400).json({ error: "Invalid login" });

  const ok = await comparePassword(req.body.password, user.password);
  if (!ok) return res.status(400).json({ error: "Invalid login" });

  const token = signToken(user);
  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      city_id: user.city_id,
    },
    token,
  });
});

// ---------- CITIES ----------
app.get("/api/cities", async (_req, res) => {
  const rows = await all("SELECT * FROM cities");
  res.json(rows);
});

// ---------- CUSTOMER CARS ----------
app.get("/api/cars", async (req, res) => {
  const { city_id } = req.query;
  const rows = await all(
    `SELECT * FROM cars WHERE city_id=? AND status='available'`,
    [city_id]
  );
  res.json(rows);
});

// ---------- BOOKINGS ----------
app.post("/api/bookings", authMiddleware, async (req, res) => {
  const { car_id, start_date, end_date } = req.body;

  const car = await get(`SELECT * FROM cars WHERE id=?`, [car_id]);
  if (!car) return res.status(400).json({ error: "Car not found" });

  const start = new Date(start_date);
  const end = new Date(end_date);
  const days = (end - start) / (1000 * 60 * 60 * 24);
  if (days <= 0) {
    return res.status(400).json({ error: "End date must be after start date" });
  }
  const total_price = days * car.price_per_day;

  const result = await run(
    `INSERT INTO bookings (car_id,customer_id,start_date,end_date,total_price,city_id)
     VALUES (?,?,?,?,?,?)`,
    [car_id, req.user.id, start_date, end_date, total_price, car.city_id]
  );

  const booking = await get(`SELECT * FROM bookings WHERE id=?`, [result.id]);
  res.json({ message: "Booking confirmed", booking });
});

// Customer: view own history
// Admin: view all bookings
app.get("/api/bookings", authMiddleware, async (req, res) => {
  const { city_id } = req.query;

  if (req.user.role === "customer") {
    const rows = await all(
      `SELECT b.*, c.model, c.brand
       FROM bookings b
       JOIN cars c ON b.car_id = c.id
       WHERE b.customer_id=?
       ORDER BY b.start_date DESC`,
      [req.user.id]
    );
    return res.json(rows);
  }

  // admin
  let sql = `SELECT b.*, c.model, c.brand, ct.name as city_name
             FROM bookings b
             JOIN cars c ON b.car_id = c.id
             JOIN cities ct ON b.city_id = ct.id`;
  const params = [];
  if (city_id) {
    sql += " WHERE b.city_id=?";
    params.push(city_id);
  }
  sql += " ORDER BY b.start_date DESC";

  const rows = await all(sql, params);
  res.json(rows);
});

// ---------- ADMIN: CARS MANAGEMENT ----------
app.get("/api/admin/cars", authMiddleware, adminOnly, async (req, res) => {
  const { city_id } = req.query;
  let sql = `SELECT cars.*, cities.name as city_name
             FROM cars JOIN cities ON cars.city_id = cities.id`;
  const params = [];
  if (city_id) {
    sql += " WHERE cars.city_id=?";
    params.push(city_id);
  }
  const rows = await all(sql, params);
  res.json(rows);
});

app.post("/api/admin/cars", authMiddleware, adminOnly, async (req, res) => {
  const { model, brand, price_per_day, status, city_id } = req.body;
  await run(
    `INSERT INTO cars (model,brand,price_per_day,status,city_id)
     VALUES (?,?,?,?,?)`,
    [model, brand, price_per_day, status, city_id]
  );
  res.json({ message: "Car added" });
});

app.patch(
  "/api/admin/cars/:id/status",
  authMiddleware,
  adminOnly,
  async (req, res) => {
    const { status } = req.body;
    await run(`UPDATE cars SET status=? WHERE id=?`, [
      status,
      req.params.id,
    ]);
    res.json({ message: "Status updated" });
  }
);

app.listen(PORT, () =>
  console.log(`Server running on http://localhost:${PORT}`)
);
