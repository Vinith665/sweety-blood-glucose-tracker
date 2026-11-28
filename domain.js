export const SLOTS = {
  morning: "Morning (fasting)",
  after_breakfast: "After breakfast",
  after_lunch: "After lunch",
  after_dinner: "After dinner",
};

export function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return false;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
}

function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function validateReadingInput({ date, slot, value }) {
  if (!value && value !== 0) return "Please enter a glucose value.";
  const parsedValue = Number(value);
  if (!Number.isInteger(parsedValue) || parsedValue < 40 || parsedValue > 600) {
    return "Value must be between 40 and 600 mg/dl.";
  }
  if (!Object.hasOwn(SLOTS, slot)) return "Please choose a valid time slot.";
  if (!isValidDate(date)) return "Please choose a valid date.";
  if (date > todayLocal()) return "Date cannot be in the future.";
  return null;
}

export function getReportRange(type, selectedDate) {
  if (!isValidDate(selectedDate)) throw new Error("Invalid report date.");
  const date = new Date(`${selectedDate}T00:00:00.000Z`);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const format = (yearValue, monthValue, dayValue) =>
    `${yearValue}-${String(monthValue + 1).padStart(2, "0")}-${String(dayValue).padStart(2, "0")}`;

  if (type === "daily") return { start: selectedDate, end: selectedDate };
  if (type === "mtd") return { start: format(year, month, 1), end: selectedDate };
  if (type === "monthly") {
    const previousMonth = new Date(Date.UTC(year, month - 1, 1));
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      start: format(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth(), 1),
      end: format(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth(), lastDay),
    };
  }
  throw new Error("Invalid report type.");
}

export function summarizeReadings(readings) {
  if (readings.length === 0) {
    return { highest: null, lowest: null, average: null, count: 0 };
  }
  const values = readings.map((reading) => Number(reading.value));
  return {
    highest: Math.max(...values),
    lowest: Math.min(...values),
    average: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
    count: values.length,
  };
}
