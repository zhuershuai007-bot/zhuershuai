const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);
const dayOfYear = day => day - dayAt(partsOf(day).year, 1, 1) + 1;
const monthGrid = (year, month, firstWeekday = 0) => { const first = weekOf(dayAt(year, month, 1), firstWeekday)[0], weeks = Math.ceil((dayAt(year, month + 1, 1) - first) / 7); return Array.from({ length: weeks }, (_, w) => daysFrom(first + w * 7, 7).map(day => ({ day, n: partsOf(day).n, inMonth: partsOf(day).month === (month + 11) % 12 + 1 }))); };

const INK = { light: "#14181F", dark: "#F1F4F8" }, GRAY = { light: "#14181FB3", dark: "#F1F4F8B3" }, GROUND = { light: "#FFFFFF", dark: "#14181F" }, BLUE = { light: "#1769E0", dark: "#6BA8FF" };
const WEEK = "日一二三四五六";

// The wall clock of the iPhone's zone at ctx.now, and the day as a whole number.
const CLOCKS = new Map();
const clockOf = ctx => {
  const zone = ctx.timeZone;
  if (!CLOCKS.has(zone)) CLOCKS.set(zone, new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  const p = {};
  for (const { type, value } of CLOCKS.get(zone).formatToParts(new Date(ctx.now))) p[type] = +value;
  const day = dayAt(p.year, p.month, p.day), hour = p.hour % 24;
  return { ...partsOf(day), day, hour, minute: p.minute, midnight: Math.floor(ctx.now / 1000) * 1000 - (hour * 3600 + p.minute * 60 + p.second) * 1000 };
};
// The lunar date by the system's Chinese calendar: "十一月十八". Empty if the system gives none.
const lunarOf = day => {
  try {
    const p = {};
    for (const { type, value } of new Intl.DateTimeFormat("zh-CN-u-ca-chinese", { timeZone: "UTC", month: "long", day: "numeric" }).formatToParts(new Date(day * DAY))) p[type] = value;
    const n = parseInt(p.day, 10), d = "一二三四五六七八九十";
    const name = !n ? p.day : n <= 10 ? "初" + d[n - 1] : n < 20 ? "十" + d[n - 11] : n === 20 ? "二十" : n < 30 ? "廿" + d[n - 21] : "三十";
    return /月$/.test(p.month) ? p.month + name : "";
  } catch (e) { return ""; }
};
const two = n => String(n).padStart(2, "0");
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const gray = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const time = (ctx, c, font, o = {}) => Text(two(c.hour) + ":" + two(c.minute), { liveClock: ctx.timeZone, font, weight: "bold", color: INK, lineLimit: 1, minScale: 0.6, accentable: true, maxWidth: "infinity", frameAlign: "leading", ...o });
const dateOf = c => c.month + "月" + c.n + "日 周" + WEEK[c.weekday];
// One cell for each hour of the day: the hours that are over are solid, the one that runs has a ring.
const hours = (c, columns, o = {}) => Dots({ data: Array.from({ length: 24 }, (_, i) => (i < c.hour ? 1 : 0)), today: c.hour, columns, gap: 0.3, shape: "rounded", color: BLUE, maxWidth: "infinity", label: "今天已过" + c.hour + "小时", ...o });

const hero = (ctx, c, side) => VStack({ align: "leading", spacing: 2, maxWidth: "infinity", frameAlign: "leading" },
  HStack({ spacing: 8 }, t(dateOf(c), 17, "semibold", { maxWidth: "infinity", frameAlign: "leading" }), side ? gray(side) : null),
  time(ctx, c, 48, { height: 58 }));
const dayBar = c => VStack({ spacing: 4 }, hours(c, 24, { height: 12 }),
  HStack({ spacing: 0 }, gray("0时", 13), Spacer(), gray("今天已过 " + c.hour + " 小时", 13), Spacer(), gray("24时", 13)));
const month = (c, row) => VStack({ spacing: 0 },
  HStack({ spacing: 0, height: 20 }, [1, 2, 3, 4, 5, 6, 0].map(d => gray(WEEK[d], 13, { maxWidth: "infinity" }))),
  monthGrid(c.year, c.month, 1).map(week => HStack({ spacing: 0, height: row }, week.map(d => {
    const today = d.day === c.day;
    return t(d.n, 13, today ? "bold" : "regular", { width: 24, height: 24, margin: { horizontal: 0 }, hidden: !d.inMonth, color: today ? GROUND : INK, ...(today ? { background: BLUE, clip: "circle" } : {}) });
  }).flatMap((cell, i) => (i ? [Spacer({ minLength: 0 }), cell] : [Spacer({ minLength: 0, maxWidth: 9 }), cell])).concat(Spacer({ minLength: 0, maxWidth: 9 })))));
const year = c => {
  const total = dayAt(c.year + 1, 1, 1) - dayAt(c.year, 1, 1), done = dayOfYear(c.day);
  return VStack({ spacing: 8 },
    HStack({ spacing: 8 }, t(c.year + "年第 " + done + " 天", 15, "semibold", { maxWidth: "infinity", frameAlign: "leading" }), gray("还剩 " + (total - done) + " 天")),
    Dots({ data: Array.from({ length: total }, (_, i) => (i < done ? 1 : 0)), columns: 31, gap: 0.3, shape: "rounded", color: BLUE, maxWidth: "infinity", height: 112, label: c.year + "年已过" + done + "天" }));
};

widget = {
  layout: 2,
  initialState: {},
  refreshMinutes: 360,
  // The hour cells and the date change on the full hour. The digits run by themselves.
  timeline(ctx) {
    const c = clockOf(ctx), next = c.midnight + (c.hour + 1) * 3600000;
    return Array.from({ length: 14 }, (_, i) => ({ at: next + i * 3600000 + 500, state: {} }));
  },
  render(ctx) {
    const c = clockOf(ctx), lunar = lunarOf(c.day), f = ctx.family, gap = Spacer({ minLength: 0 });
    const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: BLUE, color: INK, padding: 4, spacing: 0, align: "leading", ...FULL };
    if (f === "small") return VStack(root, t(dateOf(c), 15, "semibold"), time(ctx, c, 34, { height: 42 }), gray(lunar && "农历" + lunar, 13), gap, hours(c, 12, { height: 20 }));
    if (f === "medium") return VStack(root, hero(ctx, c, lunar && "农历" + lunar), gap, dayBar(c));
    if (f === "extraWide") return HStack({ ...root, spacing: 32, align: "top" },
      VStack({ spacing: 0, ...FULL }, hero(ctx, c, lunar && "农历" + lunar), gap, dayBar(c), gap, year(c)),
      VStack({ spacing: 8, align: "leading", ...FULL, frameAlign: "topLeading" }, t(c.year + "年" + c.month + "月", 15, "semibold"), month(c, monthGrid(c.year, c.month, 1).length > 5 ? 44 : 52)));
    const rows = monthGrid(c.year, c.month, 1).length;
    return VStack(root, hero(ctx, c, lunar && "农历" + lunar), gap, dayBar(c), gap, month(c, rows > 5 ? 26 : 31), f === "extraLarge" ? gap : null, f === "extraLarge" ? year(c) : null);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const c = clockOf(ctx); return Gauge({ value: c.hour, min: 0, max: 24, valueLabel: "周" + WEEK[c.weekday], label: "今天已过" + c.hour + "小时", style: "circularCapacity" }); },
    // iOS already shows hours and minutes above, so this one runs with seconds: a count up from midnight. In the first hour a count has no hour digit, so the plain clock stands in.
    rectangular: ctx => {
      const c = clockOf(ctx), big = { font: 28, weight: "bold", lineLimit: 1, minScale: 0.6, maxWidth: "infinity", frameAlign: "leading" };
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
        c.hour ? Text({ timerInterval: [c.midnight, c.midnight + DAY], countsDown: false, monospacedDigit: true, ...big }) : Text("00:" + two(c.minute), { liveClock: ctx.timeZone, ...big }),
        Text(["周" + WEEK[c.weekday], lunarOf(c.day)].filter(Boolean).join(" "), { font: 15, lineLimit: 1, minScale: 0.6 }));
    },
    inline: ctx => { const c = clockOf(ctx), l = lunarOf(c.day); return Text(l ? "农历" + l : dateOf(c)); },
  },
};
