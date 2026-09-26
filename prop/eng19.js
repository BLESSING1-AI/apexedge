var trail = Object.assign({}, p, { drawdownModel: "trailing_equity", highWaterMark: 5320, currentEquity: 5190 });
var dd = computeDrawdown(trail);
assert("trailing threshold 4820", dd.threshold === 4820, String(dd.threshold));
assert("trailing room 370", dd.remaining === 370, String(dd.remaining));
return {
passed: results.filter(function (r) { return r.pass; }).length,
failed: results.filter(function (r) { return !r.pass; }).length,
results: results
};
}
global.ApexPropFirm = {
STORAGE_KEY: STORAGE_KEY,
JOURNAL_KEY: JOURNAL_KEY,
defaultProfile: defaultProfile,
loadProfile: loadProfile,
saveProfile: saveProfile,
rulesSnapshot: rulesSnapshot,
computeDrawdown: computeDrawdown,
computeDailyLoss: computeDailyLoss,
computeState: computeState,
computePosition: computePosition,
validateTrade: validateTrade,
loadJournal: loadJournal,
saveJournal: saveJournal,
addJournalEntry: addJournalEntry,
journalStats: journalStats,
recoveryPlan: recoveryPlan,
whatIf: whatIf,
dailyPlan: dailyPlan,
behaviorFlags: behaviorFlags,
firmDayKey: firmDayKey,
ensureDayRoll: ensureDayRoll,
money: money,
runSelfTests: runSelfTests
};
})(typeof window !== "undefined" ? window : global);
