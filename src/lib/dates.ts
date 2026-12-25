const DAYS = "日月火水木金土";
const pad = (n: number) => String(n).padStart(2, "0");

/** Date を、その場所の時刻で YYYY-MM-DD にする */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

export const addDays = (date: string, n: number) =>
  new Date(utc(date).getTime() + n * 86400_000).toISOString().slice(0, 10);
export const dayOfWeek = (date: string) => utc(date).getUTCDay();
/** 2026-03-17 → 3/17（火） */
export const shortDate = (date: string) =>
  `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}（${DAYS[dayOfWeek(date)]}）`;
export const longDate = (date: string) =>
  `${date.slice(0, 4)}年${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日（${DAYS[dayOfWeek(date)]}）`;
export const timeRange = (start: string, end: string) => `${start.slice(0, 5)}〜${end.slice(0, 5)}`;

export function ageOn(birth: string, today: string): number {
  return Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);
}
