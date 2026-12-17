export const fields = [
  "gender",
  "nationality",
  "email",
  "city",
  "address",
  "source",
  "preferred",
  "emergency",
];
export const personal = [
  "first",
  "last",
  "arabic",
  "gender",
  "dob",
  "nationality",
  "document",
];
export const contact = [
  "mobile",
  "email",
  "city",
  "address",
  "preferred",
  "emergency",
];
export const reported = ["reason", "history", "allergies"];
export const core = ["first", "last", "dob", "mobile"];
export const options: Record<string, string[]> = {
  gender: ["female", "male", "undisclosed"],
  preferred: ["en", "ar", "other"],
};
export function digits(s: string) {
  return s
    .normalize("NFKC")
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16));
}
export function phone(s: string) {
  return digits(s)
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+")
    .replace(/^05/, "+9715")
    .replace(/^971/, "+971");
}
export const fileNumber = (n: number) => "MA-P-" + String(n).padStart(6, "0");
