/** Shared fetch and promise timeouts for Hobby function limits. */
function withTimeout(promise, ms, label) {
  var timer;
  var timeout = new Promise(function (_, reject) {
    timer = setTimeout(function () {
      reject(new Error(label || "Timed out"));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(function () {
    clearTimeout(timer);
  });
}

async function fetchWithTimeout(url, opts, ms) {
  var ctrl = new AbortController();
  var timer = setTimeout(function () {
    ctrl.abort();
  }, ms);
  try {
    var options = Object.assign({}, opts || {}, { signal: ctrl.signal });
    return await fetch(url, options);
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("Request timed out");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  withTimeout: withTimeout,
  fetchWithTimeout: fetchWithTimeout
};
