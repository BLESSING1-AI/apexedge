/**
 * ApexEdge Auth UI — account sign-in for Settings
 */
(function (global) {
  "use strict";

  var SESSION_KEY = "ae_supabase_session_v1";
  var IDENTITY_KEY = "ae_user_identity_v1";
  var state = { session: null, publicConfig: null };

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
      auth: { persistSession: true, autoRefreshToken: true }
    });
  }

  async function refreshSession() {
    var client = await getClient();
    if (!client) return null;
    try {
      var res = await client.auth.getSession();
      var sess = res && res.data && res.data.session;
      if (sess && sess.access_token) {
        saveSession({
          access_token: sess.access_token,
          refresh_token: sess.refresh_token,
          email: sess.user && sess.user.email,
          userId: sess.user && sess.user.id,
          expires_at: sess.expires_at
        });
        return state.session;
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

  function render() {
    var host = $("settings-identity");
    if (!host) return;
    var id = loadIdentity();
    var sess = state.session || loadSession();
    state.session = sess;
    var loggedIn = !!(sess && sess.email);
    var authReady = !!(state.publicConfig && state.publicConfig.supabase);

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
    } else if (authReady) {
      html +=
        '<p class="text-[11px] text-muted mb-2">Sign in to save your access and unlock Premium features.</p>' +
        '<label class="block text-xs text-muted mb-1">Email</label>' +
        '<input id="ae-auth-email" type="email" autocomplete="email" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
        escapeHtml(id.email || "") +
        '" placeholder="you@example.com"/>' +
        '<div class="flex flex-wrap gap-2 mb-2">' +
        '<button type="button" class="btn active" id="ae-auth-magic">Email me a sign-in link</button>' +
        '<button type="button" class="btn" id="ae-auth-password">Sign in with password</button></div>' +
        '<label class="block text-xs text-muted mb-1">Password</label>' +
        '<input id="ae-auth-pass" type="password" autocomplete="current-password" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" placeholder="Password"/>' +
        '<div id="ae-auth-status" class="text-[11px] text-muted mb-3"></div>';
    } else {
      html +=
        '<p class="text-[11px] text-muted mb-3">Use your Premium access code below to unlock Scanner and advanced tools.</p>';
    }

    html +=
      '<div class="text-[10px] uppercase font-semibold mb-2" style="color:var(--accent)">Premium</div>' +
      '<p class="text-[11px] text-muted mb-2">Enter your access code to unlock the Screenshot Scanner.</p>' +
      '<label class="block text-xs text-muted mb-1">Access code</label>' +
      '<input id="ae-id-code" type="password" autocomplete="off" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      escapeHtml(id.accessCode || "") +
      '" placeholder="Access code"/>' +
      '<button type="button" class="btn active" id="ae-id-save">Save</button>' +
      '<p class="text-[10px] text-muted mt-4 leading-relaxed">ApexEdge provides market analysis for educational purposes only. It does not place trades or guarantee results. Trading involves risk.</p>';

    host.innerHTML = html;

    var statusEl = $("ae-auth-status");
    function setAuthStatus(msg, ok) {
      if (!statusEl) return;
      statusEl.textContent = msg || "";
      statusEl.style.color = ok ? "var(--accent)" : "var(--sell)";
    }

    var save = $("ae-id-save");
    if (save) {
      save.onclick = function () {
        var prev = loadIdentity();
        saveIdentity({
          email: (sess && sess.email) || prev.email || "",
          accessCode: (($("ae-id-code") && $("ae-id-code").value) || "").trim(),
          adminSecret: prev.adminSecret || ""
        });
        setAuthStatus("Saved", true);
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
        render();
      };
    }

    var magic = $("ae-auth-magic");
    if (magic) {
      magic.onclick = async function () {
        var email = (($("ae-auth-email") && $("ae-auth-email").value) || "").trim();
        if (!email) return setAuthStatus("Enter your email", false);
        setAuthStatus("Sending link…", true);
        var client = await getClient();
        if (!client) return setAuthStatus("Sign-in is unavailable right now", false);
        try {
          var r = await client.auth.signInWithOtp({
            email: email,
            options: { emailRedirectTo: global.location.origin }
          });
          if (r.error) setAuthStatus(r.error.message || "Could not send link", false);
          else setAuthStatus("Check your email for the sign-in link.", true);
        } catch (e) {
          setAuthStatus("Could not send link", false);
        }
      };
    }

    var passBtn = $("ae-auth-password");
    if (passBtn) {
      passBtn.onclick = async function () {
        var email = (($("ae-auth-email") && $("ae-auth-email").value) || "").trim();
        var pass = (($("ae-auth-pass") && $("ae-auth-pass").value) || "").trim();
        if (!email || !pass) return setAuthStatus("Email and password required", false);
        setAuthStatus("Signing in…", true);
        var client = await getClient();
        if (!client) return setAuthStatus("Sign-in is unavailable right now", false);
        try {
          var r = await client.auth.signInWithPassword({ email: email, password: pass });
          if (r.error) return setAuthStatus(r.error.message || "Sign-in failed", false);
          await refreshSession();
          saveIdentity({
            email: email,
            accessCode: loadIdentity().accessCode || "",
            adminSecret: ""
          });
          render();
        } catch (e) {
          setAuthStatus("Sign-in failed", false);
        }
      };
    }
  }

  async function start() {
    state.session = loadSession();
    await loadPublicConfig();
    await refreshSession();
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  global.ApexAuth = {
    getAccessToken: getAccessToken,
    getEmail: getEmail,
    refreshSession: refreshSession,
    render: render
  };
})(typeof window !== "undefined" ? window : this);
