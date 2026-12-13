export function getDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// The day is shifted through the calendar fields instead of adding 24 hours,
// because a day with a daylight saving time switch is 23 or 25 hours long.
export function addDays(dayStart: Date, days: number): Date {
  return new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + days);
}
