/**
 * Proxy serverless Vercel untuk Google Apps Script.
 *
 * Frontend memanggil /api/gas (same-origin, tanpa CORS/sandbox).
 * Fungsi ini meneruskan ke GAS /exec dari sisi server lalu membalas JSON.
 *
 * Environment variables:
 *   GAS_EXEC_URL   = URL Web App Apps Script yang berakhiran /exec
 *   GAS_API_SECRET = opsional, harus sama dengan Script Property API_SECRET
 */

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Metode tidak diizinkan." });
    return;
  }

  const execUrl = process.env.GAS_EXEC_URL;
  const secret = process.env.GAS_API_SECRET || "";
  if (!execUrl) {
    res.status(500).json({ ok: false, error: "GAS_EXEC_URL belum diset di environment." });
    return;
  }

  let body = req.body;
  try {
    if (typeof body === "string") body = JSON.parse(body || "{}");
  } catch (_) {
    body = {};
  }
  if (!body || typeof body !== "object") body = {};

  const action = String(body.action || "");
  const payload = body.payload && typeof body.payload === "object" ? body.payload : {};
  if (!action) {
    res.status(400).json({ ok: false, error: "Aksi tidak valid." });
    return;
  }

  try {
    const form = new URLSearchParams();
    form.set("action", action);
    form.set("payload", JSON.stringify(payload));
    form.set("mode", "json");
    if (secret) form.set("secret", secret);

    const upstream = await fetch(execUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      redirect: "follow"
    });

    let text = await upstream.text();
    text = text.replace(/^\)\]\}'\s*/, "");

    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { ok: false, error: "Respons backend tidak valid." };
    }
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({
      ok: false,
      error: "Gagal menghubungi backend: " + String((e && e.message) || e)
    });
  }
}
