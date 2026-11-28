const DAY_MS = 24 * 60 * 60 * 1000;
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function buildMonthlySeries(readings, startDate, endDate) {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  const rangeDays = Math.round((end - start) / DAY_MS) + 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || rangeDays < 1) {
    throw new RangeError("A valid report date range is required.");
  }

  const byDate = new Map();
  for (const reading of readings) {
    const date = String(reading.date).slice(0, 10);
    const values = byDate.get(date) ?? [];
    values.push(Number(reading.value));
    byDate.set(date, values);
  }

  return [...byDate.entries()]
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([date, values]) => {
      const timestamp = Date.parse(`${date}T00:00:00.000Z`);
      const average = values.reduce((sum, value) => sum + value, 0) / values.length;
      const x = rangeDays === 1 ? 50 : ((timestamp - start) / DAY_MS / (rangeDays - 1)) * 100;
      const y = 100 - ((average - 40) / (600 - 40)) * 100;

      return {
        id: date,
        label: String(new Date(timestamp).getUTCDate()),
        title: dateFormatter.format(new Date(timestamp)),
        value: Math.round(average * 10) / 10,
        x: Math.min(100, Math.max(0, x)),
        y: Math.min(100, Math.max(0, y)),
      };
    });
}
