import bcrypt from "bcryptjs";
import { pool } from "./db.js";

const demoEmail = "demo@sweety.local";
const demoPassword = process.env.DEMO_PASSWORD;

if (typeof demoPassword !== "string" || demoPassword.length < 8) {
  throw new Error("Set DEMO_PASSWORD to at least 8 characters before seeding.");
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const today = new Date();
today.setHours(12, 0, 0, 0);

function daysAgo(days) {
  const date = new Date(today);
  date.setDate(date.getDate() - days);
  return formatLocalDate(date);
}

function previousMonthDate(day) {
  const lastDay = new Date(today.getFullYear(), today.getMonth(), 0);
  const date = new Date(lastDay.getFullYear(), lastDay.getMonth(), Math.min(day, lastDay.getDate()), 12);
  return formatLocalDate(date);
}

const sampleReadings = [
  { date: previousMonthDate(4), slot: "morning", value: 109 },
  { date: previousMonthDate(12), slot: "after_breakfast", value: 142 },
  { date: previousMonthDate(20), slot: "after_lunch", value: 126 },
  { date: daysAgo(3), slot: "morning", value: 105 },
  { date: daysAgo(1), slot: "morning", value: 112 },
  { date: daysAgo(1), slot: "after_lunch", value: 133 },
  { date: formatLocalDate(today), slot: "morning", value: 108 },
  { date: formatLocalDate(today), slot: "after_breakfast", value: 137 },
  { date: formatLocalDate(today), slot: "after_lunch", value: 121 },
  { date: formatLocalDate(today), slot: "after_dinner", value: 115 },
];

const client = await pool.connect();
let transactionStarted = false;

try {
  await client.query("BEGIN");
  transactionStarted = true;

  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const { rows } = await client.query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE
     SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
     RETURNING id`,
    ["Sweety Demo", demoEmail, passwordHash],
  );
  const userId = rows[0].id;

  for (const reading of sampleReadings) {
    await client.query(
      `INSERT INTO readings (user_id, reading_date, slot, value)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, reading_date, slot)
       DO UPDATE SET value = EXCLUDED.value`,
      [userId, reading.date, reading.slot, reading.value],
    );
  }

  await client.query("COMMIT");
  transactionStarted = false;
  console.log(`Demo account and ${sampleReadings.length} sample readings are ready.`);
  console.log(`Sign in as ${demoEmail} using DEMO_PASSWORD from .env.`);
} catch (error) {
  if (transactionStarted) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Could not roll back demo seed transaction:", rollbackError);
    }
  }
  console.error("Could not seed demo data:", error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
