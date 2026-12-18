// Optional sidecar for an already-running private trial. Keeps the in-memory data intact.
import { createServer, request } from "node:http";
import { validTrialPost } from "./trial-origin.mjs";
const name = process.env.CODESPACE_NAME;
if (process.env.CODESPACES !== "true" || !name || !/^[a-z0-9-]+$/.test(name))
  throw Error("Codespaces only");
const host = (p) => name + "-" + p + ".app.github.dev";
const origin = "https://" + host(4174);
createServer((req, res) => {
  const h = req.headers;
  const deny = () => {
    res.writeHead(403);
    res.end();
  };
  if (
    ![host(4174), "localhost:4174", "127.0.0.1:4174"].includes(h.host) ||
    !/^\/(?!\/)/.test(req.url)
  )
    return deny();
  if (req.method === "POST") {
    if (!validTrialPost(h, 4174, origin)) return deny();
  } else if (req.method !== "GET") return deny();
  if (req.url === "/trial-check") {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    );
    if (req.method === "POST") {
      res.end(
        h.origin === origin ? "Direct origin OK" : "Translated origin OK",
      );
      return;
    }
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<!doctype html><title>Med Art trial check</title><p>Checking private route</p><script src="/trial-check.js"></script>',
    );
    return;
  }
  if (req.url === "/trial-check.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(
      `fetch('/trial-check',{method:'POST',headers:{'Content-Type':'application/json','X-Refresh':'0'},body:'{}'}).then(r=>r.ok?r.text():'Request rejected').then(t=>document.querySelector('p').textContent=t)`,
    );
    return;
  }
  const headers = { host: host(4173), origin: "https://" + host(4173) };
  for (const k of ["content-type", "x-refresh", "x-csrf", "accept"])
    if (h[k] !== undefined) headers[k] = h[k];
  const session = h.cookie
    ?.split(/;\s*/)
    .find((v) => /^__Host-ma=[0-9a-f]{64}$/.test(v));
  if (session) headers.cookie = session;
  const backend = request(
    {
      hostname: "127.0.0.1",
      port: 4173,
      path: req.url,
      method: req.method,
      headers,
    },
    (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    },
  );
  backend.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(backend);
}).listen(4174, "127.0.0.1", () => console.log(origin));
