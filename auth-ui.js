/**
 * ApexEdge Auth — professional sign-in gate + Settings account panel
 * Users must sign in before the trading terminal unlocks.
 */
(function (global) {
  "use strict";

  var SESSION_KEY = "ae_supabase_session_v1";
  var IDENTITY_KEY = "ae_user_identity_v1";
  var state = {
    session: null,
    publicConfig: null,
    unlocked: false,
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

  function isSessionValid(sess) {
    if (!sess || !sess.access_token || !sess.email) return false;
    if (sess.expires_at) {
      var expMs = Number(sess.expires_at) * 1000;
      if (expMs && Date.now() > expMs - 30 * 1000) return false;
    }
    return true;
  }

  async function loadPublicConfig() {
    try {
      var r = await fetch("/api/public-config");
      var j = await r.json();
      state.publicConfig = j && j.ok ? j : null;
      return state.publicConfig;
    } catch (e) {
      return null;
    }
  }

  function loadAuthScript() {
    return new Promise(function (resolve) {
      if (global.supabase && global.supabase.createClient) return resolve(true);
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
      s.async = true;
      s.onload = function () {
        resolve(!!(global.supabase && global.supabase.createClient));
      };
      s.onerror = function () {
        resolve(false);
      };
      document.head.appendChild(s);
    });
  }

  async function getClient() {
    var cfg = state.publicConfig || (await loadPublicConfig());
    if (!cfg || !cfg.supabase) return null;
    if (!(await loadAuthScript())) return null;
    return global.supabase.createClient(cfg.supabase.url, cfg.supabase.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }

  function sessionFromSupabase(sess) {
    if (!sess || !sess.access_token) return null;
    return {
      access_token: sess.access_token,
      refresh_token: sess.refresh_token,
      email: sess.user && sess.user.email,
      userId: sess.user && sess.user.id,
      expires_at: sess.expires_at
    };
  }

  async function refreshSession() {
    var client = await getClient();
    if (!client) return null;
    try {
      var res = await client.auth.getSession();
      var sess = res && res.data && res.data.session;
      var mapped = sessionFromSupabase(sess);
      if (mapped) {
        saveSession(mapped);
        return mapped;
      }
    } catch (e) {}
    return null;
  }

  function getAccessToken() {
    var s = state.session || loadSession();
    return (s && s.access_token) || "";
  }

  function getEmail() {
    var s = state.session || loadSession();
    return (s && s.email) || "";
  }

  function isAuthenticated() {
    return isSessionValid(state.session || loadSession());
  }

  function setGateStatus(msg, ok) {
    var el = $("ae-gate-status");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color = ok === true ? "var(--accent)" : ok === false ? "var(--sell)" : "var(--muted)";
  }

  function unlockApp() {
    state.unlocked = true;
    var gate = $("ae-auth-gate");
    var shell = document.querySelector(".app-shell");
    var bottom = document.querySelector(".bottom-nav");
    if (gate) gate.classList.add("hidden");
    if (shell) shell.classList.remove("ae-locked");
    if (bottom) bottom.classList.remove("ae-locked");
    document.body.classList.remove("ae-gate-open");
    renderSettings();
  }

  function lockApp() {
    state.unlocked = false;
    var gate = $("ae-auth-gate");
    var shell = document.querySelector(".app-shell");
    var bottom = document.querySelector(".bottom-nav");
    if (gate) gate.classList.remove("hidden");
    if (shell) shell.classList.add("ae-locked");
    if (bottom) bottom.classList.add("ae-locked");
    document.body.classList.add("ae-gate-open");
    renderGate();
  }

  function renderGate() {
    var host = $("ae-gate-form");
    if (!host) return;
    var id = loadIdentity();
    var authReady = !!(state.publicConfig && state.publicConfig.supabase);

    if (!authReady) {
      host.innerHTML =
        '<p class="text-sm text-muted leading-relaxed mb-4">Sign-in is being configured. Please try again in a moment.</p>' +
        '<button type="button" class="btn active w-full" id="ae-gate-retry">Retry</button>' +
        '<div id="ae-gate-status" class="text-[11px] text-muted mt-3"></div>';
      var retry = $("ae-gate-retry");
      if (retry) {
        retry.onclick = async function () {
          setGateStatus("Checking…", null);
          await loadPublicConfig();
          renderGate();
        };
      }
      return;
    }

    host.innerHTML =
      '<label class="block text-xs text-muted mb-1">Email</label>' +
      '<input id="ae-gate-email" type="email" autocomplete="email" class="w-full rounded border border-border bg-transparent px-3 py-2.5 text-sm mb-3" placeholder="you@example.com" value="' +
      escapeHtml(id.email || "") +
      '"/>' +
      '<label class="block text-xs text-muted mb-1">Password</label>' +
      '<input id="ae-gate-pass" type="password" autocomplete="current-password" class="w-full rounded border border-border bg-transparent px-3 py-2.5 text-sm mb-3" placeholder="Password"/>' +
      '<button type="button" class="btn active w-full mb-2" id="ae-gate-signin">Sign in</button>' +
      '<button type="button" class="btn w-full mb-2" id="ae-gate-magic">Email me a sign-in link</button>' +
      '<button type="button" class="btn w-full" id="ae-gate-signup">Create account</button>' +
      '<div id="ae-gate-status" class="text-[11px] text-muted mt-3 leading-relaxed"></div>' +
      '<p class="text-[10px] text-muted mt-4 leading-relaxed">Secure access · Analysis only · Not investment advice</p>';

    var emailEl = $("ae-gate-email");
    var passEl = $("ae-gate-pass");

    function getEmailVal() {
      return ((emailEl && emailEl.value) || "").trim();
    }
    function getPassVal() {
      return ((passEl && passEl.value) || "").trim();
    }

    var signin = $("ae-gate-signin");
    if (signin) {
      signin.onclick = async function () {
        var email = getEmailVal();
        var pass = getPassVal();
        if (!email || !pass) return setGateStatus("Email and password required", false);
        setGateStatus("Signing in…", null);
        var client = await getClient();
        if (!client) return setGateStatus("Sign-in unavailable", false);
        try {
          var r = await client.auth.signInWithPassword({ email: email, password: pass });
          if (r.error) return setGateStatus(r.error.message || "Sign-in failed", false);
          var mapped = sessionFromSupabase(r.data && r.data.session);
          if (!mapped) {
            await refreshSession();
            mapped = state.session;
          }
          if (!isSessionValid(mapped)) return setGateStatus("Sign-in failed", false);
          saveSession(mapped);
          saveIdentity({ email: email, accessCode: loadIdentity().accessCode || "", adminSecret: "" });
          setGateStatus("Welcome", true);
          unlockApp();
        } catch (e) {
          setGateStatus("Sign-in failed", false);
        }
      };
    }

    var magic = $("ae-gate-magic");
    if (magic) {
      magic.onclick = async function () {
        var email = getEmailVal();
        if (!email) return setGateStatus("Enter your email", false);
        setGateStatus("Sending link…", null);
        var client = await getClient();
        if (!client) return setGateStatus("Sign-in unavailable", false);
        try {
          var r = await client.auth.signInWithOtp({
            email: email,
            options: { emailRedirectTo: global.location.origin }
          });
          if (r.error) setGateStatus(r.error.message || "Could not send link", false);
          else setGateStatus("Check your email for the sign-in link.", true);
        } catch (e) {
          setGateStatus("Could not send link", false);
        }
      };
    }

    var signup = $("ae-gate-signup");
    if (signup) {
      signup.onclick = async function () {
        var email = getEmailVal();
        var pass = getPassVal();
        if (!email || !pass) return setGateStatus("Email and password required to create an account", false);
        if (pass.length < 6) return setGateStatus("Password must be at least 6 characters", false);
        setGateStatus("Creating account…", null);
        var client = await getClient();
        if (!client) return setGateStatus("Sign-in unavailable", false);
        try {
          var r = await client.auth.signUp({
            email: email,
            password: pass,
            options: { emailRedirectTo: global.location.origin }
          });
          if (r.error) return setGateStatus(r.error.message || "Could not create account", false);
          var mapped = sessionFromSupabase(r.data && r.data.session);
          if (mapped && isSessionValid(mapped)) {
            saveSession(mapped);
            saveIdentity({ email: email, accessCode: loadIdentity().accessCode || "", adminSecret: "" });
            setGateStatus("Account created", true);
            unlockApp();
            return;
          }
          setGateStatus("Account created. Check your email to confirm, then sign in.", true);
        } catch (e) {
          setGateStatus("Could not create account", false);
        }
      };
    }

    if (passEl) {
      passEl.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && signin) signin.click();
      });
    }
  }

  function renderSettings() {
    var host = $("settings-identity");
    if (!host) return;
    var id = loadIdentity();
    var sess = state.session || loadSession();
    state.session = sess;
    var loggedIn = isSessionValid(sess);

    var html = "";
    html +=
      '<div class="text-[10px] uppercase font-semibold mb-2" style="color:var(--accent)">Account</div>';

    if (loggedIn) {
      html +=
        '<div class="rounded border border-border p-3 mb-3 text-sm">' +
        '<div class="kpi">Signed in</div>' +
        '<div class="font-semibold mt-1">' +
        escapeHtml(sess.email) +
        "</div>" +
        '<button type="button" class="btn mt-2" id="ae-auth-signout">Sign out</button></div>';
    } else {
      html +=
        '<p class="text-[11px] text-muted mb-3">You are signed out. Return to the sign-in screen.</p>' +
        '<button type="button" class="btn active" id="ae-auth-show-gate">Sign in</button>';
    }

    html +=
      '<div class="text-[10px] uppercase font-semibold mb-2 mt-4" style="color:var(--accent)">Premium</div>' +
      '<p class="text-[11px] text-muted mb-2">Access code unlocks the Screenshot Scanner.</p>' +
      '<label class="block text-xs text-muted mb-1">Access code</label>' +
      '<input id="ae-id-code" type="password" autocomplete="off" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      escapeHtml(id.accessCode || "") +
      '" placeholder="Access code"/>' +
      '<button type="button" class="btn active" id="ae-id-save">Save</button>' +
      '<p class="text-[10px] text-muted mt-4 leading-relaxed">ApexEdge provides market analysis for educational purposes only. It does not place trades or guarantee results.</p>';

    host.innerHTML = html;

    var save = $("ae-id-save");
    if (save) {
      save.onclick = function () {
        saveIdentity({
          email: (sess && sess.email) || id.email || "",
          accessCode: (($("ae-id-code") && $("ae-id-code").value) || "").trim(),
          adminSecret: id.adminSecret || ""
        });
      };
    }

    var out = $("ae-auth-signout");
    if (out) {
      out.onclick = async function () {
        var client = await getClient();
        if (client) {
          try {
            await client.auth.signOut();
          } catch (e) {}
        }
        saveSession(null);
        lockApp();
      };
    }

    var showGate = $("ae-auth-show-gate");
    if (showGate) {
      showGate.onclick = function () {
        lockApp();
      };
    }
  }

  async function start() {
    state.session = loadSession();
    lockApp();
    setGateStatus("Loading…", null);
    await loadPublicConfig();

    var client = await getClient();
    if (client) {
      try {
        var res = await client.auth.getSession();
        var mapped = sessionFromSupabase(res && res.data && res.data.session);
        if (mapped) saveSession(mapped);
        client.auth.onAuthStateChange(function (event, session) {
          if (event === "SIGNED_OUT") {
            saveSession(null);
            lockApp();
            return;
          }
          var m = sessionFromSupabase(session);
          if (m) {
            saveSession(m);
            if (!state.unlocked) unlockApp();
            else renderSettings();
          }
        });
      } catch (e) {}
    }

    if (isAuthenticated()) {
      unlockApp();
    } else {
      renderGate();
    }
    state.ready = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  global.ApexAuth = {
    getAccessToken: getAccessToken,
    getEmail: getEmail,
    isAuthenticated: isAuthenticated,
    refreshSession: refreshSession,
    render: renderSettings,
    unlock: unlockApp,
    lock: lockApp
  };
})(typeof window !== "undefined" ? window : this);
