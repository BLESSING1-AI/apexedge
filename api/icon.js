/**
 * GET /api/icon?size=192
 * Serves PNG app icons generated from the ApexEdge gold mark.
 * Used when static /icons/*.png are not present in the repo.
 */
var zlib = require("zlib");

function crc32(buf) {
  var table = crc32.table;
  if (!table) {
    table = crc32.table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  var crc = 0xffffffff;
  for (var i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u32(n) {
  return Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}

function chunk(type, data) {
  var typeBuf = Buffer.from(type, "ascii");
  var len = u32(data.length);
  var crc = u32(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function solidPng(size, rgba) {
  // Minimal valid solid PNG (RGBA) — placeholder; upgraded below with mark
  var raw = Buffer.alloc((size * 4 + 1) * size);
  for (var y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (var x = 0; x < size; x++) {
      var i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = rgba[0];
      raw[i + 1] = rgba[1];
      raw[i + 2] = rgba[2];
      raw[i + 3] = rgba[3];
    }
  }
  var compressed = zlib.deflateSync(raw, { level: 9 });
  var signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

/** Draw ApexEdge mark into RGBA buffer */
function drawMark(size) {
  var raw = Buffer.alloc((size * 4 + 1) * size);
  function setPx(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    var i = y * (size * 4 + 1) + 1 + x * 4;
    raw[i] = r;
    raw[i + 1] = g;
    raw[i + 2] = b;
    raw[i + 3] = a;
  }
  // dark background
  for (var y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (var x = 0; x < size; x++) setPx(x, y, 10, 10, 12, 255);
  }
  var cx = size / 2;
  var cy = size / 2;
  var R = size * 0.39;
  // outer circle fill
  for (var yy = 0; yy < size; yy++) {
    for (var xx = 0; xx < size; xx++) {
      var dx = xx + 0.5 - cx;
      var dy = yy + 0.5 - cy;
      if (dx * dx + dy * dy <= R * R) setPx(xx, yy, 17, 17, 20, 255);
    }
  }
  // gold apex triangle (A)
  function inTriangle(px, py, ax, ay, bx, by, cx2, cy2) {
    var d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
    var d2 = (px - cx2) * (by - cy2) - (bx - cx2) * (py - cy2);
    var d3 = (px - ax) * (cy2 - ay) - (cx2 - ax) * (py - ay);
    var hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    var hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  }
  var ax = cx, ay = size * 0.17;
  var bx = size * 0.77, by = size * 0.73;
  var cx2 = size * 0.23, cy2 = size * 0.73;
  for (var y2 = 0; y2 < size; y2++) {
    for (var x2 = 0; x2 < size; x2++) {
      if (inTriangle(x2 + 0.5, y2 + 0.5, ax, ay, bx, by, cx2, cy2)) {
        var t = (y2 - ay) / (by - ay + 0.001);
        if (t < 0) t = 0;
        if (t > 1) t = 1;
        // gold gradient
        var r = Math.round(212 + (245 - 212) * (1 - t));
        var g = Math.round(160 + (215 - 160) * (1 - t));
        var b = Math.round(23 + (110 - 23) * (1 - t));
        setPx(x2, y2, r, g, b, 255);
      }
    }
  }
  // cut notch (white bars)
  var yBar1 = Math.floor(size * 0.58);
  var yBar2 = Math.floor(size * 0.65);
  var xL = Math.floor(size * 0.41);
  var xR = Math.floor(size * 0.7);
  for (var yb = yBar1; yb < yBar2; yb++) {
    for (var xb = xL; xb < xR; xb++) setPx(xb, yb, 245, 245, 245, 235);
  }
  var yBar3 = Math.floor(size * 0.49);
  var yBar4 = Math.floor(size * 0.54);
  var xL2 = Math.floor(size * 0.45);
  var xR2 = Math.floor(size * 0.66);
  for (var yb2 = yBar3; yb2 < yBar4; yb2++) {
    for (var xb2 = xL2; xb2 < xR2; xb2++) setPx(xb2, yb2, 245, 245, 245, 130);
  }
  var compressed = zlib.deflateSync(raw, { level: 9 });
  var signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  var size = parseInt((req.query && req.query.size) || "192", 10);
  if (![72, 96, 128, 144, 152, 180, 192, 384, 512].includes(size)) size = 192;
  var png = drawMark(size);
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400, immutable");
  return res.status(200).send(png);
};
