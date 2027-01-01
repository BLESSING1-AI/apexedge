/**
 * FX session clock. Default display zone: Africa/Johannesburg (SAST, UTC+2).
 * Session hours are local to each centre and DST-aware via IANA zones.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ApexSessions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var SESSIONS = [
    { id: "sydney", name: "Sydney", zone: "Australia/Sydney", openHour: 8, closeHour: 17 },
    { id: "tokyo", name: "Tokyo", zone: "Asia/Tokyo", openHour: 9, closeHour: 18 },
    { id: "london", name: "London", zone: "Europe/London", openHour: 8, closeHour: 17 },
    { id: "newyork", name: "New York", zone: "America/New_York", openHour: 8, closeHour: 17 }
  ];

  function zonedParts(date, timeZone) {
    var fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    var parts = {};
    fmt.formatToParts(date).forEach(function (p) {
      parts[p.type] = p.value;
    });
    var hour = Number(parts.hour);
    if (hour === 24) hour = 0;
    return {
      weekday: parts.weekday,
      hour: hour,
      minute: Number(parts.minute),
      second: Number(parts.second),
      year: parts.year,
      month: parts.month,
      day: parts.day
    };
  }

  function isWeekendClosed(date) {
    var ny = zonedParts(date, "America/New_York");
    if (ny.weekday === "Sat") return true;
    if (ny.weekday === "Fri" && ny.hour >= 17) return true;
    if (ny.weekday === "Sun" && ny.hour < 17) return true;
    return false;
  }

  function sessionState(session, date) {
    var local = zonedParts(date, session.zone);
    var mins = local.hour * 60 + local.minute;
    var openMins = session.openHour * 60;
    var closeMins = session.closeHour * 60;
    var weekday = local.weekday;
    var weekend = weekday === "Sat" || weekday === "Sun";
    var open = !weekend && mins >= openMins && mins < closeMins;
    return {
      id: session.id,
      name: session.name,
      zone: session.zone,
      open: open,
      localTime:
        String(local.hour).padStart(2, "0") +
        ":" +
        String(local.minute).padStart(2, "0"),
      weekday: weekday
    };
  }

  function snapshot(date) {
    date = date || new Date();
    var sast = zonedParts(date, "Africa/Johannesburg");
    var sessions = SESSIONS.map(function (s) {
      return sessionState(s, date);
    });
    var openNames = sessions.filter(function (s) {
      return s.open;
    }).map(function (s) {
      return s.name;
    });
    var fxClosed = isWeekendClosed(date);
    var overlap = openNames.length >= 2 ? openNames.join(" / ") : null;
    return {
      at: date.toISOString(),
      sast:
        String(sast.hour).padStart(2, "0") +
        ":" +
        String(sast.minute).padStart(2, "0") +
        ":" +
        String(sast.second).padStart(2, "0"),
      sastDate: sast.weekday + " " + sast.day + "/" + sast.month + "/" + sast.year,
      fxClosed: fxClosed,
      openSessions: openNames,
      overlap: overlap,
      label: fxClosed
        ? "FX weekend close"
        : openNames.length
          ? openNames.join(" · ")
          : "Between sessions",
      sessions: sessions
    };
  }

  return { SESSIONS: SESSIONS, snapshot: snapshot, isWeekendClosed: isWeekendClosed, zonedParts: zonedParts };
});
