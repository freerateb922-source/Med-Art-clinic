export const validDay = (s: unknown): s is string =>
  typeof s === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(s) &&
  !isNaN(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
export const plus = (s: string, d: number) =>
  new Date(Date.parse(s) + d * 86400000).toISOString().slice(0, 10);
export const weekDay = (s: string) => new Date(s).getUTCDay();
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
export const minute = (s: string) =>
  Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export const available = (status: string) =>
  !["cancelled", "absent"].includes(status);
export const statuses = [
  "booked",
  "confirmed",
  "arrived",
  "progress",
  "completed",
  "cancelled",
  "absent",
];
