(function (global) {
"use strict";
var STORAGE_KEY = "apexedge_prop_firm_v1";
var JOURNAL_KEY = "apexedge_prop_journal_v1";
function num(v, fallback) {
var n = Number(v);
return isNaN(n) ? (fallback != null ? fallback : 0) : n;
}
function clamp(v, lo, hi) {
return Math.max(lo, Math.min(hi, v));
}
function roundDownToStep(volume, step) {
if (!step || step <= 0) return volume;
var steps = Math.floor((volume + 1e-12) / step);
return Math.round(steps * step * 1e8) / 1e8;
}
function money(n) {
return Math.round(num(n) * 100) / 100;
}
function defaultProfile() {
return {
version: 1,
configured: false,
firmName: "",
phase: "evaluation",
accountSize: 5000,
currency: "USD",
profitTargetMode: "percent",
profitTargetValue: 10,
dailyLossMode: "percent",
dailyLossValue: 5,
maxLossMode: "percent",
maxLossValue: 10,
drawdownModel: "static",
minTradingDays: 0,
maxTradingDays: null,
newsTrading: "restricted",
newsBlackoutMinutes: 15,
weekendHolding: "allowed",
overnightHolding: "allowed",
consistencyRule: "",
maxPositionSize: null,
maxSimultaneous: 1,
preferredRiskPct: 0.5,
minRR: 1.5,
timezone: "America/New_York",
startingBalance: 5000,
currentBalance: 5000,
currentEquity: 5000,
highWaterMark: 5000,
eodHighWaterMark: 5000,
dayStartBalance: 5000,
dayStartEquity: 5000,
dayStartDate: null,
tradingDaysCompleted: 0,
realizedToday: 0,
floatingPnL: 0,
locked: false,
failed: false,
targetReached: false,
notes: "",
updatedAt: null
};
}
function loadProfile() {
try {
var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
if (!raw || typeof raw !== "object") return defaultProfile();
return Object.assign(defaultProfile(), raw);
} catch (e) {
return defaultProfile();
}
}
function saveProfile(p) {
p = Object.assign({}, p, { updatedAt: new Date().toISOString() });
try {
localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
} catch (e) {}
return p;
}
function absoluteFromMode(base, mode, value) {
value = num(value);
if (mode === "fixed") return money(value);
ret