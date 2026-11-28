import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";
import { getReportRange, isValidDate, SLOTS, summarizeReadings, validateReadingInput } from "./domain.js";
import { requireAuth } from "./auth.js";

if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required.");

const app = express();
const port = Number(process.env.PORT ?? 4000);
app.use(cors());
app.use(express.json());

function createToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

app.post("/api/auth/register", async (req, res, next) => {
  const { name, email, password } = req.body ?? {};
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (typeof name !== "string" || name.trim().length < 2) {
    return res.status(400).json({ error: "Please enter your name (at least 2 characters)." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Your password must be at least 8 characters." });
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email",
      [name.trim(), normalizedEmail, passwordHash],
    );
    const user = rows[0];
    return res.status(201).json({ token: createToken(user.id), user });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    return next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Please enter your email and password." });
  }
  try {
    const { rows } = await pool.query(
      "SELECT id, name, email, password_hash FROM users WHERE email = $1",
      [email.trim().toLowerCase()],
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: "That email and password don't match." });
    }
    return res.json({
      token: createToken(user.id),
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/auth/me", requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT id, name, email FROM users WHERE id = $1", [req.userId]);
    if (!rows[0]) return res.status(401).json({ error: "Your account could not be found. Please log in again." });
    return res.json({ user: rows[0] });
  } catch (error) {
    return next(error);
  }
});

app.get("/api/readings", requireAuth, async (req, res, next) => {
  const date = req.query.date;
  if (typeof date !== "string" || !isValidDate(date)) {
    return res.status(400).json({ error: "Please choose a valid date." });
  }
  try {
    const { rows } = await pool.query(
      "SELECT id, reading_date AS date, slot, value FROM readings WHERE user_id = $1 AND reading_date = $2 ORDER BY array_position(ARRAY['morning','after_breakfast','after_lunch','after_dinner'], slot)",
      [req.userId, date],
    );
    return res.json({ readings: rows });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/readings", requireAuth, async (req, res, next) => {
  const { date, slot, value } = req.body ?? {};
  const validationError = validateReadingInput({ date, slot, value });
  if (validationError) return res.status(400).json({ error: validationError });

  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`${req.userId}:${date}`]);
    const { rows: existing } = await client.query(
      "SELECT slot FROM readings WHERE user_id = $1 AND reading_date = $2",
      [req.userId, date],
    );
    if (existing.some((reading) => reading.slot === slot)) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(409).json({ error: `You already have an ${SLOTS[slot]} reading for this date.` });
    }
    if (existing.length >= 4) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(409).json({ error: "You can add only 4 readings per day." });
    }
    const { rows } = await client.query(
      "INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4) RETURNING id, reading_date AS date, slot, value",
      [req.userId, date, slot, Number(value)],
    );
    await client.query("COMMIT");
    transactionStarted = false;
    return res.status(201).json({ reading: rows[0] });
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Could not roll back reading transaction:", rollbackError);
      }
    }
    if (error.code === "23505") {
      return res.status(409).json({ error: `You already have an ${SLOTS[slot]} reading for this date.` });
    }
    return next(error);
  } finally {
    client?.release();
  }
});

app.put("/api/readings/:id", requireAuth, async (req, res, next) => {
  const { date, slot, value } = req.body ?? {};
  const validationError = validateReadingInput({ date, slot, value });
  if (validationError) return res.status(400).json({ error: validationError });
  try {
    let client;
    let transactionStarted = false;
    try {
      client = await pool.connect();
      await client.query("BEGIN");
      transactionStarted = true;
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`${req.userId}:${date}`]);
      const { rows: existing } = await client.query(
        "SELECT id, slot FROM readings WHERE user_id = $1 AND reading_date = $2 AND id <> $3",
        [req.userId, date, req.params.id],
      );
      if (existing.some((reading) => reading.slot === slot)) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({ error: `You already have an ${SLOTS[slot]} reading for this date.` });
      }
      if (existing.length >= 4) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({ error: "You can add only 4 readings per day." });
      }
      const { rows } = await client.query(
        "UPDATE readings SET reading_date = $1, slot = $2, value = $3 WHERE id = $4 AND user_id = $5 RETURNING id, reading_date AS date, slot, value",
        [date, slot, Number(value), req.params.id, req.userId],
      );
      if (!rows[0]) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(404).json({ error: "Reading not found." });
      }
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({ reading: rows[0] });
    } catch (error) {
      if (client && transactionStarted) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Could not roll back reading transaction:", rollbackError);
        }
      }
      if (error.code === "23505") {
        return res.status(409).json({ error: `You already have an ${SLOTS[slot]} reading for this date.` });
      }
      throw error;
    } finally {
      client?.release();
    }
  } catch (error) {
    return next(error);
  }
});

app.delete("/api/readings/:id", requireAuth, async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      "DELETE FROM readings WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!rowCount) return res.status(404).json({ error: "Reading not found." });
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

app.get("/api/reports", requireAuth, async (req, res, next) => {
  const { type, date } = req.query;
  if (typeof date !== "string" || !isValidDate(date)) {
    return res.status(400).json({ error: "Please choose a valid date." });
  }
  let range;
  try {
    range = getReportRange(type, date);
  } catch {
    return res.status(400).json({ error: "Please choose a valid report." });
  }
  try {
    const { rows } = await pool.query(
      "SELECT id, reading_date AS date, slot, value FROM readings WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3 ORDER BY reading_date, array_position(ARRAY['morning','after_breakfast','after_lunch','after_dinner'], slot)",
      [req.userId, range.start, range.end],
    );
    return res.json({
      range,
      summary: summarizeReadings(rows),
      readings: rows,
    });
  } catch (error) {
    return next(error);
  }
});

const distPath = fileURLToPath(new URL("../dist", import.meta.url));
app.use("/api", (_req, res) => res.status(404).json({ error: "Not found." }));
app.use(express.static(distPath));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  return res.sendFile(path.join(distPath, "index.html"), (error) => error && next(error));
});

app.use((error, req, res, _next) => {
  console.error(error);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
});

app.listen(port, () => console.log(`Sweety API listening on http://localhost:${port}`));
