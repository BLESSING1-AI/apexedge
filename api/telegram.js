/**
 * ApexEdge Telegram Notifier
 *
 * Set these environment variables on Vercel:
 *   TELEGRAM_BOT_TOKEN
 *   TELEGRAM_CHAT_ID
 */

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const message = body.message;
    if (!message) return res.status(400).json({ error: "Missing message" });

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;

    if (!token || !chatId) {
      return res.status(503).json({
        ok: false,
        error: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set",
        message: "Telegram alerts are optional. Add the bot token and chat id in Vercel to enable them."
      });
    }

    const url = "https://api.telegram.org/bot" + token + "/sendMessage";
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: "HTML"
      })
    });

    const data = await r.json();
    if (!data.ok) throw new Error(data.description || "Telegram error");

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || "Telegram failed" });
  }
};
