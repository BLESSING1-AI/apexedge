tries));
} catch (e) {}
}
function addJournalEntry(entry) {
var list = loadJournal();
var row = Object.assign(
{
id: "pt_" + Date.now() + "_" + Math.floor(Math.random() * 1e6),
createdAt: new Date().toISOString()
},
entry
);
list.unshift(row);
saveJournal(list);
return row;
}
function journalStats(entries) {
entries = entries || loadJournal();
var closed = entries.filter(function (e) {
return e.resultPnL != null && !isNaN(Number(e.resultPnL));
});
if (!closed.length) {
return { trades: entries.length, closed: 0, message: "Insufficient closed trades for statistics" };
}
var wins = closed.filter(function (e) { return num(e.resultPnL) > 0; });
var losses = closed.filter(function (e) { return num(e.resultPnL) < 0; });
var grossWin = wins.reduce(function (s, e) { return s + num(e.resultPnL); }, 0);
var grossLoss = Math.abs(losses.reduce(function (s, e) { return s + num(e.resultPnL); }, 0));
var sumR = closed.reduce(function (s, e) { return s + num(e.rMultiple); }, 0);
return {
trades: entries.length,
closed: closed.length,
wins: wins.length,
losses: losses.length,
winRate: money((wins.length / closed.length) * 100),
avgR: money(sumR / closed.length),
profitFactor: grossLos