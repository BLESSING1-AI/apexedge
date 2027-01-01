/**
 * Single Hobby-plan serverless entry for every /api/* route.
 * Handlers live in lib/handlers so they are not counted as extra functions.
 */
var ROUTES = {
  "aether-scan": require("../lib/handlers/aether-scan"),
  calendar: require("../lib/handlers/calendar"),
  "chart-analysis": require("../lib/handlers/chart-analysis"),
  ohlc: require("../lib/handlers/ohlc"),
  price: require("../lib/handlers/price"),
  news: require("../lib/handlers/news"),
  grok: require("../lib/handlers/grok"),
  briefing: require("../lib/handlers/briefing"),
  reactions: require("../lib/handlers/reactions"),
  strength: require("../lib/handlers/strength")
};

function routeKey(req) {
  var q = req.query || {};
  var path = q.path;
  if (Array.isArray(path)) return path.filter(Boolean).join("/");
  if (typeof path === "string" && path) return path.replace(/^\/+|\/+$/g, "");
  var url = String(req.url || "");
  var pathname = url.split("?")[0];
  return pathname.replace(/^\/api\/?/, "").replace(/^\/+|\/+$/g, "");
}

module.exports = async function handler(req, res) {
  var key = routeKey(req);
  var handlerFn = ROUTES[key];
  if (!handlerFn) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(404).json({ ok: false, error: "API route not found", route: key || null });
  }
  if (handlerFn && handlerFn.default) handlerFn = handlerFn.default;
  return handlerFn(req, res);
};

module.exports.ROUTES = ROUTES;
module.exports.routeKey = routeKey;
