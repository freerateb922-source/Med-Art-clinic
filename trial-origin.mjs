// Codespaces may translate the public Origin to its local tunnel destination.
// Require browser-controlled same-origin metadata and a non-simple header.
export function validTrialPost(headers, port, external) {
  return (
    headers["sec-fetch-site"] === "same-origin" &&
    headers["x-refresh"] !== undefined &&
    ["0", "1"].includes(headers["x-refresh"]) &&
    [
      external,
      ...["http", "https"].flatMap((s) =>
        ["localhost", "127.0.0.1"].map((h) => s + "://" + h + ":" + port),
      ),
    ].includes(headers.origin)
  );
}
