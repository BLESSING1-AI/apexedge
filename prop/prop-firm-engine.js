(function (global) {
"use strict";
var STORAGE_KEY = "apexedge_prop_firm_v1";
var JOURNAL_KEY = "apexedge_prop_journal_v1";
function money(n) { return Math.round(Number(n) * 100) / 100; }
function num(n, d) { var x = Number(n); return isNaN(x) ? (d != null ? d : 0) : x; }
function absoluteFromMode(base, mode, value) {
  var v = num(value);
  if (mode === "absolute") return money(v);
  return money((num(base) * v) / 100);
}
function defaultProfile() {
  return {
    version: 1, configured: false, firmName: "", phase: "evaluation",
    accountSize: 5000, currency: "USD",
    profitTargetMode: "percent", profitTargetValue: 10,
    dailyLossMode: "percent", dailyLossValue: 5,
    maxLossMode: "percent", maxLossValue: 10,
    drawdownModel: "static", minTradingDays: 0, maxTradingDays: null,
    newsTrading: "restricted", newsBlackoutMinutes: 15,
    weekendHolding: "allowed", overnightHolding: "allowed",
    consistencyRule: "", maxPositionSize: null, maxSimultaneous: 1,
    preferredRiskPct: 0.5, minRR: 1.5, timezone: "America/New_York",
    startingBalance: 5000, currentBalance: 5000, currentEquity: 5000,
    highWaterMark: 5000, eodHighWaterMark: 5000,
    dayStartBalance: 5000, dayStartEquity: 5000, dayStartDate: null,
    tradingDaysCompleted: 0, realizedToday: 0, floatingPnL: 0,
    locked: false, failed: false, targetReached: false, notes: "", updatedAt: null
  };
}
function loadProfile() {
  try {
    var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!raw || typeof raw !== "object") return defaultProfile();
    return Object.assign(defaultProfile(), raw);
  } catch (e) { return defaultProfile(); }
}
function saveProfile(p) {
  p.updatedAt = new Date().toISOString();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  return p;
}
function rulesSnapshot(p) {
  var start = num(p.startingBalance || p.accountSize);
  var targetAmt = absoluteFromMode(start, p.profitTargetMode, p.profitTargetValue);
  var dailyAmt = absoluteFromMode(start, p.dailyLossMode, p.dailyLossValue);
  var maxLossAmt = absoluteFromMode(start, p.maxLossMode, p.maxLossValue);
  return {
    startingBalance: money(start),
    targetEquity: money(start + targetAmt),
    profitTargetAmount: money(targetAmt),
    dailyLossAllowance: dailyAmt,
    dailyLossMode: p.dailyLossMode, dailyLossValue: p.dailyLossValue,
    maxLossAmount: maxLossAmt, maxLossMode: p.maxLossMode, maxLossValue: p.maxLossValue,
    drawdownModel: p.drawdownModel || "static",
    preferredRiskPct: num(p.preferredRiskPct, 0.5),
    minRR: num(p.minRR, 1.5),
    phase: p.phase || "evaluation",
    firmName: p.firmName || ""
  };
}
function firmDayKey(tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch (e) { return new Date().toISOString().slice(0, 10); }
}
function ensureDayRoll(p) {
  var key = firmDayKey(p.timezone);
  if (p.dayStartDate !== key) {
    p.dayStartDate = key;
    p.dayStartBalance = num(p.currentBalance);
    p.dayStartEquity = num(p.currentEquity);
    p.realizedToday = 0;
  }
  return p;
}
function computeDrawdown(p) {
  var rules = rulesSnapshot(p);
  var equity = num(p.currentEquity);
  var balance = num(p.currentBalance);
  var model = rules.drawdownModel;
  var hwm = num(p.highWaterMark || rules.startingBalance);
  if (model === "trailing_equity") hwm = Math.max(hwm, equity, balance);
  var threshold = model === "trailing_equity"
    ? money(hwm - rules.maxLossAmount)
    : money(rules.startingBalance - rules.maxLossAmount);
  return {
    model: model, highWaterMark: money(hwm), threshold: threshold,
    remaining: money(equity - threshold),
    breached: equity <= threshold + 1e-9
  };
}
function computeDailyLoss(p) {
  var rules = rulesSnapshot(p);
  var equity = num(p.currentEquity);
  var dayStart = num(p.dayStartEquity != null ? p.dayStartEquity : p.dayStartBalance);
  var dailyPnL = money(equity - dayStart);
  var dailyLoss = money(Math.min(0, dailyPnL));
  var remaining = money(rules.dailyLossAllowance + dailyLoss);
  var usedPct = rules.dailyLossAllowance > 0
    ? money((Math.abs(Math.min(dailyLoss, 0)) / rules.dailyLossAllowance) * 100) : 0;
  return {
    dayStartEquity: money(dayStart), dailyPnL: dailyPnL, dailyLoss: dailyLoss,
    allowance: rules.dailyLossAllowance, remaining: remaining, usedPct: usedPct,
    breached: remaining <= 0
  };
}
function computeState(p) {
  p = ensureDayRoll(Object.assign({}, p));
  var rules = rulesSnapshot(p);
  var equity = num(p.currentEquity);
  var balance = num(p.currentBalance);
  var dd = computeDrawdown(p);
  var daily = computeDailyLoss(p);
  var profit = money(equity - rules.startingBalance);
  var remainingTarget = money(rules.targetEquity - equity);
  var progressPct = rules.profitTargetAmount > 0
    ? money((Math.max(0, profit) / rules.profitTargetAmount) * 100) : 0;
  var state = "TRADE";
  if (p.failed || dd.breached) state = "FAILED";
  else if (p.locked) state = "LOCKED";
  else if (daily.breached) state = "DAILY_PAUSE";
  else if (daily.remaining <= rules.dailyLossAllowance * 0.2) state = "NEAR_DAILY";
  else if (dd.remaining <= rules.maxLossAmount * 0.2) state = "NEAR_MAX_DD";
  else if (remainingTarget <= 0) state = "TARGET";
  else if (profit === 0) state = "STARTING";
  var canTrade = !(state === "FAILED" || state === "LOCKED" || state === "DAILY_PAUSE");
  var recommendedRiskPct = rules.preferredRiskPct;
  if (state === "NEAR_DAILY" || state === "NEAR_MAX_DD") recommendedRiskPct = money(rules.preferredRiskPct * 0.5);
  return {
    state: state, canTrade: canTrade,
    startingBalance: rules.startingBalance,
    currentEquity: money(equity), currentBalance: money(balance),
    profit: profit, targetEquity: rules.targetEquity,
    remainingTarget: Math.max(0, remainingTarget),
    progressPct: Math.min(100, Math.max(0, progressPct)),
    daily: daily, drawdown: dd,
    recommendedRiskPct: recommendedRiskPct,
    riskRange: { min: 0.1, max: rules.preferredRiskPct },
    firmName: rules.firmName, phase: rules.phase
  };
}
function computePosition(p, trade) {
  var snap = computeState(p);
  var riskPct = num(trade && trade.riskPct, snap.recommendedRiskPct);
  return { riskPct: riskPct, riskMoney: money((num(p.currentEquity) * riskPct) / 100), equity: num(p.currentEquity) };
}
function validateTrade(p, trade) {
  var snap = computeState(p);
  var reasons = [];
  if (!snap.canTrade) reasons.push("Trading not allowed in state " + snap.state);
  var riskPct = num(trade && trade.riskPct, snap.recommendedRiskPct);
  if (riskPct > snap.riskRange.max + 1e-9 && snap.canTrade)
    reasons.push("Risk " + riskPct + "% exceeds max " + snap.riskRange.max + "%");
  var rr = num(trade && trade.rr, 0);
  if (rr > 0 && rr < num(p.minRR, 1.5)) reasons.push("R:R below minimum " + p.minRR);
  return { ok: reasons.length === 0 && snap.canTrade, reasons: reasons, state: snap.state, riskPct: riskPct, snap: snap };
}
function loadJournal() {
  try { var a = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]"); return Array.isArray(a) ? a : []; }
  catch (e) { return []; }
}
function saveJournal(entries) { localStorage.setItem(JOURNAL_KEY, JSON.stringify(entries)); return entries; }
function addJournalEntry(entry) {
  var a = loadJournal();
  a.unshift(Object.assign({ id: Date.now(), at: new Date().toISOString() }, entry));
  saveJournal(a); return a;
}
function journalStats() { return { count: loadJournal().length }; }
function recoveryPlan(p) {
  var snap = computeState(p);
  return { inDrawdown: snap.profit < 0, lines: snap.profit < 0 ? ["Reduce size until back near start equity."] : ["Stay at configured risk."] };
}
function whatIf(p, scenario) {
  var riskPct = num(scenario && scenario.riskPct, p.preferredRiskPct);
  return { riskPct: riskPct, riskMoney: money((num(p.currentEquity) * riskPct) / 100) };
}
function dailyPlan(p) {
  var snap = computeState(p);
  var lines = ["Risk per trade ≤ " + snap.recommendedRiskPct + "%", "Daily room $" + money(snap.daily.remaining), "DD room $" + money(snap.drawdown.remaining)];
  if (!snap.canTrade) lines.push("Do not open new risk — state " + snap.state);
  return { lines: lines, snap: snap };
}
function behaviorFlags() { return { ok: true }; }
function runSelfTests() { return { passed: 0, failed: 0, results: [] }; }
var PRESETS = {
  "the5ers-hyper-funded-10k": {
    configured: true, firmName: "The5ers Hyper Growth", phase: "funded",
    accountSize: 10000, currency: "USD",
    profitTargetMode: "percent", profitTargetValue: 10,
    dailyLossMode: "percent", dailyLossValue: 3,
    maxLossMode: "percent", maxLossValue: 6,
    drawdownModel: "static", minTradingDays: 0, maxTradingDays: null,
    newsTrading: "allowed", newsBlackoutMinutes: 0,
    weekendHolding: "allowed", overnightHolding: "allowed",
    preferredRiskPct: 0.5, minRR: 1.5, timezone: "Europe/Athens",
    startingBalance: 10000, currentBalance: 10000, currentEquity: 10000,
    highWaterMark: 10000, eodHighWaterMark: 10000,
    dayStartBalance: 10000, dayStartEquity: 10000,
    notes: "The5ers Hyper Growth funded $10k · 0.5% risk · 3% daily pause · 6% max"
  }
};
function listPresets() { return Object.keys(PRESETS); }
function applyPreset(id) {
  var pre = PRESETS[id];
  if (!pre) return null;
  var p = Object.assign(defaultProfile(), pre, { updatedAt: new Date().toISOString() });
  saveProfile(p);
  return p;
}
global.ApexPropFirm = {
  STORAGE_KEY: STORAGE_KEY, JOURNAL_KEY: JOURNAL_KEY,
  defaultProfile: defaultProfile, loadProfile: loadProfile, saveProfile: saveProfile,
  rulesSnapshot: rulesSnapshot, computeDrawdown: computeDrawdown, computeDailyLoss: computeDailyLoss,
  computeState: computeState, computePosition: computePosition, validateTrade: validateTrade,
  loadJournal: loadJournal, saveJournal: saveJournal, addJournalEntry: addJournalEntry, journalStats: journalStats,
  recoveryPlan: recoveryPlan, whatIf: whatIf, dailyPlan: dailyPlan, behaviorFlags: behaviorFlags,
  firmDayKey: firmDayKey, ensureDayRoll: ensureDayRoll, money: money, runSelfTests: runSelfTests,
  listPresets: listPresets, applyPreset: applyPreset, PRESETS: PRESETS
};
})(typeof window !== "undefined" ? window : global);
