/**
 * ApexEdge Auth UI — OPEN ACCESS MODE
 * Login gate disabled. Terminal unlocks immediately.
 * Supabase helpers kept for a future paid/login phase.
 */
(function (global) {
  "use strict";

  var SESSION_KEY = "ae_supabase_session_v1";
  var IDENTITY_KEY = "ae_user_identity_v1";
  var state = {
    session: null,
    publicConfig: null,
    unlocked: true,
    ready: false
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "\u0026amp;")
      .replace(/</g, "\u0026lt;")
      .replace(/>/g, "\u0026gt;")
      .replace(/"/g, "\u0026quot;");
  }

  function loadSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    } catch (e) {
      return null;
    }
  }

  function saveSession(sess) {
    try {
      if (!sess) localStorage.removeItem(SESSION_KEY);
      else localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    } catch (e) {}
    state.session = sess;
  }

  function loadIdentity() {
    try {
      return JSON.parse(localStorage.getItem(IDENTITY_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function saveIdentity(obj) {
    try {
      localStorage.setItem(
        IDENTITY_KEY,
        JSON.stringify({
          email: (obj && obj.email) || "",
          accessCode: (obj && obj.accessCode) || "",
          adminSecret: (obj && obj.adminSecret) || ""
        })
      );
    } catch (e) {}
  }

  function unlockApp() {
    state.unlocked = true;
    var gate = $("ae-auth-gate");
    var shell = document.querySelector(".app-shell");
    var bottom = document.querySelector(".bottom-nav");
    if (gate) {
      gate.classList.add("hidden");
      gate.style.display = "none";
    }
    if (shell) shell.classList.remove("ae-locked");
    if (bottom) bottom.classList.remove("ae-locked");
    document.body.classList.remove("ae-gate-open");
    document.title = "ApexEdge · Price Action";
  }

  function getAccessToken() {
    var s = state.session || loadSession();
    return (s && s.access_token) || "";
  }

  function getEmail() {
    var s = state.session || loadSession();
    if (s && s.email) return s.email;
    var id = loadIdentity();
    return (id && id.email) || "";
  }

  function isAuthenticated() {
    return true;
  }

  function renderSettings() {
    var host = $("settings-identity");
    if (!host) return;
    host.innerHTML =
      '<div class="text-[10px] uppercase font-semibold mb-2" style="color:var(--accent)">Account</div>' +
      '<p class="text-sm text-muted leading-relaxed mb-3">Open access is enabled. Sign-in will return in a later update.</p>' +
      '<p class="text-[10px] text-muted leading-relaxed">ApexEdge provides market analysis for educational purposes only. It does not place trades or guarantee results. Trading involves risk.</p>';
  }

  function start() {
    unlockApp();
    renderSettings();
    state.ready = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  global.ApexAuth = {
    getAccessToken: getAccessToken,
    getEmail: getEmail,
    isAuthenticated: isAuthenticated,
    refreshSession: function () {
      return Promise.resolve(null);
    },
    render: renderSettings,
    unlock: unlockApp,
    lock: unlockApp
  };
})(typeof window !== "undefined" ? window : this);
