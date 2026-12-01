const millisecondsPerDay = 24 * 60 * 60 * 1000;

export const menuFreshnessDays = 120;

export const monthNumber = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

export function isSeriesStale(latestMonth, expectedLagMonths, now = new Date()) {
  const currentMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  return latestMonth != null && currentMonth - monthNumber(latestMonth) > expectedLagMonths + 1;
}

export function isMenuStale(snapshotDate, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return today - Date.parse(snapshotDate) > menuFreshnessDays * millisecondsPerDay;
}
