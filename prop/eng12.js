pact $" + impactDaily + " / room $" + snap.daily.remaining);
}
if (impactDaily > snap.drawdown.remaining + 0.01) {
addCheck("MAX DRAWDOWN", "FAIL", "Risk exceeds drawdown room");
} else {
addCheck(
"MAX DRAWDOWN",
impactDaily > snap.drawdown.remaining * 0.5 ? "WARN" : "PASS",
"Impact $" + impactDaily + " / room $" + snap.drawdown.remaining
);
}
}
var newsStatus = market.newsPhase || "NORMAL";
if (p.newsTrading === "forbidden" && newsStatus !== "NORMAL") {
addCheck("NEWS", "FAIL", "News trading forbidden · " + newsStatus);
} else if (p.newsTrading === "restricted" && (newsStatus === "EVENT_WINDOW" || newsStatus === "PRE_EVENT")) {
addCheck("NEWS", "FAIL", "Restricted during " + newsStatus);
} else if (newsStatus === "PRE_EVENT" || newsStatus === "EVENT_WINDOW") {
addCheck("NEWS", "WARN", newsStatus);
} else {
addCheck("NEWS", "PASS", newsStatus);
}
var setupStatus = (market.setupStatus || "UNKNOWN").toUpperCase();
if (setupStatus.indexOf("NO TRADE") >= 0) addCheck("SETUP", "FAIL", setupStatus);
else if (setupStatus.indexOf("WAIT") >= 0 || setupStatus.indexOf("FORMING") >= 0)
addCheck("SETUP", "WARN", setupStatus);
else if (setupStatus.indexOf("SIGNAL") >= 0 || setupSta