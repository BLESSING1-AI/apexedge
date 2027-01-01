/**
 * Local Vercel-like static + serverless host for ApexEdge.
 * Usage: node scripts/dev-server.js
 */
var http = require("http");
var fs = require("fs");
var path = require("path");
var url = require("url");

var ROOT = path.join(__dirname, "..");
var PORT = Number(process.env.PORT || 3000);

var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

function send(res, status, body, headers) {
  res.writeHead(status, headers || {});
  res.end(body);
}

function wrapRes(res) {
  var statusCode = 200;
  var headers = {};
  return {
    setHeader: function (k, v) {
      headers[k] = v;
    },
    status: function (code) {
      statusCode = code;
      return this;
    },
    json: function (obj) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json; charset=utf-8";
      send(res, statusCode, JSON.stringify(obj), headers);
    },
    end: function (body) {
      send(res, statusCode, body == null ? "" : body, headers);
    }
  };
}

function readBody(req) {
  return new Promise(function (resolve) {
    var chunks = [];
    req.on("data", function (c) {
      chunks.push(c);
    });
    req.on("end", function () {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
}

function apiFile(pathname) {
  var rel = pathname.replace(/^\/api\/?/, "");
  if (!rel) return null;
  var candidates = [
    path.join(ROOT, "api", rel + ".js"),
    path.join(ROOT, "api", rel, "index.js")
  ];
  for (var i = 0; i < candidates.length; i++) {
    if (fs.existsSync(candidates[i])) return candidates[i];
  }
  return null;
}

function serveStatic(req, res, pathname) {
  var safe = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  if (safe === "/" || safe === "") safe = "/index.html";
  var file = path.join(ROOT, safe);
  if (!file.startsWith(ROOT)) return send(res, 403, "Forbidden");
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    file = path.join(file, "index.html");
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    if (!path.extname(safe) && fs.existsSync(path.join(ROOT, safe + ".html"))) {
      file = path.join(ROOT, safe + ".html");
    } else {
      return send(res, 404, "Not found");
    }
  }
  var ext = path.extname(file);
  send(res, 200, fs.readFileSync(file), {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
}

var server = http.createServer(async function (req, res) {
  var parsed = url.parse(req.url, true);
  var pathname = decodeURIComponent(parsed.pathname || "/");
  if (pathname.indexOf("/api/") === 0) {
    var file = apiFile(pathname);
    if (!file) return send(res, 404, JSON.stringify({ ok: false, error: "API not found" }), { "Content-Type": "application/json" });
    try {
      delete require.cache[require.resolve(file)];
      var handler = require(file);
      if (handler && handler.default) handler = handler.default;
      var raw = await readBody(req);
      var body = raw;
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch (e) {}
      }
      var vreq = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        query: parsed.query || {},
        body: body
      };
      await handler(vreq, wrapRes(res));
    } catch (err) {
      send(res, 500, JSON.stringify({ ok: false, error: String(err && err.message ? err.message : err) }), {
        "Content-Type": "application/json"
      });
    }
    return;
  }
  serveStatic(req, res, pathname);
});

server.listen(PORT, "0.0.0.0", function () {
  console.log("ApexEdge local server http://127.0.0.1:" + PORT);
});
