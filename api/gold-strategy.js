/**
 * Gold strategy scan — Coinbase PAXG H1
 */
async function paxgH1() {
  var r = await fetch(
    "https://api.exchange.coinbase.com/products/PAXG-USD/candles?granularity=3600",
    { headers: { Accept: "application/json", "User-Agent": "ApexEdge/1.1" } }
  );
  if (!r.ok) throw new Error("candles " + r.status);
  var rows = await r.json();
  return rows
    .map(function (row) {
      return { t: Number(row[0]), c: Number(row[4]), h: Number(row[2]), l: Number(row[1]) };
    })
    .filter(function (x) { return x.t && x.c; })
    .sort(function (a, b) { return a.t - b.t; });
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    var bars = await paxgH1();
    var last = bars[bars.length - 1];
    var prev = bars[bars.length - 2] || last;
    var dir = last.c >= prev.c ? "BUY" : "SELL";
    var change = ((last.c - prev.c) / prev.c) * 100;
    return res.status(200).json({
      ok: true,
      symbol: "XAUUSD",
      direction: dir,
      price: last.c,
      changePct: change,
      reason: "H1 momentum vs prior bar (PAXG proxy)",
      source: "coinbase:PAXG-USD",
      at: new Date().toISOString()
    });
  } catch (e) {
    return res.status(502).json({ ok: false, error: e.message || "gold strategy failed" });
  }
};
