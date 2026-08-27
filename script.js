/* 日本旅行工作台 · 渲染与交互（数据在 data.js 密文 / itinerary.json，需密码解锁） */
(function () {
  "use strict";

  /* ===== 密码门：解密数据后启动应用（WebCrypto AES-256-GCM + PBKDF2） ===== */
  var PW_KEY = "jt_pw";
  var te = (window.TextEncoder ? new TextEncoder() : null);

  function b64ToBuf(b64) {
    var bin = atob(b64), len = bin.length, buf = new Uint8Array(len);
    for (var i = 0; i < len; i++) buf[i] = bin.charCodeAt(i);
    return buf;
  }

  function decryptData(password, enc) {
    return crypto.subtle.importKey(
      "raw", te.encode(password), "PBKDF2", false, ["deriveKey"]
    ).then(function (km) {
      return crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: b64ToBuf(enc.salt), iterations: enc.iter, hash: "SHA-256" },
        km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    }).then(function (key) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBuf(enc.iv) }, key, b64ToBuf(enc.ct));
    }).then(function (pt) {
      return JSON.parse(new TextDecoder().decode(pt));
    });
  }

  function fillUiText(D) {
    var ui = D.ui || {};
    if (ui.docTitle) document.title = ui.docTitle;
    var main = document.querySelector(".tt-main");
    if (main && ui.mainTitle) main.textContent = ui.mainTitle;
    var fl = document.querySelector(".trip-title .flag");
    if (fl && ui.flag) fl.textContent = ui.flag;
    var sub = document.getElementById("hdrSub");
    if (sub && ui.subtitle) sub.textContent = ui.subtitle;
    var ft = document.querySelector(".app-footer");
    if (ft && ui.footer) ft.textContent = ui.footer;
  }

  function showGate(badPw) {
    document.title = "行程工作台";
    var app = document.querySelector(".app-header");
    if (app) app.style.display = "none";
    var nav = document.getElementById("mainNav");
    if (nav) nav.style.display = "none";
    var ft = document.querySelector(".app-footer");
    if (ft) ft.style.display = "none";
    var qb = document.getElementById("quickBtn");
    if (qb) qb.style.display = "none";
    var v = document.getElementById("view");
    v.innerHTML =
      '<div class="gate-card">' +
      '<div class="gate-icon">🔐</div>' +
      '<div class="gate-title">行程工作台</div>' +
      '<div class="gate-sub">内容已加密，请输入访问密码</div>' +
      '<input type="password" id="gatePw" class="gate-input" placeholder="访问密码" autocomplete="off">' +
      '<button id="gateGo" class="gate-btn">解 锁</button>' +
      (badPw ? '<div class="gate-err">密码不正确，请重试</div>' : "") +
      '<div class="gate-tip">密码错误或更换设备时需重新输入</div>' +
      '</div>';
    var inp = document.getElementById("gatePw");
    var go = function () {
      var pw = inp.value;
      if (!pw) { inp.focus(); return; }
      v.innerHTML = '<div class="gate-card"><div class="gate-sub" style="margin:20px 0">解密中…</div></div>';
      decryptData(pw, window.ITINERARY_ENC).then(function (D) {
        try { localStorage.setItem(PW_KEY, pw); } catch (e) {}
        fillUiText(D);
        var h = document.querySelector(".app-header"); if (h) h.style.display = "";
        var n = document.getElementById("mainNav"); if (n) n.style.display = "";
        var f = document.querySelector(".app-footer"); if (f) f.style.display = "";
        var b = document.getElementById("quickBtn"); if (b) b.style.display = "";
        startApp(D);
      }).catch(function () {
        showGate(true);
      });
    };
    document.getElementById("gateGo").onclick = go;
    inp.onkeydown = function (e) { if (e.key === "Enter") go(); };
    setTimeout(function () { inp.focus(); }, 50);
  }

  function bootEncrypted() {
    var saved = null;
    try { saved = localStorage.getItem(PW_KEY); } catch (e) {}
    var tryPw = function (pw) {
      decryptData(pw, window.ITINERARY_ENC).then(function (D) {
        fillUiText(D);
        startApp(D);
      }).catch(function () {
        try { localStorage.removeItem(PW_KEY); } catch (e) {}
        showGate(true);
      });
    };
    if (saved) { tryPw(saved); } else { showGate(false); }
  }

  /* ===== 应用主体 ===== */
  function startApp(D) {

  /* ---------- 工具 ---------- */
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function localDateStr(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function nowMinutes() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function parseMin(t) {
    if (!t) return null;
    var m = /(\d{1,2})[:：](\d{2})/.exec(String(t));
    if (!m) return null;
    var h = parseInt(m[1], 10), mm = parseInt(m[2], 10);
    if (h > 23 || mm > 59) return null;
    return h * 60 + mm;
  }
  function fmtMin(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function byId(id) { for (var i = 0; i < D.days.length; i++) if (D.days[i].id === id) return D.days[i]; return null; }
  function lsGet(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function toggleIn(arr, v) { var i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); return arr; }

  /* ---------- 状态 ---------- */
  var todayStr = localDateStr(new Date());
  var start = D.meta.startDate, end = D.meta.endDate;
  var phase = todayStr < start ? "before" : (todayStr > end ? "after" : "during");
  var actualDayId = null;
  for (var i = 0; i < D.days.length; i++) if (D.days[i].date === todayStr) actualDayId = D.days[i].id;

  var state = {
    tab: "today",
    dayId: phase === "before" ? 1 : (phase === "after" ? D.days.length : actualDayId),
    planKey: lsGet("jt_plan", "A"),
    quick: false
  };

  /* ---------- 顶部时钟与进度 ---------- */
  function tickClock() {
    var d = new Date();
    $("#clock").textContent = pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function renderProgress() {
    var lbl = $("#progressLabel"), fill = $("#progressFill");
    if (phase === "before") {
      var diff = Math.round((new Date(start + "T00:00:00") - new Date(todayStr + "T00:00:00")) / 86400000);
      lbl.textContent = "日本旅行 出发倒计时 " + diff + " 天（8/29 启程 · 共 8 天）";
      fill.style.width = "0%";
    } else if (phase === "after") {
      lbl.textContent = "日本旅行 已完成 · DAY 8 / 8";
      fill.style.width = "100%";
    } else {
      lbl.textContent = "日本旅行 DAY " + actualDayId + " / " + D.meta.totalDays;
      fill.style.width = (actualDayId / D.meta.totalDays * 100) + "%";
    }
    $("#hdrSub").textContent = D.meta.subtitle + " · " + D.meta.travelers + "人";
  }

  /* ---------- 时间轴拼装 ---------- */
  function mergedTimeline(day) {
    if (day.weatherPlans) {
      var wp = day.weatherPlans;
      var opt = null;
      for (var i = 0; i < wp.options.length; i++) if (wp.options[i].key === state.planKey) opt = wp.options[i];
      if (!opt) opt = wp.options[0];
      var before = opt.before !== undefined ? opt.before : (wp.commonBefore || []);
      return before.concat(opt.timeline, wp.commonAfter || []);
    }
    if (day.disney) return (day.disney.enter || []).concat(day.disney.return || []);
    return day.timeline || [];
  }

  /* ---------- 下一步行动 ---------- */
  function nextAction(day) {
    var tl = mergedTimeline(day);
    var nm = nowMinutes();
    // 正在进行的区间
    for (var i = 0; i < tl.length; i++) {
      var s = parseMin(tl[i].time), e = parseMin(tl[i].end);
      if (s != null && e != null && nm >= s && nm <= e) return { item: tl[i], idx: i, active: true, prev: tl[i - 1] };
    }
    for (var j = 0; j < tl.length; j++) {
      var t = parseMin(tl[j].time);
      if (t != null && t >= nm) return { item: tl[j], idx: j, active: false, prev: tl[j - 1] };
    }
    return null;
  }

  function nextActionCard(day) {
    var isRealToday = phase === "during" && day.id === actualDayId;
    var na = nextAction(day);
    if (!na) {
      var nxt = byId(Math.min(day.id + 1, D.days.length));
      var info = nxt ? "明天：" + esc(nxt.dateLabel + " " + nxt.title) : "行程全部结束，一路顺风！";
      return '<div class="next-card"><div class="nc-label">下一步</div><div class="nc-title" style="font-size:18px">今日时间节点已完成 ✔</div><div class="nc-sub">' + info + '</div></div>';
    }
    var label = isRealToday ? "下一步" : "当天首项（预览）";
    var t = parseMin(na.item.time);
    var prevTip = "";
    if (na.prev && parseMin(na.prev.time) != null && !na.active) {
      prevTip = '<div class="nc-early">建议提前 ' + esc(na.prev.time) + ' · ' + esc(na.prev.title) + '</div>';
    }
    if (na.active) prevTip = '<div class="nc-early" style="background:var(--green-soft);color:var(--green)">此项正在进行中（' + esc(na.item.time) + "—" + esc(na.item.end || "") + '）</div>';
    return '<div class="next-card"><div class="nc-label">' + label + '</div>' +
      '<div class="nc-time">' + (t != null ? fmtMin(t) : esc(na.item.time)) + '</div>' +
      '<div class="nc-title">' + esc(na.item.icon || "") + " " + esc(na.item.title) + '</div>' +
      (na.item.place ? '<div class="nc-sub">📍 ' + esc(na.item.place) + '</div>' : "") +
      (na.item.note ? '<div class="nc-sub">' + esc(na.item.note) + '</div>' : "") +
      prevTip + '</div>';
  }

  /* ---------- 天气 ---------- */
  var weatherCache = {};
  function weatherText(code) {
    if (code === 0) return "晴 ☀️";
    if (code === 1 || code === 2) return "少云 / 多云 ⛅";
    if (code === 3) return "阴 ☁️";
    if (code === 45 || code === 48) return "有雾 🌫";
    if (code >= 51 && code <= 57) return "毛毛雨 🌦";
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "雨 🌧";
    if (code >= 71 && code <= 77) return "雪 ❄️";
    if (code >= 95) return "雷暴 ⛈";
    return "—";
  }
  function weatherAdvice(code) {
    if (code === 0 || code === 1) return "能见度可能较好，可考虑方案A（大室山），以现场实况为准";
    if (code === 2 || code === 3 || code === 45 || code === 48) return "多云或薄雾，可考虑方案B（城崎海岸），以现场实况为准";
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "有降雨，注意公交与步道情况，倾向方案B或提前安排";
    if (code >= 95) return "雷暴预警，请认真考虑方案C（详见今日方案选择）";
    return "";
  }
  function loadWeather(day, mountEl) {
    var key = day.date + "_" + day.lat;
    if (weatherCache[key]) { mountEl.innerHTML = weatherCache[key]; return; }
    mountEl.innerHTML = '<span class="muted">正在获取天气参考…</span>';
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + day.lat + "&longitude=" + day.lon +
      "&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FTokyo&forecast_days=10";
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var html;
      try {
        var cur = j.current || {};
        var dIdx = (j.daily && j.daily.time) ? j.daily.time.indexOf(day.date) : -1;
        var dayCode = dIdx >= 0 ? j.daily.weather_code[dIdx] : null;
        var code = dayCode != null ? dayCode : cur.weather_code;
        html = "<b>今日天气参考</b>：" + weatherText(code) +
          (cur.temperature_2m != null ? " · 气温约 " + Math.round(cur.temperature_2m) + "°C" : "") +
          (dIdx >= 0 && j.daily.temperature_2m_max ? "（" + Math.round(j.daily.temperature_2m_min[dIdx]) + " ~ " + Math.round(j.daily.temperature_2m_max[dIdx]) + "°C）" : "") +
          (cur.wind_speed_10m != null ? " · 风速 " + Math.round(cur.wind_speed_10m) + " km/h" : "");
        if (day.weatherPlans && code != null) html += "<br>👉 " + weatherAdvice(code);
        html += "<br><span class='small'>※ 天气仅为参考，请以当天 Google Maps / 天气预报为准；行程以原计划为准，不自动修改。</span>";
      } catch (e) { html = fallbackWeather(); }
      weatherCache[key] = html;
      mountEl.innerHTML = html;
    }).catch(function () {
      mountEl.innerHTML = fallbackWeather();
    });
  }
  function fallbackWeather() {
    return "<b>今日天气</b>：无法联网获取实时天气。<br><span class='small'>请根据当天 Google Maps / 天气预报确认。（本工作台不虚构天气信息）</span>";
  }

  /* ---------- 今天页 ---------- */
  function renderToday() {
    var day = byId(state.dayId);
    var v = $("#view");
    var isRealToday = phase === "during" && day.id === actualDayId;
    var html = "";

    /* 日期切换 */
    html += '<div class="quick-jump">' +
      '<button id="jumpToday" ' + (phase !== "during" ? "disabled" : "") + '>📌 今天</button>' +
      '<button id="jumpTmr" ' + (phase !== "during" || actualDayId >= D.days.length ? "disabled" : "") + '>➡️ 明天</button>' +
      '</div>';
    html += '<div class="day-switch">' +
      '<button class="arrow" id="prevDay" ' + (day.id <= 1 ? "disabled" : "") + '>◀</button>' +
      '<div style="text-align:center"><div style="font-weight:800;font-size:16px">DAY ' + day.id + ' · ' + esc(day.dateLabel) + ' ' + esc(day.weekday) + '</div>' +
      '<div class="small muted">' + (isRealToday ? "正在旅途中" : "浏览其他日期") + '</div></div>' +
      '<button class="arrow" id="nextDay" ' + (day.id >= D.days.length ? "disabled" : "") + '>▶</button>' +
      '</div>';

    /* 头部卡片 */
    if (phase === "before" && day.id === 1) {
      html += '<div class="today-hero pre"><div class="th-date">' + esc(day.dateLabel) + ' ' + esc(day.weekday) + ' · 出发日</div>' +
        '<div class="th-day">DAY 1<small> / ' + D.meta.totalDays + '</small></div>' +
        '<div class="th-area">' + esc(day.area) + '</div>' +
        '<div class="th-hotel">🏨 今晚：' + esc(day.hotel) + '</div></div>';
    } else {
      html += '<div class="today-hero"><div class="th-date">' + esc(day.dateLabel) + '｜' + esc(day.weekday) + '</div>' +
        '<div class="th-day">DAY ' + day.id + '<small> / ' + D.meta.totalDays + '</small></div>' +
        '<div class="th-area">' + esc(day.area) + '</div>' +
        '<div class="th-hotel">🏨 今晚：' + esc(day.hotel) + '</div></div>';
    }

    /* 天气参考 */
    html += '<div class="weather-box" id="weatherBox"></div>';

    /* 今日重点（统一按时间顺序排序；无法解析时间的截止类提醒自动沉底） */
    html += '<div class="card"><h3>🎯 今日重点</h3><div class="focus-list">';
    var focusList = (day.keyTimes || []).slice().sort(function (a, b) {
      var ma = parseMin(a.time), mb = parseMin(b.time);
      if (ma == null && mb == null) return 0;
      if (ma == null) return 1;
      if (mb == null) return -1;
      return ma - mb;
    });
    focusList.forEach(function (k) {
      html += '<div class="focus-item lv-' + k.level + '"><span class="fi-time">' + esc(k.time) + '</span><span><span class="fi-text">' +
        (k.level === "red" ? "🔴" : k.level === "orange" ? "🟠" : "🟡") + " " + esc(k.text) + '</span>' +
        (k.note ? '<div class="fi-note">' + esc(k.note) + '</div>' : "") + '</span></div>';
    });
    html += '</div></div>';

    /* 下一步行动 */
    html += nextActionCard(day);

    /* Day6 方案选择 */
    if (day.weatherPlans) {
      html += '<div class="section-title">☀️ 今日方案选择（' + esc(day.weatherPlans.decision) + '）</div><div class="plan-selector">';
      day.weatherPlans.options.forEach(function (o) {
        html += '<button class="plan-btn ' + (state.planKey === o.key ? "active" : "") + '" data-plan="' + o.key + '">' +
          '<span class="pb-emoji">' + o.emoji + '</span><span><div class="pb-title">' + esc(o.title) + '</div>' +
          '<div class="pb-cond">' + esc(o.condition) + '</div></span></button>';
      });
      html += '</div>';
    }

    /* Disney Mode */
    if (day.disney) { html += renderDisney(day); }
    else { html += renderTimeline(day, isRealToday); }

    /* 今日交通 */
    var trans = (day.transports || []).concat(day.majorTransports || []);
    if (trans.length) {
      html += '<div class="section-title">🚆 今日交通</div>';
      trans.forEach(function (t) { html += t.car ? renderMajor(t) : renderTrans(t); });
    }

    /* 今日餐饮 */
    html += renderFoodToday(day);

    v.innerHTML = html;

    /* 挂事件 */
    $("#prevDay").onclick = function () { if (state.dayId > 1) { state.dayId--; switchTab("today", true); } };
    $("#nextDay").onclick = function () { if (state.dayId < D.days.length) { state.dayId++; switchTab("today", true); } };
    var jt = $("#jumpToday"); if (jt) jt.onclick = function () { state.dayId = actualDayId; switchTab("today", true); };
    var jtm = $("#jumpTmr"); if (jtm) jtm.onclick = function () { state.dayId = Math.min(actualDayId + 1, D.days.length); switchTab("today", true); };
    document.querySelectorAll(".plan-btn").forEach(function (b) {
      b.onclick = function () { state.planKey = b.getAttribute("data-plan"); lsSet("jt_plan", state.planKey); switchTab("today", true); };
    });
    loadWeather(day, $("#weatherBox"));
    bindDisney();
  }

  function renderTimeline(day, isRealToday) {
    var tl = mergedTimeline(day);
    var nm = nowMinutes();
    var html = '<div class="section-title">📋 今日时间轴</div><div class="timeline">';
    tl.forEach(function (it) {
      var t = parseMin(it.time);
      var past = isRealToday && t != null && t < nm && !(it.end && parseMin(it.end) >= nm);
      html += '<div class="tl-item ' + (it.alert ? "lv-" + it.alert : "") + (past ? " past" : "") + '">' +
        '<div class="tl-time"><div class="t-main">' + esc(it.time) + '</div>' + (it.end ? '<div class="t-end">至 ' + esc(it.end) + '</div>' : "") + '</div>' +
        '<div class="tl-dot"></div><div class="tl-card">' +
        '<div class="tl-title">' + (it.icon ? it.icon + " " : "") + esc(it.title) +
        (it.alert === "red" ? '<span class="tag tag-red">不可错过</span>' : it.alert === "orange" ? '<span class="tag tag-orange">注意</span>' : "") + '</div>' +
        (it.place ? '<div class="tl-place">📍 ' + esc(it.place) + '</div>' : "");
      if (it.transId) {
        var tr = null; (day.transports || []).forEach(function (x) { if (x.id === it.transId) tr = x; });
        if (tr) html += '<div class="tl-trans">🚇 ' + esc(tr.line) + (tr.direction ? " · " + esc(tr.direction) : "") + (tr.platform ? " · " + esc(tr.platform) : "") + (tr.exit ? " · " + esc(tr.exit) : "") + '</div>';
      }
      if (it.note) html += '<div class="tl-note">' + esc(it.note) + '</div>';
      html += '</div></div>';
    });
    html += '</div>';
    return html;
  }

  /* ---------- Disney Mode ---------- */
  function renderDisney(day) {
    var dz = day.disney;
    var playDone = lsGet("jt_disney_done", []);
    var dpaGot = lsGet("jt_disney_dpa", []);
    var html = '<div class="disney-banner">🏰 Disney Mode · 东京迪士尼海洋</div>';

    html += '<div class="section-title">✅ 入园前 Checklist</div><div class="card" data-checkgroup="dz-pre">';
    dz.preChecklist.forEach(function (c, i) {
      html += '<div class="checkline ' + (playDone.indexOf("pre" + i) >= 0 ? "done" : "") + '" data-ck="pre' + i + '"><span class="ck-box"></span><span class="ck-text">' + esc(c) + '</span></div>';
    });
    html += '</div>';

    html += '<div class="section-title">🎫 DPA 抢购顺序（保持攻略原顺序）</div>';
    dz.dpaOrder.forEach(function (p, i) {
      var got = dpaGot.indexOf(i) >= 0;
      html += '<div class="dpa-item ' + (got ? "got" : "") + '"><span class="dp-idx">' + (i + 1) + '</span>' +
        '<span class="dp-name">' + esc(p.name) + (p.note ? '<div class="small muted">' + esc(p.note) + '</div>' : "") + '</span>' +
        '<span class="dp-slot">' + esc(p.slot) + '</span>' +
        '<button class="dp-toggle" data-dpa="' + i + '">' + (got ? "已抢✅" : "待抢") + '</button></div>';
    });

    html += '<div class="section-title">🎢 项目游玩顺序（点击✅已完成，自动置灰下沉）</div>';
    var undone = [], doneArr = [];
    dz.playOrder.forEach(function (p, i) { (playDone.indexOf(i) >= 0 ? doneArr : undone).push({ p: p, i: i }); });
    function playRow(o) {
      var isDone = playDone.indexOf(o.i) >= 0;
      return '<div class="play-item ' + (isDone ? "completed" : "") + '"><span class="pl-mode ' + (o.p.mode === "DPA" || o.p.mode === "DPA/排队" ? "dpa" : "") + '">' + esc(o.p.mode) + '</span>' +
        '<span class="pl-name">' + esc(o.p.name) + '<div class="pl-note">' + esc(o.p.note || "") + '</div></span>' +
        '<button class="pl-done" data-play="' + o.i + '">' + (isDone ? "已完成" : "完成") + '</button></div>';
    }
    html += undone.map(playRow).join("") + doneArr.map(playRow).join("");

    html += '<div class="section-title">🍽 餐饮与补水提醒</div><div class="card"><ul class="memo-list">';
    dz.diningTips.forEach(function (t) { html += '<li><span class="dot">•</span>' + esc(t) + '</li>'; });
    html += '</ul></div>';

    html += '<div class="section-title">🚃 出发与返程</div><div class="timeline">';
    dz.enter.concat(dz.return).forEach(function (it) {
      html += '<div class="tl-item ' + (it.alert ? "lv-" + it.alert : "") + '"><div class="tl-time"><div class="t-main">' + esc(it.time) + '</div>' + (it.end ? '<div class="t-end">至 ' + esc(it.end) + '</div>' : "") + '</div>' +
        '<div class="tl-dot"></div><div class="tl-card"><div class="tl-title">' + (it.icon ? it.icon + " " : "") + esc(it.title) +
        (it.alert === "red" ? '<span class="tag tag-red">不可错过</span>' : it.alert === "orange" ? '<span class="tag tag-orange">注意</span>' : "") + '</div>' +
        (it.note ? '<div class="tl-note">' + esc(it.note) + '</div>' : "") + '</div></div>';
    });
    html += '</div>';
    return html;
  }

  function bindDisney() {
    document.querySelectorAll(".dp-toggle").forEach(function (b) {
      b.onclick = function () {
        var arr = lsGet("jt_disney_dpa", []);
        toggleIn(arr, parseInt(b.getAttribute("data-dpa"), 10));
        lsSet("jt_disney_dpa", arr);
        switchTab("today", true);
      };
    });
    document.querySelectorAll(".pl-done").forEach(function (b) {
      b.onclick = function () {
        var arr = lsGet("jt_disney_done", []);
        toggleIn(arr, parseInt(b.getAttribute("data-play"), 10));
        lsSet("jt_disney_done", arr);
        switchTab("today", true);
      };
    });
    document.querySelectorAll('.card[data-checkgroup="dz-pre"] .checkline').forEach(function (line) {
      line.onclick = function () {
        var arr = lsGet("jt_disney_done", []);
        toggleIn(arr, line.getAttribute("data-ck"));
        lsSet("jt_disney_done", arr);
        switchTab("today", true);
      };
    });
  }

  /* ---------- 交通卡片 ---------- */
  function renderTrans(t) {
    var html = '<div class="trans-card"><div class="tc-route">' + (t.icon || "🚇") + " " + esc(t.from) + '<span class="arrow-r">→</span>' + esc(t.to) + '</div>';
    if (t.line) html += '<div class="tc-line">' + esc(t.line) + '</div>';
    html += '<div class="tc-grid">';
    if (t.direction) html += '<div><div class="g-label">方向</div><div class="g-val">' + esc(t.direction) + '</div></div>';
    if (t.platform) html += '<div><div class="g-label">站台</div><div class="g-val">' + esc(t.platform) + '</div></div>';
    if (t.exit) html += '<div><div class="g-label">出入口</div><div class="g-val">' + esc(t.exit) + '</div></div>';
    if (t.after) html += '<div style="grid-column:1/-1"><div class="g-label">之后</div><div class="g-val">' + esc(t.after) + '</div></div>';
    html += '</div>';
    if (t.note) html += '<div class="tc-note">' + esc(t.note) + '</div>';
    html += '</div>';
    return html;
  }
  function renderMajor(t) {
    var html = '<div class="major-card"><div class="mc-name">' + (t.icon || "🚄") + " " + esc(t.name) + '</div>' +
      '<div class="mc-dep">' + esc(t.depTime) + '</div>' +
      '<div class="mc-route">' + esc(t.from) + ' → ' + esc(t.to) + (t.arrTime ? "（" + esc(t.arrTime) + " 抵达）" : "") + '</div>' +
      '<div class="mc-grid">';
    if (t.car) html += '<div><div class="g-label">车厢</div><div class="g-val">' + esc(t.car) + '</div></div>';
    if (t.seat) html += '<div><div class="g-label">座位</div><div class="g-val">' + esc(t.seat) + '</div></div>';
    if (t.lastCheck) html += '<div style="grid-column:1/-1"><div class="g-label">最晚时间</div><div class="g-val">' + esc(t.lastCheck) + '</div></div>';
    html += '</div>';
    if (t.note) html += '<div class="mc-note">' + esc(t.note) + '</div>';
    html += '</div>';
    return html;
  }

  /* ---------- 今日餐饮 ---------- */
  function renderFoodToday(day) {
    var dateStr = day.date;
    var booked = D.dining.booked.filter(function (f) { return f.date === dateStr; });
    var rec = D.dining.recommended.filter(function (f) { return f.date === dateStr; });
    var html = '<div class="section-title">🍣 今日餐饮</div>';
    if (!booked.length && !rec.length) { html += '<div class="card"><span class="muted">今日无特别安排</span></div>'; return html; }
    if (booked.length) {
      html += '<div class="card"><h3>✅ 今日已预约</h3>';
      booked.forEach(function (f) {
        html += '<div class="food-item booked"><span class="f-name">🍣 ' + esc(f.name) + '</span><span class="f-meta">' + esc(f.area) + " · " + esc(f.time) + (f.code ? " · " + esc(f.code) : "") + '</span></div>';
      });
      html += '</div>';
    }
    if (rec.length) {
      html += '<div class="card"><h3>📌 主要推荐 / 备选</h3>';
      rec.forEach(function (f) {
        html += '<div class="food-item"><span class="f-name">' + esc(f.name) + '</span><span class="f-meta">' + esc((f.meal || "") + " · " + f.cuisine) + '</span>' + (f.rating ? '<span class="f-rate">★' + esc(f.rating) + '</span>' : "") + '</div>';
      });
      html += '</div>';
    }
    return html;
  }

  /* ---------- 全部行程 ---------- */
  function renderAll() {
    var open = lsGet("jt_all_open", [state.dayId]);
    var html = "";
    D.days.forEach(function (day) {
      var isOpen = open.indexOf(day.id) >= 0;
      var isToday = phase === "during" && day.id === actualDayId;
      html += '<div class="all-day-card ' + (isOpen ? "open" : "") + (isToday ? "today" : "") + '" data-day="' + day.id + '">' +
        '<div class="ad-head"><div class="ad-badge"><span class="b-day">DAY</span><span class="b-num">' + day.id + '</span></div>' +
        '<div><div class="ad-title">' + esc(day.title) + (isToday ? ' <span class="tag tag-blue">今天</span>' : "") + '</div>' +
        '<div class="ad-sub">' + esc(day.dateLabel) + " " + esc(day.weekday) + " · " + esc(day.hotel) + '</div></div>' +
        '<span class="ad-arrow">▾</span></div><div class="ad-body">';
      var tl = mergedTimeline(day);
      tl.slice(0, 8).forEach(function (it) {
        html += '<div class="mini-tl"><span class="mt-time">' + esc(it.time) + '</span><span>' + esc(it.title) + '</span></div>';
      });
      if (tl.length > 8) html += '<div class="mini-tl muted">… 共 ' + tl.length + ' 个时间节点</div>';
      html += '<button class="ad-goto" data-goto="' + day.id + '">查看这一天 →</button></div></div>';
    });
    $("#view").innerHTML = html;
    document.querySelectorAll(".all-day-card .ad-head").forEach(function (h) {
      h.onclick = function () {
        var id = parseInt(h.parentElement.getAttribute("data-day"), 10);
        var arr = lsGet("jt_all_open", []);
        toggleIn(arr, id); lsSet("jt_all_open", arr);
        h.parentElement.classList.toggle("open");
      };
    });
    document.querySelectorAll(".ad-goto").forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); state.dayId = parseInt(b.getAttribute("data-goto"), 10); switchTab("today"); };
    });
  }

  /* ---------- 票券 ---------- */
  function renderTickets() {
    var groups = [
      { key: "booked", title: "✅ 已预约 / 已预订", cls: "st-booked" },
      { key: "todo", title: "⏳ 待办（需购买 / 需联系确认）", cls: "st-todo" },
      { key: "onsite", title: "🎟 现场购票", cls: "st-onsite" }
    ];
    var html = "";
    groups.forEach(function (g) {
      var list = D.reservations.filter(function (r) { return r.status === g.key; });
      if (!list.length) return;
      list.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
      html += '<div class="section-title">' + g.title + '</div>';
      list.forEach(function (r) {
        var dLabel = "";
        D.days.forEach(function (d) { if (d.date === r.date) dLabel = "DAY" + d.id + " " + d.dateLabel; });
        html += '<div class="res-card ' + g.cls + '"><div class="rc-top"><div class="rc-name">' + esc(r.name) + '</div>' +
          '<span class="tag ' + (r.status === "booked" ? "tag-green" : r.status === "todo" ? "tag-red" : "tag-blue") + '">' +
          (r.status === "booked" ? "✅已预约" : r.status === "todo" ? "待办" : "现场购票") + '</span></div>' +
          '<div class="rc-meta">' + esc(dLabel || r.date) + (r.time ? " · " + esc(r.time) : "") + (r.place ? " · 📍" + esc(r.place) : "") + ' · ' + esc(r.type) + '</div>' +
          (r.code ? '<div class="rc-code">预约号 ' + esc(r.code) + '</div>' : "") +
          (r.note ? '<div class="rc-note">' + esc(r.note) + '</div>' : "") + '</div>';
      });
    });
    $("#view").innerHTML = html || '<div class="empty">暂无预约信息</div>';
  }

  /* ---------- 交通 ---------- */
  function renderTransport() {
    var html = "";
    D.days.forEach(function (day) {
      var majors = day.majorTransports || [];
      var trans = day.transports || [];
      if (!majors.length && !trans.length) return;
      html += '<div class="section-title">DAY ' + day.id + ' · ' + esc(day.dateLabel) + " · " + esc(day.area) + '</div>';
      majors.forEach(function (t) { html += renderMajor(t); });
      trans.forEach(function (t) { html += renderTrans(t); });
    });
    $("#view").innerHTML = html || '<div class="empty">暂无交通信息</div>';
  }

  /* ---------- 餐饮 ---------- */
  function renderFood() {
    var html = "";
    var booked = D.dining.booked.slice().sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
    html += '<div class="section-title">✅ 全程已预约餐厅</div>';
    booked.forEach(function (f) {
      var dLabel = ""; D.days.forEach(function (d) { if (d.date === f.date) dLabel = "DAY" + d.id; });
      html += '<div class="food-item booked"><span class="f-name">🍣 ' + esc(f.name) + '</span><span class="f-meta">' + dLabel + " " + esc(f.date.slice(5).replace("-", "/")) + " " + esc(f.time) + " · " + esc(f.area) + (f.code ? " · " + esc(f.code) : "") + '</span>' + (f.rating ? '<span class="f-rate">★' + f.rating + '</span>' : "") + '</div>';
    });
    var byDate = {};
    D.dining.recommended.forEach(function (f) { (byDate[f.date] = byDate[f.date] || []).push(f); });
    html += '<div class="section-title">📌 主要推荐（按日期 · 餐段）</div>';
    Object.keys(byDate).sort().forEach(function (dt) {
      var dLabel = ""; D.days.forEach(function (d) { if (d.date === dt) dLabel = "DAY" + d.id + " " + d.dateLabel; });
      html += '<div class="meal-group"><div class="meal-date">' + dLabel + '</div>';
      byDate[dt].forEach(function (f) {
        html += '<div class="food-item"><span class="f-name">' + esc(f.name) + '</span><span class="f-meta">' + esc(f.meal) + " · " + esc(f.area) + " · " + esc(f.cuisine) + '</span>' + (f.rating ? '<span class="f-rate">★' + f.rating + '</span>' : "") + '</div>';
      });
      html += '</div>';
    });
    var byArea = {};
    D.dining.backup.forEach(function (f) { (byArea[f.area] = byArea[f.area] || []).push(f); });
    html += '<div class="section-title">🍴 附近备选（按区域）</div>';
    Object.keys(byArea).forEach(function (a) {
      html += '<div class="meal-group"><div class="meal-date">' + esc(a) + '</div>';
      byArea[a].forEach(function (f) {
        html += '<div class="food-item"><span class="f-name">' + esc(f.name) + '</span><span class="f-meta">' + esc(f.cuisine) + '</span>' + (f.rating ? '<span class="f-rate">★' + f.rating + '</span>' : "") + '</div>';
      });
      html += '</div>';
    });
    $("#view").innerHTML = html;
  }

  /* ---------- 购物 ---------- */
  function renderShopping() {
    var openAreas = lsGet("jt_shop_open", [D.shopping[0].area]);
    var html = "";
    D.shopping.forEach(function (g) {
      var isOpen = openAreas.indexOf(g.area) >= 0;
      html += '<div class="shop-area ' + (isOpen ? "open" : "") + '" data-area="' + esc(g.area) + '">' +
        '<div class="sa-head"><span>🛍️ ' + esc(g.area) + '（' + g.items.length + '）</span><span class="sa-arrow">▾</span></div><div class="sa-body">';
      g.items.forEach(function (it) {
        var pri = it.priority === "star" ? ["star", "⭐ 必去"] : it.priority === "maybe" ? ["maybe", "△ 待选"] : ["pass", "○ 顺路"];
        html += '<div class="shop-item"><span class="si-pri ' + pri[0] + '">' + pri[1] + '</span>' +
          '<span class="si-name">' + esc(it.name) + '<span class="si-note">' + esc(it.note || "") + '</span></span></div>';
      });
      html += '</div></div>';
    });
    html += '<div class="card"><span class="muted small">说明：⭐必去 仅标注 PDF 中明确写明『必去 / 一定要去』的店铺；△待选 为 PDF 明确标注；其余均为行程顺路安排。</span></div>';
    $("#view").innerHTML = html;
    document.querySelectorAll(".shop-area .sa-head").forEach(function (h) {
      h.onclick = function () {
        var area = h.parentElement.getAttribute("data-area");
        var arr = lsGet("jt_shop_open", []);
        toggleIn(arr, area); lsSet("jt_shop_open", arr);
        h.parentElement.classList.toggle("open");
      };
    });
  }

  /* ---------- 住宿 ---------- */
  function renderHotels() {
    var html = "";
    D.hotels.forEach(function (h) {
      html += '<div class="hotel-card"><div class="h-name">🏨 ' + esc(h.name) + '</div><div class="h-city">' + esc(h.city) + '</div>' +
        '<div class="h-dates"><span>入住 ' + esc(h.checkin.slice(5).replace("-", "/")) + '</span><span>退房 ' + esc(h.checkout.slice(5).replace("-", "/")) + '</span><span>' + esc(h.nights) + '</span></div>' +
        '<div class="h-row">🚉 <span>' + esc(h.transport) + '</span></div>' +
        '<div class="h-row">📌 <span>' + h.notes.map(esc).join("；") + '</span></div>' +
        '<div class="h-row">➡️ <span><b>离开后路线：</b>' + esc(h.nextRoute) + '</span></div></div>';
    });
    html += '<div class="section-title">🧳 全程行李流转</div><div class="card"><ul class="memo-list">';
    D.luggageFlow.forEach(function (l) { html += '<li><span class="dot">•</span><b>' + esc(l.date) + '：</b>' + esc(l.text) + '</li>'; });
    html += '</ul></div>';
    html += '<div class="card" style="border:1.5px solid var(--red);"><h3>❗ 不得寄入机场大箱的物品</h3><ul class="memo-list">' +
      D.notToShip.map(function (n) { return '<li><span class="dot" style="color:var(--red)">•</span>' + esc(n) + '</li>'; }).join("") + '</ul></div>';
    $("#view").innerHTML = html;
  }

  /* ---------- 备忘 ---------- */
  function renderMemo() {
    var html = "";
    html += '<div class="section-title">⚠️ 待确认事项（攻略内部存在出入，未擅自修改原计划）</div>';
    D.pending.forEach(function (p) {
      html += '<div class="pending-item"><div class="pd-title">❓ ' + esc(p.title) + '</div><div class="pd-detail">' + esc(p.detail) + '</div></div>';
    });
    html += '<div class="section-title">🧭 出发前检查清单（点击勾选）</div><div class="card" data-checkgroup="memo">';
    D.checklist.forEach(function (c) {
      html += '<div class="checklist-when">⏰ ' + esc(c.when) + '</div>';
      var doneArr = lsGet("jt_memo_done", []);
      c.items.forEach(function (it, i) {
        var key = c.when + "#" + i;
        html += '<div class="checkline ' + (doneArr.indexOf(key) >= 0 ? "done" : "") + '" data-mck="' + esc(key) + '"><span class="ck-box"></span><span class="ck-text">' + esc(it) + '</span></div>';
      });
    });
    html += '</div>';
    html += '<div class="section-title">🧳 行李流转方案</div><div class="card"><ul class="memo-list">' +
      D.luggageFlow.map(function (l) { return '<li><span class="dot">•</span><b>' + esc(l.date) + '：</b>' + esc(l.text) + '</li>'; }).join("") + '</ul></div>';
    html += '<div class="section-title">🚨 突发情况处理</div>';
    D.emergencies.forEach(function (e) {
      html += '<div class="card"><h3>⚠️ ' + esc(e.title) + '</h3><div class="muted" style="font-size:13.5px">' + esc(e.body) + '</div></div>';
    });
    html += '<div class="section-title">🈶 可直接复制使用的日语</div>';
    D.japanese.forEach(function (j) {
      html += '<div class="jp-item"><div class="jp-scene">' + esc(j.scene) + '</div><div class="jp-jp">' + esc(j.jp) + '</div><div class="jp-cn">🇨🇳 ' + esc(j.cn) + '</div></div>';
    });
    html += '<div class="section-title">🔗 官方信息复核入口</div><div class="card"><ul class="memo-list">' +
      D.officialLinks.map(function (o) { return '<li><span class="dot">•</span>' + esc(o) + '</li>'; }).join("") + '</ul></div>';
    $("#view").innerHTML = html;
    document.querySelectorAll('.card[data-checkgroup="memo"] .checkline').forEach(function (line) {
      line.onclick = function () {
        var arr = lsGet("jt_memo_done", []);
        toggleIn(arr, line.getAttribute("data-mck"));
        lsSet("jt_memo_done", arr);
        line.classList.toggle("done");
      };
    });
  }

  /* ---------- 快速查看模式 ---------- */
  function renderQuick() {
    var day = byId(state.dayId);
    var html = "";
    var na = nextAction(day);
    html += '<div class="card" style="border:2px solid var(--accent)"><h3>⏭ 下一步行动</h3>';
    if (phase === "before") {
      html += '<div class="muted">' + esc((D.quick && D.quick.beforeStart) || "旅行尚未开始。") + '</div>';
    } else if (na) {
      html += '<div style="font-size:28px;font-weight:800">' + esc(na.item.time) + '</div>' +
        '<div style="font-weight:800;font-size:16px">' + esc(na.item.title) + '</div>' +
        (na.item.place ? '<div class="muted">📍 ' + esc(na.item.place) + '</div>' : "");
    } else {
      html += '<div class="muted">今日时间节点已完成</div>';
    }
    html += '</div>';

    html += '<div class="card"><h3>🔴 绝对不能错过</h3><div class="focus-list">';
    var reds = day.keyTimes.filter(function (k) { return k.level === "red"; });
    if (!reds.length) html += '<div class="muted">今日无红色硬节点</div>';
    reds.forEach(function (k) { html += '<div class="focus-item lv-red"><span class="fi-time">' + esc(k.time) + '</span><span><span class="fi-text">' + esc(k.text) + '</span>' + (k.note ? '<div class="fi-note">' + esc(k.note) + '</div>' : "") + '</span></div>'; });
    html += '</div></div>';

    var majors = (day.majorTransports || []).slice();
    if (day.id === 6 && state.planKey !== "C") majors.unshift(null);
    html += '<div class="card"><h3>🚄 今日列车 / 长途交通</h3>';
    if (day.id === 6 || day.id === 5) {
      var extra = (D.quick && D.quick.extraTransports && D.quick.extraTransports[day.id]) || [];
      extra.forEach(function (x) {
        html += '<div class="focus-item lv-red" style="margin-bottom:6px"><span class="fi-time">' + esc(x.time) + '</span><span><span class="fi-text">' + esc(x.text) + '</span>' + (x.note ? '<div class="fi-note">' + esc(x.note) + '</div>' : "") + '</span></div>';
      });
    }
    day.majorTransports.forEach(function (t) {
      html += '<div class="focus-item lv-red" style="margin-bottom:6px"><span class="fi-time">' + esc(t.depTime) + '</span><span><span class="fi-text">' + esc(t.name) + '</span><div class="fi-note">' + esc(t.lastCheck || "") + '</div></span></div>';
    });
    if (!day.majorTransports.length && day.id !== 5 && day.id !== 6) {
      (day.transports || []).forEach(function (t) {
        html += '<div class="focus-item" style="background:#f5f4f1;margin-bottom:5px"><span class="fi-time" style="font-size:12px;width:auto">' + (t.icon || "🚇") + '</span><span><span class="fi-text" style="font-size:13px">' + esc(t.from) + ' → ' + esc(t.to) + '</span><div class="fi-note">' + esc(t.line) + (t.platform ? " · " + t.platform : "") + (t.exit ? " · " + t.exit : "") + '</div></span></div>';
      });
    }
    html += '</div>';

    html += '<div class="card"><h3>🏨 今晚住宿</h3><div style="font-weight:800;font-size:16px">' + esc(day.hotel) + '</div></div>';

    var res = D.reservations.filter(function (r) { return r.date === day.date; });
    if (res.length) {
      html += '<div class="card"><h3>🎫 今日预约 / 必办</h3>';
      res.forEach(function (r) {
        html += '<div class="focus-item ' + (r.status === "booked" ? "lv-red" : "lv-orange") + '"><span class="fi-time">' + esc(r.time) + '</span><span><span class="fi-text">' + esc(r.name) + '</span><div class="fi-note">' + (r.status === "booked" ? "✅已预约" + (r.code ? " · " + r.code : "") : "待办：" + esc(r.note)) + '</div></span></div>';
      });
      html += '</div>';
    }
    $("#quickBody").innerHTML = html;
  }

  /* ---------- Tab 切换 ---------- */
  function switchTab(tab, keepScroll) {
    state.tab = tab;
    document.querySelectorAll(".nav-chip").forEach(function (c) {
      c.classList.toggle("active", c.getAttribute("data-tab") === tab);
    });
    if (!keepScroll) window.scrollTo({ top: 0 });
    render();
  }
  function render() {
    switch (state.tab) {
      case "today": renderToday(); break;
      case "all": renderAll(); break;
      case "tickets": renderTickets(); break;
      case "transport": renderTransport(); break;
      case "food": renderFood(); break;
      case "shopping": renderShopping(); break;
      case "hotels": renderHotels(); break;
      case "memo": renderMemo(); break;
    }
  }

  /* ---------- 事件绑定 ---------- */
  document.querySelectorAll(".nav-chip").forEach(function (c) {
    c.onclick = function () { switchTab(c.getAttribute("data-tab")); };
  });
  $("#quickBtn").onclick = function () {
    state.quick = true;
    renderQuick();
    $("#quickOverlay").hidden = false;
    document.body.style.overflow = "hidden";
  };
  $("#quickClose").onclick = function () {
    state.quick = false;
    $("#quickOverlay").hidden = true;
    document.body.style.overflow = "";
  };
  $("#quickOverlay").addEventListener("click", function (e) {
    if (e.target === this) { $("#quickClose").onclick(); }
  });

  /* ---------- 启动 ---------- */
  tickClock();
  setInterval(tickClock, 15000);
  renderProgress();
  setInterval(renderProgress, 60000);
  render();
  // 每 2 分钟刷新「今天」页的时间定位
  setInterval(function () { if (state.tab === "today" && !state.quick) render(); }, 120000);
  }

  /* ===== 启动 ===== */
  if (window.ITINERARY_ENC) {
    bootEncrypted();
  } else if (window.ITINERARY) {
    startApp(window.ITINERARY);
  } else {
    document.getElementById("view").innerHTML = '<div class="empty">数据加载失败，请确认 data.js 与 index.html 在同一目录</div>';
  }
})();
