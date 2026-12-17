export const defaults = {
  nameEn: "Med Art Clinics",
  nameAr: "ميد آرت كلينيكس",
  branchEn: "Main Branch",
  branchAr: "الفرع الرئيسي",
  phone: "",
  email: "",
  address: "",
  size: 100,
  offset: 0,
  contrast: true,
  primary: "#145c43",
  secondary: "#287d5b",
  paper: "#f8f8f4",
  surface: "#35423c",
  welcomeEn: "Here’s what’s happening at the clinic today.",
  welcomeAr: "إليك آخر مستجدات العيادة اليوم.",
  refresh: 12,
  language: "en",
  theme: "light",
  order: [
    "total",
    "appointments",
    "confirmed",
    "arrived",
    "waiting",
    "progress",
    "completed",
    "cancelled",
    "absent",
    "followup",
  ],
};
export type Pref = typeof defaults;
export type Snapshot = { config: Pref; revision: number; custom: boolean };
export const empty: Snapshot = { config: defaults, revision: 0, custom: false };
export function valid(x: any): x is Pref {
  if (!x || Object.keys(x).length !== Object.keys(defaults).length)
    return false;
  for (const [k, v] of Object.entries(defaults)) {
    if (!Object.hasOwn(x, k) || typeof x[k] !== typeof v) return false;
    if (
      typeof v === "string" &&
      (x[k].length > 160 || (v && !x[k].trim()) || /[\u0000-\u001f]/.test(x[k]))
    )
      return false;
  }
  const range = (n: number, a: number, b: number) =>
    Number.isInteger(n) && n >= a && n <= b;
  return (
    range(x.size, 50, 115) &&
    range(x.offset, -15, 15) &&
    range(x.refresh, 5, 120) &&
    ["en", "ar"].includes(x.language) &&
    ["light", "dark"].includes(x.theme) &&
    ["primary", "secondary", "paper", "surface"].every((k) =>
      /^#[a-f0-9]{6}$/i.test(x[k]),
    ) &&
    [x.branchEn, x.branchAr].every((s) => s.length <= 32) &&
    (!x.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)) &&
    Array.isArray(x.order) &&
    x.order.length === defaults.order.length &&
    defaults.order.every((k) => x.order.includes(k))
  );
}
