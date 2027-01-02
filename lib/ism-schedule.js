/**
 * ISM Manufacturing and Services PMI schedule.
 * Manufacturing: 1st US business day, except January (2nd).
 * Services: 3rd US business day, except January (4th).
 * Both release at 10:00 America/New_York.
 */
var LAST_PRINT = {
  manufacturing: { value: 55.4, period: "2026-11" },
  services: { value: 55.8, period: "2026-11" }
};

function pad(n) {
  return String(n).padStart(2, "0");
}

function ymd(year, month, day) {
  return year + "-" + pad(month) + "-" + pad(day);
}

function weekdayUtc(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function addDays(year, month, day, delta) {
  var dt = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function observedFixed(year, month, day) {
  var wd = weekdayUtc(year, month, day);
  if (wd === 6) return addDays(year, month, day, -1);
  if (wd === 0) return addDays(year, month, day, 1);
  return { year: year, month: month, day: day };
}

function nthWeekday(year, month, weekday, n) {
  var first = weekdayUtc(year, month, 1);
  var day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  return { year: year, month: month, day: day };
}

function lastWeekday(year, month, weekday) {
  var lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  var wd = weekdayUtc(year, month, lastDay);
  var day = lastDay - ((wd - weekday + 7) % 7);
  return { year: year, month: month, day: day };
}

function easterSunday(year) {
  var a = year % 19;
  var b = Math.floor(year / 100);
  var c = year % 100;
  var d = Math.floor(b / 4);
  var e = b % 4;
  var f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3);
  var h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4);
  var k = c % 4;
  var l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var month = Math.floor((h + l - 7 * m + 114) / 31);
  var day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year: year, month: month, day: day };
}

function nyseHolidays(year) {
  var set = {};
  function add(parts) {
    set[ymd(parts.year, parts.month, parts.day)] = true;
  }
  var newYear = observedFixed(year, 1, 1);
  if (newYear.year === year) add(newYear);
  add(nthWeekday(year, 1, 1, 3));
  add(nthWeekday(year, 2, 1, 3));
  var easter = easterSunday(year);
  add(addDays(easter.year, easter.month, easter.day, -2));
  add(lastWeekday(year, 5, 1));
  add(observedFixed(year, 6, 19));
  add(observedFixed(year, 7, 4));
  add(nthWeekday(year, 9, 1, 1));
  add(nthWeekday(year, 11, 4, 4));
  add(observedFixed(year, 12, 25));
  var nextNewYear = observedFixed(year + 1, 1, 1);
  if (nextNewYear.year === year) add(nextNewYear);
  return set;
}

function isBusinessDay(year, month, day) {
  var wd = weekdayUtc(year, month, day);
  if (wd === 0 || wd === 6) return false;
  return !nyseHolidays(year)[ymd(year, month, day)];
}

function nthBusinessDay(year, month, n) {
  var day = 1;
  var seen = 0;
  var last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  while (day <= last) {
    if (isBusinessDay(year, month, day)) {
      seen += 1;
      if (seen === n) return { year: year, month: month, day: day };
    }
    day += 1;
  }
  return null;
}

function zonedTimeToUtcMs(year, month, day, hour, minute, timeZone) {
  var utc = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (var i = 0; i < 4; i++) {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(utc));
    var got = {};
    parts.forEach(function (p) {
      if (p.type !== "literal") got[p.type] = p.value;
    });
    var asUtc = Date.UTC(Number(got.year), Number(got.month) - 1, Number(got.day), Number(got.hour), Number(got.minute));
    var desired = Date.UTC(year, month - 1, day, hour, minute);
    var delta = desired - asUtc;
    if (!delta) break;
    utc += delta;
  }
  return utc;
}

function releaseDay(year, month, kind) {
  var n;
  if (kind === "manufacturing") n = month === 1 ? 2 : 1;
  else n = month === 1 ? 4 : 3;
  return nthBusinessDay(year, month, n);
}

function familyOf(name) {
  var s = String(name || "").toUpperCase();
  if (!/\bISM\b/.test(s) && !/INSTITUTE FOR SUPPLY MANAGEMENT/.test(s)) return null;
  if (/SERVICE|NON-MANUFACTURING|NON MANUFACTURING/.test(s)) return "services";
  if (/MANUFACTUR/.test(s)) return "manufacturing";
  return null;
}

function scheduledEvent(year, month, kind) {
  var day = releaseDay(year, month, kind);
  if (!day) return null;
  var ts = zonedTimeToUtcMs(day.year, day.month, day.day, 10, 0, "America/New_York");
  var print = LAST_PRINT[kind];
  return {
    id: "ism:" + kind + ":" + ymd(day.year, day.month, day.day),
    time: new Date(ts).toISOString(),
    timestamp: ts,
    country: "US",
    currency: "USD",
    name: kind === "manufacturing" ? "ISM Manufacturing PMI" : "ISM Services PMI",
    importance: "HIGH",
    actual: null,
    forecast: null,
    previous: print ? print.value : null,
    unit: "",
    source: "ism-schedule",
    type: "PMI"
  };
}

function eventsAround(nowMs) {
  var now = new Date(nowMs || Date.now());
  var year = now.getUTCFullYear();
  var month = now.getUTCMonth() + 1;
  var out = [];
  for (var i = -1; i <= 2; i++) {
    var m = month + i;
    var y = year;
    while (m < 1) {
      m += 12;
      y -= 1;
    }
    while (m > 12) {
      m -= 12;
      y += 1;
    }
    ["manufacturing", "services"].forEach(function (kind) {
      var ev = scheduledEvent(y, m, kind);
      if (ev) out.push(ev);
    });
  }
  return out;
}

function sameRelease(a, b) {
  var fa = familyOf(a && a.name);
  var fb = familyOf(b && b.name);
  if (!fa || fa !== fb) return false;
  return Math.abs((a.timestamp || 0) - (b.timestamp || 0)) <= 18 * 3600 * 1000;
}

function mergeInto(events, scheduled) {
  var list = (events || []).slice();
  (scheduled || []).forEach(function (slot) {
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (sameRelease(list[i], slot)) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      list.push(slot);
      return;
    }
    var live = list[idx];
    list[idx] = Object.assign({}, slot, live, {
      importance: "HIGH",
      currency: "USD",
      country: live.country || "US",
      forecast: live.forecast != null ? live.forecast : slot.forecast,
      previous: live.previous != null ? live.previous : slot.previous,
      actual: live.actual != null ? live.actual : slot.actual,
      name: live.name || slot.name
    });
  });
  return list.sort(function (a, b) {
    return a.timestamp - b.timestamp;
  });
}

module.exports = {
  LAST_PRINT: LAST_PRINT,
  isBusinessDay: isBusinessDay,
  nthBusinessDay: nthBusinessDay,
  releaseDay: releaseDay,
  zonedTimeToUtcMs: zonedTimeToUtcMs,
  scheduledEvent: scheduledEvent,
  eventsAround: eventsAround,
  familyOf: familyOf,
  sameRelease: sameRelease,
  mergeInto: mergeInto
};
