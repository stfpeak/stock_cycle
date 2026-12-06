/* 实时盯盘页专用：涨停原因标签轨迹渲染器。
 * 派生自主页面 renderLadderLianbanTagTrajectory（一次性分叉，此后独立演进，不影响主页面）。
 * 与原版差异：① 同格内「涨停」在上、「大涨」（创/科/北 涨幅>10% 未涨停）在下，以虚线分隔；
 *            ② 股票前标注 主/创/科/北；③ 最新列/参考列加 lt-col-latest / lt-col-ref 类，便于加宽与分隔。
 * 数据：/api/ladder_trajectory?surge=1 （surge_by_tag / reference_surge_by_tag）。 */
/* 实时盯盘页专用：今日涨停时间轴渲染器。派生自主页面 _twsRenderTimeline（一次性分叉，此后独立演进）。
 * 与原版差异：午休 11:30~13:00 由 90 分钟压缩为 15 分钟（轴整体变短，其余布局算法不变）。 */
function watchRenderTimeline(twsData, boxId, searchMode) {
    boxId = boxId || 'twTimelineBox';
    var mapSearch = boxId === 'tmmTimelineBox' || searchMode === 'cls';
    var isMain = boxId === 'twTimelineBox' && !searchMode;     // 盯盘主页的时间轴：下方带日期切换
    var histDay = isMain && _watchTl.dsel && _watchTl.dayData && _watchTl.dayData.date === _watchTl.dsel ? _watchTl.dayData : null;
    if (histDay) twsData = histDay;
    _watchSeal.on = isMain && !!(twsData && twsData.timeline && twsData.timeline.length);
    if (_watchSeal.on) { var _sd = twsData.date; if (_watchSeal.date !== _sd) { _watchSeal.date = _sd; _watchSeal.map = {}; _watchSeal.tried = {}; } setTimeout(function () { watchSealEnsure(twsData.timeline, _sd); }, 0); }
    var AXIS_START = 25;   // 轴起点 = 距9:00分钟数（9:25）：A股9:25集合竞价后才产生涨停，9:00~9:25无数据，轴从9:25开始
    var LUNCH_CUT = 75;   // 午休 11:30~13:00 共 90 分钟，压缩成 15 分钟（少 75 分钟空白）
    var AXIS_LEN = 360 - AXIS_START - LUNCH_CUT;   // 轴总长 = 9:25~15:00 去掉压缩掉的午休 = 260 分钟（minute 基准距 9:00，150=11:30，240=13:00）
    function eff(m) { return m <= 150 ? m : (m >= 240 ? m - LUNCH_CUT : 150 + (m - 150) / 6); }
    var tl = (twsData && twsData.timeline) || [];
    if (!tl.length) {
        if (!isMain || !_watchTl.dsel) return '';
        // 选了历史日期但还在加载 / 当天无数据：保留日期条，方便切换
        return '<div id="' + boxId + '" class="tws-tl-box"><div class="tws-summary-sec-head">⏱ 涨停时间轴 · ' + _watchTl.dsel +
            '</div><div class="lt-trajectory-loading">' + (_watchTl.err || '加载中...') + '</div>' + watchTlDatesHtml() + '</div>';
    }
    // 最小宽度随涨停股数自适应：股越多时间轴越宽（横向滚动），减少纵向 lane 数避免叠太高
    var MIN_W = Math.round(Math.max(1500, tl.length * 46) * AXIS_LEN / 335);   // 轴变短后同比缩窄，每分钟像素不变，不会多出泳道
    // 按分钟分组（同分钟多股 → 同列垂直堆叠）
    var groups = {};
    var gkeys = [];
    for (var i = 0; i < tl.length; i++) {
        var it = tl[i];
        var m = it.minute;
        var key = (m == null || m >= 9999) ? 'misc' : ('m' + m);
        if (!groups[key]) { groups[key] = { minute: m, items: [] }; gkeys.push(key); }
        groups[key].items.push(it);
    }
    gkeys.sort(function(a, b) {
        var ma = a === 'misc' ? 9999 : parseInt(a.slice(1), 10);
        var mb = b === 'misc' ? 9999 : parseInt(b.slice(1), 10);
        return ma - mb;
    });
    // 每列估算横向宽度（px）：按最长 chip 文本（名称 + MAB 标签）
    function colW(g) {
        var w = 0;
        for (var j = 0; j < g.items.length; j++) {
            var it = g.items[j];
            var mc = 0;
            if (it.mab && it.mab.length) {
                for (var mi2 = 0; mi2 < it.mab.length; mi2++) mc += ((it.mab[mi2].t || '').length * 9 + 14);
            } else {
                mc = (it.theme || '').length * 10;
            }
            var tw = (it.name || '').length * 13 + mc + 52 + 26;
            if (tw > w) w = tw;
        }
        return w;
    }
    // 贪心 lane：每 lane 内 chip 横向不重叠（间隔 8px），放不下换新 lane；
    // laneStack[l] = 该 lane 内最大同分钟堆叠数 → lane 高度动态 = maxStack*ROW_H（防同列多股越界覆盖下一 lane）
    var lanes = [];
    var laneRight = [];
    var laneStack = [];
    for (var gi = 0; gi < gkeys.length; gi++) {
        var g = groups[gkeys[gi]];
        var left = g.minute >= 9999 ? 0.985 : ((eff(Math.max(g.minute, AXIS_START)) - AXIS_START) / AXIS_LEN);
        var w = colW(g) / MIN_W;
        var placed = false;
        for (var l = 0; l < lanes.length; l++) {
            if (left >= laneRight[l] + 0.008) {
                lanes[l].push(g); laneRight[l] = left + w + 0.008;
                if (g.items.length > laneStack[l]) laneStack[l] = g.items.length;
                placed = true; break;
            }
        }
        if (!placed) { lanes.push([g]); laneRight.push(left + w + 0.008); laneStack.push(g.items.length); }
    }
    var marks = ['9:25', '9:30', '10:00', '10:30', '11:00', '11:30', '13:00', '13:30', '14:00', '14:30', '15:00'];
    var mpos = [0, 5, 35, 65, 95, 125, 140, 170, 200, 230, 260];   // 13:00 起整体前移 75 分钟
    var axis = '';
    for (var mi = 0; mi < marks.length; mi++) {
        axis += '<span class="tws-tl-tick" style="left:' + (mpos[mi] / AXIS_LEN * 100).toFixed(2) + '%">' + marks[mi] + '</span>';
    }
    axis += '<span class="tws-tl-lunch" style="left:' + (125 / AXIS_LEN * 100).toFixed(2) + '%;width:' + (15 / AXIS_LEN * 100).toFixed(2) + '%">午休</span>';
    var h = '<div id="' + boxId + '" class="tws-tl-box"><div class="tws-summary-sec-head">' + (histDay ? '⏱ 涨停时间轴 · ' + histDay.date + '（历史）' : '⏱ 今日涨停时间轴（9:25~15:00）') + '<button class="wz-tl-sq wz-tl-sf" onclick="watchOpenF()" title="风向标：亮瞎眼一致 + 题材结构 + 10日轨迹">F</button><button class="wz-tl-sq wz-tl-ss" onclick="watchOpenStockQuery()" title="个股查询">S</button><button class="wz-tl-sq wz-tl-sn" onclick="watchOpenN()" title="涨停板数量 TOP10 + 进攻/防御/其他板块">N</button><button class="wz-tl-sq wz-tl-sa" onclick="watchOpenStrongArb()" title="今日20cm强势套利">T</button><button class="wz-tl-sq wz-tl-sr" onclick="watchOpenR()" title="脉冲 / 异动（手机版）">R</button></div>';
    h += '<div class="tws-tl-scroll"><div class="tws-timeline" style="min-width:' + MIN_W + 'px">';
    h += '<div class="tws-tl-axis">' + axis + '</div>';
    for (var li = 0; li < lanes.length; li++) {
        h += '<div class="tws-tl-lane" style="height:' + (laneStack[li] * ROW_H) + 'px">';
        for (var k = 0; k < lanes[li].length; k++) {
            var g = lanes[li][k];
            var leftPct = g.minute >= 9999 ? 98.5 : ((eff(Math.max(g.minute, AXIS_START)) - AXIS_START) / AXIS_LEN * 100);
            g.items.sort(function(a, b2) { return (b2.lianban || 0) - (a.lianban || 0) || a.name.localeCompare(b2.name); });
            for (var q = 0; q < g.items.length; q++) {
                h += watchTlChip(g.items[q], leftPct, q, mapSearch, searchMode);
            }
        }
        h += '</div>';
    }
    h += '</div>';
    // 标签筛选条（时间轴下方）：当天涨停股在图上出现过的全部标签，全选 / 全取消 / 单选；未选中标签的股票变暗
    var cnt = {};
    tl.forEach(function (it) { watchTlTags(it).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
    _watchTl.tags = Object.keys(cnt).sort(function (a2, b2) { return cnt[b2] - cnt[a2] || (a2 < b2 ? -1 : 1); }).map(function (t) { return {t: t, n: cnt[t]}; });
    h += '</div>' + (isMain ? watchTlDatesHtml() + watchPulseHtml(tl, MIN_W, AXIS_START, AXIS_LEN, eff, marks, mpos, !histDay && !!twsData && twsData.trading === true) : '') + '<div class="wtl-bar" id="watchTlBar">' + watchTlBarInner() + '</div></div>';
    setTimeout(watchTlApply, 0);
    if (isMain) { _watchFloat.curDate = twsData && twsData.date || ''; setTimeout(watchFloatRender, 0); }
    return h;
}


/* ===== 属性脉冲（今日涨停时间轴下方、日期条之后、标签筛选之前）=====
 * 定义：同一属性（板块 / 题材标签，取 watchTlTags）的涨停股，按首次涨停时间排序，相邻两只间隔 ≤10 分钟（午休不计）就连成一条脉冲，
 *      一条脉冲至少 2 只；间隔 >10 分钟则另起；之后零散的同属性单只涨停以空心点显示（说明该属性今天已出现过脉冲）。
 * 图示：每个属性一行；横轴与时间轴同刻度（压缩午休）；脉冲 = 实心色条（长度=持续时长），条上圆点=每只票的涨停时刻，
 *      条上方标「N只·时长」，条下方竖排支持票（名称+时刻，连板数加徽标）；空心点 = 单只。 */
var _watchPulseMax = 10;
/* 涨停类型：一字 = 首封 ≤9:25:30（竞价封板）；直线 = 非一字、封板那一分钟及之前 5 分钟内从最低点拉到涨停的幅度 ≥ 0.6×涨停幅度
 * （主板≥6 点 / 创科≥12 点），即盘中突然短时间直线拉板；换手 = 其余。分钟线判定在服务端 /api/zt_seal_types（新浪 1 分钟线，约 4 个交易日内，结果落盘）。
 * 异步取回前只显示「一字」，取回后整体重绘；取不到（太久远的日期）的股票不标类型。 */
var _watchSeal = {date: '', map: {}, tried: {}, on: false};
function watchSealEnsure(tl, date) {
    var S = _watchSeal;
    if (S.date !== date) { S.date = date; S.map = {}; S.tried = {}; }
    var need = [], now = Date.now();
    (tl || []).forEach(function (it) {
        var ft = it.first_time;
        if (!it.code || !ft || ft >= 999999 || S.map[it.code]) return;
        if (S.tried[it.code] && now - S.tried[it.code] < 60000) return;
        S.tried[it.code] = now; need.push(it.code + ':' + ft);
    });
    if (!need.length || !date) return;
    fetch('/api/zt_seal_types?date=' + encodeURIComponent(date) + '&items=' + need.join(',')).then(function (r) { return r.json(); }).then(function (x) {
        if (S.date !== date || !x || !x.types) return;
        var n = 0; Object.keys(x.types).forEach(function (c) { if (!S.map[c]) { S.map[c] = x.types[c]; n++; } });
        if (n) watchTlRerender();
    }).catch(function () {});
}
function watchSealBadge(code, sec) {
    var S = _watchSeal, e = S.on && S.map[code], k = e ? e.k : (sec != null && sec <= 33930 ? 'yz' : null);
    if (!k) return '';
    var t = {yz: '一字', zx: '直线', hs: '换手'}[k];
    var tip = k === 'yz' ? '一字板：集合竞价封板'
        : k === 'zx' ? '直线板：' + e.t + ' 封板，封板前 ' + e.mins + ' 分钟内从 ' + (e.from > 0 ? '+' : '') + e.from + '% 直线拉升 ' + e.rise + ' 个点到涨停'
        : '换手板：封板前 5 分钟拉升 ' + (e ? e.rise : '?') + ' 个点，未达直线板标准（≥' + (e ? (e.lim * 0.6).toFixed(0) : '?') + ' 点）';
    return '<u class="wpl-sl wpl-sl-' + k + '" title="' + tip + '">' + t + '</u>';
}
function watchPulseSec(it) {
    var ft = it && it.first_time, s;
    if (ft && ft >= 91500) s = Math.floor(ft / 10000) * 3600 + (Math.floor(ft / 100) % 100) * 60 + ft % 100;
    else if (it && it.minute != null && it.minute < 9999) s = (540 + it.minute) * 60;
    else return null;
    return s;
}
function watchPulseFmt(s) { var m = Math.floor(s / 60); return (m < 600 ? '0' : '') + Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); }
function watchPulseCompute(tl) {
    var by = {};
    tl.forEach(function (it) {
        var s = watchPulseSec(it); if (s == null) return;
        var ts = s >= 46800 ? s - 5400 : (s > 41400 ? 41400 : s);          // 交易秒：13:00 起扣掉 90 分钟午休
        var st = {code: it.code, name: it.name, s: s, ts: ts, lb: it.lianban || 0};
        watchTlTags(it).forEach(function (t) { (by[t] = by[t] || []).push(st); });
    });
    var rows = [];
    Object.keys(by).forEach(function (t) {
        var arr = by[t].sort(function (a, b) { return a.ts - b.ts || (a.code < b.code ? -1 : 1); });
        var seen = {}, list = arr.filter(function (x) { if (seen[x.code]) return false; seen[x.code] = 1; return true; });
        var chains = [], cur = [];
        list.forEach(function (x) {
            if (cur.length && x.ts - cur[cur.length - 1].ts > 600) { chains.push(cur); cur = []; }
            cur.push(x);
        });
        if (cur.length) chains.push(cur);
        var pulses = chains.filter(function (c) { return c.length >= 2; }), singles = [];
        chains.forEach(function (c) { if (c.length < 2) singles.push(c[0]); });
        if (!pulses.length) return;
        var n = 0; pulses.forEach(function (c) { n += c.length; });
        rows.push({t: t, pulses: pulses, singles: singles, n: n, first: pulses[0][0].ts, big: Math.max.apply(null, pulses.map(function (c) { return c.length; }))});
    });
    rows.sort(function (a, b) { return a.first - b.first || b.big - a.big || b.n - a.n; });
    return rows;
}
function watchPulseNowTs() {           // 北京时间当前「交易秒」（午休折叠）；非交易时段返回 null
    var d = new Date(Date.now() + 8 * 3600000), s = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
    if (s < 33300 || s > 54000 || (s > 41400 && s < 46800)) return null;
    return s >= 46800 ? s - 5400 : s;
}
function watchPulseHtml(tl, MIN_W, AXIS_START, AXIS_LEN, eff, marks, mpos, live) {
    var rows = watchPulseCompute(tl), esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
    var nowTs = live ? watchPulseNowTs() : null;
    var nPulse = 0, nHot = 0, nLive = 0;
    rows.forEach(function (r) {
        r.pulses.forEach(function (c) {
            nPulse++; if (c.length >= 3) nHot++;
            c.live = nowTs != null && nowTs - c[c.length - 1].ts <= 600; if (c.live) nLive++;
        });
    });
    var open = !!_watchTl.pulseOpen;
    var hue_ = function (t) { var h = 0; for (var k = 0; k < t.length; k++) h = (h * 31 + t.charCodeAt(k)) % 360; return h; };
    var hots = [];                                     // 题材异动（脉冲≥3 只）：每个属性只取第一次出现的那条，按开始时间排
    _watchTl.hot = {};
    rows.forEach(function (r) {
        r.pulses.forEach(function (c) { if (c.length >= 3) _watchTl.hot[r.t] = true; });
        for (var k = 0; k < r.pulses.length; k++) if (r.pulses[k].length >= 3) { hots.push({t: r.t, c: r.pulses[k]}); break; }
    });
    hots.sort(function (a, b) { return a.c[0].ts - b.c[0].ts; });
    // 浮窗清单：各属性首次题材异动 ∪ 当前仍在进行中的题材异动（同一属性再次异动也要能看到），按开始时间排
    var fl = hots.slice();
    rows.forEach(function (r) { r.pulses.forEach(function (c) { if (c.length >= 3 && c.live && !fl.some(function (x) { return x.c === c; })) fl.push({t: r.t, c: c, again: true}); }); });
    fl.sort(function (a, b) { return a.c[0].ts - b.c[0].ts; });
    _watchFloat.list = fl.map(function (x) { return {t: x.t, t0: watchPulseFmt(x.c[0].s), t1: watchPulseFmt(x.c[x.c.length - 1].s), n: x.c.length, live: !!x.c.live, again: !!x.again, hue: hue_(x.t)}; });
    _watchFloat.live = nowTs != null; _watchFloat.date = _watchFloat.curDate || '';
    var hotbar = '<div class="wpl-hotbar"><b>🔥 题材异动<small>（脉冲≥3只，各属性首次，按时间；点票名看K线/分时）</small></b>' + (hots.length ? hots.map(function (x) {
        var c = x.c, t0 = watchPulseFmt(c[0].s), t1 = watchPulseFmt(c[c.length - 1].s);
        return '<div class="wpl-hrow"><span class="wpl-hc' + (c.live ? ' live' : '') + '" style="--c:hsl(' + hue_(x.t) + ',62%,52%)" data-t="' + esc(x.t) + '" onclick="watchPulsePick(this.getAttribute(\'data-t\'))" title="点击：时间轴只高亮该属性"><em>' + esc(x.t) + '</em>' +
            '<span>' + (t0 === t1 ? t0 : t0 + '~' + t1) + '</span><i>' + c.length + '只</i></span>' +
            c.map(function (z) {
                var bd = watchBoardOf(z.code);
                return '<span class="wpl-hs" data-code="' + esc(z.code) + '" data-name="' + esc(String(z.name).replace(/'/g, '')) + '" onclick="_twsSumOpenStock(this)" title="点击查看 ' + esc(z.name) + ' K线 / 分时"><u class="wpl-bd wpl-bd-' + bd + '">' + bd + '</u>' + esc(z.name) +
                    (z.lb > 1 ? '<em>' + z.lb + '板</em>' : '') + '<small>' + watchPulseFmt(z.s) + '</small>' + watchSealBadge(z.code, z.s) + '</span>';
            }).join('') + '</div>';
    }).join('') : '<span class="wpl-hint">今日暂无</span>') + '</div>';
    var head = '<div class="wpl-head" onclick="watchPulseOpen()"><b><span class="wpl-arrow">' + (open ? '▼' : '▶') + '</span> ⚡ 属性脉冲</b>' +
        '<button class="wtl-btn' + (_watchFloat.closed ? '' : ' on') + '" onclick="event.stopPropagation();watchFloatToggle()" title="浮动跟随框：随页面滚动一直显示当前题材异动，可拖动">📌 跟随框' + (_watchFloat.closed ? '（已关，点此打开）' : '') + '</button>' +
        '<span class="wpl-sum">' + rows.length + ' 个属性 · ' + nPulse + ' 条脉冲' + (nHot ? ' · <em class="wpl-hotn">🔥 ' + nHot + ' 条题材异动</em>' : '') + (nLive ? ' · <em class="wpl-livn">● ' + nLive + ' 条进行中</em>' : '') + '</span>' +
        (open ? '<span class="wpl-hint">同属性（板块/标签）涨停股相邻 ≤10 分钟连成一条脉冲（≥2 只，午休不计）· 色条长度=持续时长 · 白点=各票涨停时刻，名称在点正下方 · ○ 空心=单只涨停（该属性当天已有脉冲）· 🔥=题材异动（一条脉冲 ≥3 只）· 涨停类型：一字（竞价封板）/ 直线（封板前 5 分钟内从低位直拉涨停，主板≥6 点、创科≥12 点）/ 换手 · 呼吸灯=盘中进行中（距最后一只 ≤10 分钟，仍可能续接）</span>' : '<span class="wpl-hint">点击展开</span>') + '</div>';
    if (!open) return '<div class="wpl-box wpl-closed" id="watchPulseBox">' + head + hotbar + '</div>';
    if (!rows.length) return '<div class="wpl-box" id="watchPulseBox">' + head + '<div class="wpl-empty">暂无属性脉冲</div></div>';
    var total = rows.length, show = _watchTl.pulseAll ? rows : rows.slice(0, _watchPulseMax);
    var px = function (s) { return (eff(s / 60 - 540 < 25 ? 25 : s / 60 - 540) - AXIS_START) / AXIS_LEN * MIN_W; };
    var axis = '';
    for (var i = 0; i < marks.length; i++) axis += '<span class="wpl-tick" style="left:' + (mpos[i] / AXIS_LEN * MIN_W).toFixed(0) + 'px">' + marks[i] + '</span>';
    axis += '<span class="wpl-lunch" style="left:' + (125 / AXIS_LEN * MIN_W).toFixed(0) + 'px;width:' + (15 / AXIS_LEN * MIN_W).toFixed(0) + 'px"></span>';
    var body = '<div class="wpl-row wpl-axis"><div class="wpl-lab"></div><div class="wpl-track" style="width:' + MIN_W + 'px">' + axis + '</div></div>';
    var BAR_Y = 17, CH_Y = 32, CH_H = 31;
    function chip(x, st, lvl, hollow, col) {          // 名称芯片：左缘对齐圆点（圆点中心 = 竖线 = 芯片左缘 + 6），竖线从条连到芯片
        var bd = watchBoardOf(st.code);
        return '<i class="wpl-stem" style="left:' + x.toFixed(0) + 'px;top:' + (BAR_Y + 6) + 'px;height:' + (CH_Y + lvl * CH_H - BAR_Y - 6) + 'px;--c:' + col + '"></i>' +
            '<div class="wpl-chip" data-code="' + esc(st.code) + '" data-name="' + esc(String(st.name).replace(/'/g, '')) + '" onclick="_twsSumOpenStock(this)" title="点击查看 ' + esc(st.name) + ' K线 / 分时" style="left:' + (x - 6).toFixed(0) + 'px;top:' + (CH_Y + lvl * CH_H) + 'px;--c:' + col + '"><div class="wpl-c1"><u class="wpl-bd wpl-bd-' + bd + '">' + bd + '</u><span class="wpl-cn">' + esc(st.name) + '</span>' +
            (st.lb > 1 ? '<em>' + st.lb + '板</em>' : '') + '</div><div class="wpl-c2">' + watchPulseFmt(st.s) + watchSealBadge(st.code, st.s) + '</div></div>';
    }
    show.forEach(function (r) {
        var hue = 0; for (var ci = 0; ci < r.t.length; ci++) hue = (hue * 31 + r.t.charCodeAt(ci)) % 360;
        var col = 'hsl(' + hue + ',62%,52%)';
        var bars = '', items = [];
        r.pulses.forEach(function (c) {
            var x0 = px(c[0].s), x1 = px(c[c.length - 1].s), bw = Math.max(x1 - x0, 12), dur = Math.round((c[c.length - 1].ts - c[0].ts) / 60);
            var hot = c.length >= 3, dots = '';
            c.forEach(function (x) { var xx = px(x.s); dots += '<i class="wpl-dot" style="left:' + (xx - x0 + 6).toFixed(0) + 'px"></i>'; items.push({x: xx, st: x}); });
            bars += '<div class="wpl-cap' + (hot ? ' hot' : '') + '" style="left:' + (x0 - 6).toFixed(0) + 'px;--c:' + col + '">' + (hot ? '🔥' : '') + c.length + '只 · ' + (dur ? dur + '分' : '同刻') + (c.live ? ' <b class="wpl-now">进行中</b>' : '') + '</div>' +
                '<div class="wpl-bar2' + (hot ? ' hot' : '') + (c.live ? ' live' : '') + '" style="left:' + (x0 - 6).toFixed(0) + 'px;width:' + (bw + 12).toFixed(0) + 'px;--c:' + col + '" title="' +
                esc(r.t + ' 脉冲 ' + watchPulseFmt(c[0].s) + '~' + watchPulseFmt(c[c.length - 1].s) + '：' + c.map(function (z) { return z.name; }).join('、')) + '">' + dots + '</div>';
        });
        r.singles.forEach(function (x) {
            var xx = px(x.s); items.push({x: xx, st: x, one: true});
            bars += '<i class="wpl-dot wpl-hol" style="left:' + (xx - 6).toFixed(0) + 'px;top:' + BAR_Y + 'px;--c:' + col + '" title="' + esc(r.t + ' · 单只 · ' + x.name + ' ' + watchPulseFmt(x.s)) + '"></i>';
        });
        items.sort(function (a, b) { return a.x - b.x || a.st.ts - b.st.ts; });
        var lvRight = [], chips = '';
        items.forEach(function (it) {
            var w = Math.max(30 + it.st.name.length * 12 + (it.st.lb > 1 ? 28 : 0), 78), l = 0;
            while (l < lvRight.length && it.x - 6 < lvRight[l] + 3) l++;
            lvRight[l] = it.x - 6 + w;
            chips += chip(it.x, it.st, l, it.one, col);
        });
        var th = CH_Y + Math.max(lvRight.length, 1) * CH_H + 2;
        body += '<div class="wpl-row"><div class="wpl-lab" style="--c:' + col + '"><b data-t="' + esc(r.t) + '" onclick="watchPulsePick(this.getAttribute(\'data-t\'))" title="点击：在时间轴上只高亮该属性的票">' + esc(r.t) + '</b>' +
            '<span>' + r.pulses.length + '次脉冲 · ' + r.n + '只</span><a data-t="' + esc(r.t) + '" onclick="watchPulseGoTraj(this.getAttribute(\'data-t\'))" title="跳转到下方「涨停原因标签轨迹」中该题材">轨迹 ↘</a>' +
            '<div class="wpl-go"><button type="button" class="wpl-gb wpl-gb-n" data-t="' + esc(r.t) + '" onclick="watchPulseGoN(this.getAttribute(\'data-t\'))" title="在 N 页（涨停板数量 TOP10 + 板块）中定位该题材">N</button>' +
            '<button type="button" class="wpl-gb wpl-gb-t" data-t="' + esc(r.t) + '" onclick="watchPulseGoT(this.getAttribute(\'data-t\'))" title="在 T 页（今日20cm强势套利）中定位该题材">T</button></div></div>' +
            '<div class="wpl-track" style="width:' + MIN_W + 'px;height:' + th + 'px">' + bars + chips + '</div></div>';
    });
    var more = total > _watchPulseMax ? '<button class="wtl-btn" onclick="watchPulseToggle()">' + (_watchTl.pulseAll ? '收起' : '展开全部 ' + total + ' 个属性') + '</button>' : '';
    return '<div class="wpl-box" id="watchPulseBox">' + head + hotbar + '<div class="tws-tl-scroll wpl-scroll"><div class="wpl-inner">' + body + '</div></div>' + more + '</div>';
}

/* ===== 浮动跟随框：题材异动（各属性首次 ∪ 当前进行中），只显示 属性 / 时间段 / 只数；进行中的呼吸灯；可拖动、可关闭；
 * 默认打开，页面每次刷新都重新出现（关闭状态不持久化，位置持久化）；关闭后在「属性脉冲」标题行的「📌 跟随框」按钮重新打开；收盘后显示最终结果（无呼吸灯）。 */
var _watchFloat = {list: [], live: false, closed: false, date: '', curDate: ''};
function watchFloatToggle() { _watchFloat.closed = !_watchFloat.closed; if (_watchFloat.closed) { var e = document.getElementById('watchFloat'); if (e) e.remove(); } else watchFloatRender(); watchTlRerender(); }
function watchFloatRender() {
    var F = _watchFloat, el = document.getElementById('watchFloat');
    if (F.closed) { if (el) el.remove(); return; }
    var esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
    var nLive = F.list.filter(function (x) { return x.live; }).length;
    var body = F.list.length ? F.list.map(function (x) {
        return '<div class="wfl-it' + (x.live ? ' live' : '') + '" style="--c:hsl(' + x.hue + ',62%,52%)"><em>' + esc(x.t) + '</em><span>' + (x.t0 === x.t1 ? x.t0 : x.t0 + '~' + x.t1) + '</span><i>' + x.n + '只</i>' + (x.live ? '<b>进行中</b>' : '') + '</div>';
    }).join('') : '<div class="wfl-empty">暂无题材异动（脉冲 ≥3 只）</div>';
    var sub = (F.live ? (nLive ? '<b class="wfl-lv">● 当前 ' + nLive + ' 个异动进行中</b>' : '盘中 · 暂无进行中') : '最终结果') + (F.date ? ' · ' + F.date.slice(5) : '');
    var html = '<div class="wfl-head" title="按住拖动换位置"><b>🔥 题材异动</b><span class="wfl-x" onclick="watchFloatToggle()" title="关闭（可在「属性脉冲」标题行重新打开）">✕</span></div><div class="wfl-sub">' + sub + '</div><div class="wfl-body">' + body + '</div>';
    if (!el) {
        el = document.createElement('div'); el.id = 'watchFloat';
        document.body.appendChild(el);
        var pos = null; try { pos = JSON.parse(localStorage.getItem('watchFloatPos') || 'null'); } catch (e) {}
        el.style.left = (pos ? pos.x : Math.max(8, window.innerWidth - 270)) + 'px'; el.style.top = (pos ? pos.y : 84) + 'px';
        var drag = null;
        el.addEventListener('pointerdown', function (e) {
            if (!e.target.closest('.wfl-head') || e.target.closest('.wfl-x')) return;
            drag = {dx: e.clientX - el.offsetLeft, dy: e.clientY - el.offsetTop}; el.setPointerCapture(e.pointerId); el.classList.add('drag'); e.preventDefault();
        });
        el.addEventListener('pointermove', function (e) {
            if (!drag) return;
            var x = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - 60), y = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 40);
            el.style.left = x + 'px'; el.style.top = y + 'px';
        });
        var end = function () { if (!drag) return; drag = null; el.classList.remove('drag'); try { localStorage.setItem('watchFloatPos', JSON.stringify({x: el.offsetLeft, y: el.offsetTop})); } catch (e) {} };
        el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
        window.addEventListener('resize', function () { var x = Math.min(el.offsetLeft, Math.max(0, window.innerWidth - 60)), y = Math.min(el.offsetTop, Math.max(0, window.innerHeight - 40)); el.style.left = x + 'px'; el.style.top = y + 'px'; });
    }
    el.innerHTML = html;
}
function watchPulseGoN(t) { watchOpenN(); if (window.watchNJumpTheme) watchNJumpTheme(t); }
function watchPulseGoT(t) {
    var i = (window._watchSortedTags || []).indexOf(t);
    if (i < 0 && typeof showToast === 'function') showToast('T 页中暂无题材「' + t + '」，已打开 T 页', 'info');
    watchOpenStrongArb(i < 0 ? undefined : i);
    if (i >= 0) [700, 1800].forEach(function (ms) {        // T 页打开后会立即重绘并恢复滚动位置：延后再对位两次
        setTimeout(function () { var r = document.getElementById('watchSaRoot'); if (r && r.style.display !== 'none') watchSaJump(i); }, ms);
    });
}
function watchPulseOpen() { _watchTl.pulseOpen = !_watchTl.pulseOpen; watchTlRerender(); }
function watchPulseGoTraj(t) {
    if (typeof watchJumpThemeByName === 'function' && watchJumpThemeByName(t)) return;
    var el = document.getElementById('twLtTrajectoryBody'); if (el) el.scrollIntoView({behavior: 'smooth', block: 'start'});
}
function watchPulseToggle() { _watchTl.pulseAll = !_watchTl.pulseAll; watchTlRerender(); }
function watchPulsePick(t) {
    var T = _watchTl; T.all = false; T.sel = {}; T.sel[t] = true;
    watchTlRefresh();
    var el = document.getElementById('twTimelineBox'); if (el) el.scrollIntoView({block: 'nearest', behavior: 'smooth'});
}

/* ===== 今日涨停时间轴 · 标签筛选 =====
 * 状态：all=true 表示全选（正常显示，且今后新出现的标签也算选中）；否则 sel 里的标签为选中，
 * 股票只要带任一选中标签就亮（高亮描边），其余变暗——全取消时全部变暗，再勾几个板块，新涨停落在其中就能一眼看出是补涨。 */
var _watchTl = {all: true, sel: {}, tags: [], dates: [], dsel: '', dayData: null, err: ''};
/* 日期切换（时间轴下方）：近 15 个交易日；dsel=''=最新交易日（实时 / 收盘时间轴，随 30s 刷新）；
 * 选历史日期时读 /api/zt_timeline_day，存入 dayData，30s 刷新重绘时仍显示所选日期。 */
function watchTlDatesHtml() {
    var T = _watchTl, ds = T.dates || [];
    if (!ds.length) return '';
    var latest = ds[ds.length - 1], cur = T.dsel || latest;
    return '<div class="wtl-dates"><b>📅 日期</b>' + ds.slice().reverse().map(function (d) {
        return '<span class="wtl-date' + (d === cur ? ' on' : '') + '" onclick="watchTlPickDate(\'' + d + '\')">' + d.slice(5) + (d === latest ? '<i>最新</i>' : '') + '</span>';
    }).join('') + '</div>';
}
function watchTlRerender() {
    var box = document.getElementById('twTimelineBox');
    if (!box) return;
    var sc = box.querySelector('.tws-tl-scroll'), left = sc ? sc.scrollLeft : 0;
    var pc = box.querySelector('.wpl-scroll'), pleft = pc ? pc.scrollLeft : 0;
    var live = (typeof _themeWindStrengthData !== 'undefined') ? _themeWindStrengthData : null;
    var html = watchRenderTimeline(live, 'twTimelineBox');
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    if (tmp.firstChild) box.replaceWith(tmp.firstChild); else box.remove();
    var sc2 = document.querySelector('#twTimelineBox .tws-tl-scroll');
    if (sc2) sc2.scrollLeft = left;
    var pc2 = document.querySelector('#twTimelineBox .wpl-scroll');
    if (pc2) pc2.scrollLeft = pleft;
}
function watchTlPickDate(d) {
    var T = _watchTl, latest = T.dates[T.dates.length - 1];
    T.all = true; T.sel = {};
    T.err = '';
    if (!d || d === latest) { T.dsel = ''; T.dayData = null; return watchTlRerender(); }
    T.dsel = d; T.dayData = null;
    watchTlRerender();                       // 先显示"加载中"并高亮所选日期
    fetch('/api/zt_timeline_day?date=' + encodeURIComponent(d)).then(function (r) { return r.json(); }).then(function (x) {
        if (T.dsel !== d) return;
        if (x && x.timeline && x.timeline.length) T.dayData = x; else T.err = '该日无涨停数据';
        watchTlRerender();
    }).catch(function () { if (T.dsel === d) { T.err = '加载失败，请重试'; watchTlRerender(); } });
}
function watchTlLoadDates() {
    return fetch('/api/ladder_dates?n=15&_t=' + Date.now()).then(function (r) { return r.json(); }).then(function (a) {
        if (a && a.length) { _watchTl.dates = a; if (_watchTl.dsel && a.indexOf(_watchTl.dsel) < 0) _watchTl.dsel = ''; }
    }).catch(function () {});
}
function watchTlTags(it) {
    var out = [];
    ((it && it.mab) || []).forEach(function (m) { var t = ((m || {}).t || '').trim(); if (t && out.indexOf(t) < 0) out.push(t); });
    if (!out.length && it && it.theme) out.push(String(it.theme).trim());
    return out;
}
function watchTlChip(it, leftPct, q, mapSearch, searchMode) {
    var html = _twsTlChip(it, leftPct, q, mapSearch, searchMode);
    var tags = watchTlTags(it).join('|').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    var bd = watchSealBadge(it.code, watchPulseSec(it));
    if (bd) html = html.replace('<span class="tws-tl-name">', bd + '<span class="tws-tl-name">');
    return html.replace('<span class="tws-tl-chip', '<span data-wtags="' + tags + '" class="tws-tl-chip');
}
function watchTlBarInner() {
    var T = _watchTl, all = T.all, nSel = T.tags.filter(function (x) { return all || T.sel[x.t]; }).length;
    var h = '<div class="wtl-head"><b>🏷 标签筛选</b><span class="wtl-hint">当天涨停股出现过的标签 ' + T.tags.length + ' 个 · 已选 ' + nSel +
        (all ? '（全选：正常显示）' : '：只高亮带选中标签的股票，其余变暗') + '</span>' +
        '<button class="wtl-btn' + (all ? ' on' : '') + '" onclick="watchTlAll(true)">全选</button><button class="wtl-btn' + (!all && !nSel ? ' on' : '') + '" onclick="watchTlAll(false)">全取消</button></div><div class="wtl-tags">';
    T.tags.forEach(function (x) {
        var on = all || T.sel[x.t];
        var hue = 0; for (var ci = 0; ci < x.t.length; ci++) hue = (hue * 31 + x.t.charCodeAt(ci)) % 360;
        var sty = on ? ' style="background:hsl(' + hue + ',55%,40%);border-color:hsl(' + hue + ',55%,52%);color:#fff;"' : '';
        var fire = T.hot && T.hot[x.t];
        h += '<span class="wtl-tag' + (on ? ' on' : '') + (fire ? ' wtl-fire' : '') + '"' + sty + ' data-t="' + x.t.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '" onclick="watchTlToggle(this.getAttribute(\'data-t\'))">' + (fire ? '🔥' : '') + x.t.replace(/&/g, '&amp;').replace(/</g, '&lt;') + ' <i>' + x.n + '</i></span>';
    });
    return h + '</div>';
}
function watchTlAll(v) {
    _watchTl.all = !!v; _watchTl.sel = {};
    watchTlRefresh();
}
function watchTlToggle(t) {
    var T = _watchTl;
    if (T.all) {                                  // 全选态下点一个 = 取消它，其余保持选中
        T.all = false; T.sel = {};
        T.tags.forEach(function (x) { if (x.t !== t) T.sel[x.t] = true; });
    } else {
        T.sel[t] = !T.sel[t];
        if (T.tags.length && T.tags.every(function (x) { return T.sel[x.t]; })) { T.all = true; T.sel = {}; }
    }
    watchTlRefresh();
}
function watchTlRefresh() {
    var bar = document.getElementById('watchTlBar');
    if (bar) bar.innerHTML = watchTlBarInner();
    watchTlApply();
}
function watchTlApply() {
    var T = _watchTl;
    [].forEach.call(document.querySelectorAll('.tws-tl-chip[data-wtags]'), function (c) {
        if (T.all) { c.classList.remove('wtl-dim', 'wtl-lit'); return; }
        var tags = (c.getAttribute('data-wtags') || '').split('|').filter(Boolean);
        var hit = tags.some(function (t) { return T.sel[t]; });
        c.classList.toggle('wtl-lit', hit);
        c.classList.toggle('wtl-dim', !hit);
    });
}

function watchBoardOf(code) {
    code = String(code || '');
    if (code.slice(0, 2) === '30') return '创';
    if (code.slice(0, 2) === '68') return '科';
    if (code.slice(0, 3) === '920' || code.charAt(0) === '8' || code.charAt(0) === '4') return '北';
    return '主';
}
/* 「跌幅」卡片：最新日全市场跌幅超过 5% 的股票，按 KPL 题材归类并全部列出（形式同盯盘「涨停板数量 TOP10」的卡片网格）。
 * 题材按累计跌幅从大到小排；前 20 个直接展开，其余折叠在「更多题材」里；无 KPL 题材的归入末尾「未归类」。
 * 数据：data.decline（服务端计算，盘中用全市场实时涨幅，随 30s 刷新更新）。 */
var _watchDeclNavs = [];
function watchJumpThemeByName(name) {
    var links = document.querySelectorAll('tr.lt-theme-row .lt-th-name .lt-tag-link');
    var hit = null, i;
    for (i = 0; i < links.length && !hit; i++) if (links[i].textContent.trim() === name) hit = links[i];
    for (i = 0; i < links.length && !hit; i++) {            // 兜底：A+B 复合题材 / 简称，取名称互相包含的第一行
        var t = links[i].textContent.trim();
        if (t && (name.indexOf(t) >= 0 || t.indexOf(name) >= 0)) hit = links[i];
    }
    if (!hit) return false;
    watchJumpTheme(Number(hit.closest('tr').id.replace('wt-row-', '')));
    return true;
}
function watchRenderDecline(data) {
    var d = data && data.decline;
    if (!d || !d.themes || !d.themes.length) return '<div class="lt-trajectory-loading">暂无跌幅超过 5% 的股票</div>';
    _watchDeclNavs = [];
    function fmt(v) { v = Number(v); return (v > 0 ? '+' : '') + v.toFixed(2) + '%'; }
    function card(item, index) {
        var nm0 = (item.name || '').replace(/'/g, '');
        var click = item.name === '未归类' ? '' : ' onclick="watchJumpThemeByName(\x27' + nm0 + '\x27)" title="跳转到表格中的该题材"';
        var navIdx = _watchDeclNavs.length;
        _watchDeclNavs.push(item.stocks.map(function(x) { return {name: x.name, code: x.code}; }));
        var h = '<div class="tmm-t10-card lt-decl-card"><div class="tmm-t10-title"><b>#' + (index + 1) + '</b><span' + click + '>' + _kplEsc(item.name) + '</span>' +
            '<em class="lt-change-down">' + fmt(item.avg_pct) + '</em></div>' +
            '<div class="lt-decl-sub">' + item.count + ' 只 · 累计 ' + fmt(item.sum_pct) + '</div><div class="lt-decl-list">';
        item.stocks.forEach(function(st, si) {
            var nm = (st.name || '').replace(/'/g, '');
            h += '<div class="tmm-t10-stock" onclick="event.stopPropagation();openDsStockFromRhythm(\x27' + nm + '\x27, \x27' + st.code + '\x27, \x27\x27, _watchDeclNavs[' + navIdx + '], ' + si + ')">' +
                '<i class="lt-board lt-board-' + watchBoardKey(st.code) + '">' + watchBoardOf(st.code) + '</i>' +
                '<span class="tmm-t10-name" title="' + _kplEsc(nm) + '">' + _kplEsc(nm) + '</span><code>' + _kplEsc(st.code) + '</code>' +
                (st.prev_limit ? '<i class="lt-decl-prev">昨涨停</i>' : '') + '<b class="lt-change-down">' + fmt(st.pct) + '</b></div>';
        });
        return h + '</div></div>';
    }
    var SHOW = 20;
    var h = '<section class="tmm-today-top10 lt-decl"><div class="tmm-today-top10-head">🔻 跌幅超过 5% · ' + _kplEsc((d.date || '').slice(5)) +
        ' <span>共 ' + d.total + ' 只 · ' + d.themes.length + ' 个题材 · KPL题材分类 · 按累计跌幅排序' + (d.live ? ' · 盘中实时' : '') + '</span></div>' +
        '<div class="tmm-today-top10-grid">';
    d.themes.slice(0, SHOW).forEach(function(item, i) { h += card(item, i); });
    h += '</div>';
    if (d.themes.length > SHOW) {
        var restStocks = 0;
        d.themes.slice(SHOW).forEach(function(t) { restStocks += t.count; });
        h += '<details class="lt-decl-rest"><summary>更多题材（' + (d.themes.length - SHOW) + ' 个 · ' + restStocks + ' 只，按累计跌幅继续排序）</summary><div class="tmm-today-top10-grid">';
        d.themes.slice(SHOW).forEach(function(item, i) { h += card(item, SHOW + i); });
        h += '</div></details>';
    }
    return h + '</section>';
}

/* 题材名下方的「K线」按钮：与连板联动题材卡片的 K线 按钮同款（复用 _tmmOpenThemeKline 与 #tmmThemeKlineModal）。
 * 股票 = 最新日该题材的 涨停 → 大涨 → 涨幅>2%（未涨停）。 */
function watchThemeKlineBtn(tag, c) {
    var seen = {}, hits = [];
    function add(list) {
        (list || []).forEach(function(x) {
            if (x && x.code && !seen[x.code]) { seen[x.code] = 1; hits.push({stock_name: x.name || '', stock_code: x.code}); }
        });
    }
    add((c.stocksByTag[tag] && c.stocksByTag[tag][c.latest]) || []);
    add((c.surgeByTag[tag] && c.surgeByTag[tag][c.latest]) || []);
    add(c.riseByTag[tag] || []);
    var yd = (c.yd20ByTag && c.yd20ByTag[tag]) || [];
    if (!hits.length && !yd.length) return '';
    var safe = tag.replace(/'/g, '');
    var key = 'wt-' + safe;
    var h = '<div class="lt-th-kline">';
    if (hits.length) {
        _tmmThemeKlineOrder[key] = hits;
        h += '<button type="button" class="ms-tp-kline-btn" onclick="event.stopPropagation();_tmmOpenThemeKline(\x27' + safe + '\x27,\x27' + key +
            '\x27)" title="查看 ' + _kplEsc(c.latest.slice(5)) + ' 涨停 / 大涨 / 涨幅>2% 股票的K线走势（' + hits.length + ' 只）">📈 K线走势</button>';
    }
    if (yd.length) {
        h += '<button type="button" class="ms-tp-kline-btn lt-yd-btn" onclick="event.stopPropagation();watchOpenStrongArb(' + c.idx[tag] +
            ')" title="跳到「强势套利」页的该题材：今日创 / 科强势套利 + 近20个交易日大涨过的创业板、科创板股票（' + yd.length + ' 只）">🔥 异动涨停/20cm</button>';
    }
    return h + '</div>';
}

/* 题材操作思考标记：龙头 / 补涨 / 切换 / 套利。默认都不亮，点击点亮（可多选、可全不选），用来逼自己对每个题材想清楚怎么做。
 * 状态按「最新交易日」存在浏览器 localStorage：当天内刷新页面、每 30s 重绘都不丢；换到下一个交易日自动清空重新思考。 */
var _WATCH_MARK_KEY = 'watch_theme_marks_v1';
var _WATCH_MARK_DEFS = [['leader', '龙头'], ['follow', '补涨'], ['switch', '切换'], ['arb', '套利']];
var _watchMarks = {date: '', marks: {}};
function watchMarksLoad(date) {
    var marks = {};
    try {
        var o = JSON.parse(localStorage.getItem(_WATCH_MARK_KEY) || 'null');
        if (o && o.date === date && o.marks) marks = o.marks;
    } catch (e) {}
    _watchMarks = {date: date, marks: marks};
    return marks;
}
function watchThemeMarks(tag) {
    var cur = _watchMarks.marks[tag] || [];
    var h = '<div class="lt-th-marks" title="龙头 / 补涨 / 切换 / 套利：点击点亮，可多选或都不选 —— 先想清楚这个题材怎么做">';
    _WATCH_MARK_DEFS.forEach(function(d) {
        h += '<button type="button" class="lt-mk lt-mk-' + d[0] + (cur.indexOf(d[0]) >= 0 ? ' on' : '') + '" data-theme="' + _kplEsc(tag) + '" data-k="' + d[0] + '" onclick="event.stopPropagation();watchToggleMark(this)">' + d[1] + '</button>';
    });
    return h + '</div>';
}
function watchToggleMark(btn) {
    var theme = btn.getAttribute('data-theme'), k = btn.getAttribute('data-k');
    var list = _watchMarks.marks[theme] || [];
    var i = list.indexOf(k);
    if (i >= 0) list.splice(i, 1); else list.push(k);
    if (list.length) _watchMarks.marks[theme] = list; else delete _watchMarks.marks[theme];
    btn.classList.toggle('on', i < 0);
    try { localStorage.setItem(_WATCH_MARK_KEY, JSON.stringify(_watchMarks)); } catch (e) {}
}

/* 参考列实时分栏：拿到实时涨幅后，卡片立刻在「晋级/阳线（左，涨幅高→低）」与「阴线（右，跌幅大→小）」之间换位，
 * 不必等下一次 30s 整体重绘；每栏内昨日涨停与昨日大涨仍上下分开、中间空一行。口径与渲染器里的分栏完全一致。 */
function watchRebalanceRef() {
    var live = window._watchLiveQuotes || {}, limit = window._watchTodayLimit || {};
    document.querySelectorAll('td.lt-col-ref').forEach(function(td) {
        var left = td.querySelector('.lt-latest-left'), right = td.querySelector('.lt-latest-right');
        if (!left || !right) return;
        var chips = [].slice.call(td.querySelectorAll('.lt-cell-stock'));
        if (!chips.length) return;
        var val = function(c) {
            var code = c.getAttribute('data-code');
            if (live[code] !== undefined) return live[code];
            var v = parseFloat(c.getAttribute('data-pct'));
            return isFinite(v) ? v : null;
        };
        var promoted = function(c) { return !!limit[c.getAttribute('data-code')]; };
        var keyL = function(c) { return promoted(c) ? 1000 + (val(c) || 0) : (val(c) === null ? -1000 : val(c)); };
        var L1 = [], L2 = [], R1 = [], R2 = [];       // 左涨停/左大涨/右涨停/右大涨
        chips.forEach(function(c) {
            var v = val(c), toLeft = promoted(c) || v === null || v >= 0, sur = c.getAttribute('data-surge') === '1';
            (toLeft ? (sur ? L2 : L1) : (sur ? R2 : R1)).push(c);
        });
        var byGain = function(a, b) { return keyL(b) - keyL(a); }, byDrop = function(a, b) { return val(a) - val(b); };
        L1.sort(byGain); L2.sort(byGain); R1.sort(byDrop); R2.sort(byDrop);
        var sig = [L1, L2, R1, R2].map(function(g) { return g.map(function(c) { return c.getAttribute('data-code'); }).join(','); }).join('|');
        if (td._refSig === sig) return;               // 顺序没变，不动 DOM
        td._refSig = sig;
        var box = function(panel) {
            var b = panel.querySelector('.lt-cell-stocks');
            if (!b) {
                var empty = panel.querySelector('.lt-rise-empty'); if (empty) empty.remove();
                b = document.createElement('div'); b.className = 'lt-cell-stocks'; panel.appendChild(b);
            }
            b.textContent = '';
            return b;
        };
        var fill = function(panel, g1, g2) {
            var n = g1.length + g2.length;
            if (!n) {
                var old = panel.querySelector('.lt-cell-stocks'); if (old) old.remove();
                if (!panel.querySelector('.lt-rise-empty')) { var e = document.createElement('div'); e.className = 'lt-rise-empty'; e.textContent = '—'; panel.appendChild(e); }
                return 0;
            }
            var b = box(panel);
            g1.forEach(function(c) { b.appendChild(c); });
            if (g1.length && g2.length) { var sp = document.createElement('div'); sp.className = 'lt-ref-spacer'; b.appendChild(sp); }
            g2.forEach(function(c) { b.appendChild(c); });
            return n;
        };
        var nl = fill(left, L1, L2), nr = fill(right, R1, R2);
        var lt = left.querySelector('.lt-sub-title'), rt = right.querySelector('.lt-sub-title');
        if (lt) lt.textContent = '晋级 / 阳线 · ' + nl;
        if (rt) rt.textContent = '阴线 · ' + nr;
    });
}

/* 最近一次有效涨幅：盘中刷新间隙服务端偶尔不带实时涨幅，沿用上一次的数值（新数据到达即覆盖），绝不显示「待收盘」。 */
function watchLastPct(code, v) {
    var ok = function(x) { return x !== null && x !== undefined && x !== '' && isFinite(Number(x)); };
    var m = window._watchLastPctMap = window._watchLastPctMap || {};
    if (ok(v)) { m[code] = Number(v); return m[code]; }
    var q = (window._watchQuoteCache || {})[code];
    if (q && ok(q.change_pct)) { m[code] = Number(q.change_pct); return m[code]; }
    var l = (window._watchLiveQuotes || {})[code];
    if (ok(l)) return Number(l);
    return ok(m[code]) ? m[code] : null;
}

/* 实时涨幅轮询（分叉自主页面 _ltTrajectoryPollLivePct）：逻辑不变，额外把拿到的实时涨幅记下并触发参考列重新分栏。 */
function watchPollLivePct() {
    if (_ltTrajectoryLivePctBusy) return;
    var cells = document.querySelectorAll('.lt-trajectory-live-close[data-code][data-date], .lt-trajectory-live-open[data-code][data-date]');
    if (!cells.length) return;
    var date = cells[0].getAttribute('data-date') || '';
    var codes = [];
    for (var i = 0; i < cells.length; i++) {
        if (cells[i].getAttribute('data-date') !== date) continue;
        var code = cells[i].getAttribute('data-code') || '';
        if (code && codes.indexOf(code) < 0) codes.push(code);
    }
    if (!date || !codes.length) return;
    _ltTrajectoryLivePctBusy = true;
    fetch('/api/trajectory_live_pct?date=' + encodeURIComponent(date) + '&codes=' + encodeURIComponent(codes.join(',')) + '&_t=' + Date.now())
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var quotes = (result && result.quotes) || {};
            window._watchLiveQuotes = window._watchLiveQuotes || {};
            for (var i = 0; i < cells.length; i++) {
                var el = cells[i];
                if (el.getAttribute('data-date') !== date) continue;
                var q = quotes[el.getAttribute('data-code') || ''];
                if (!q) continue;
                window._watchQuoteCache = window._watchQuoteCache || {};
                window._watchQuoteCache[el.getAttribute('data-code')] = {open_pct: q.open_pct, change_pct: q.change_pct};
                if (el.classList.contains('lt-trajectory-live-open') && q.open_pct !== null && q.open_pct !== undefined && isFinite(Number(q.open_pct))) {
                    var openPct = Number(q.open_pct);
                    el.textContent = (openPct > 0 ? '+' : '') + openPct.toFixed(2) + '%';
                    el.className = openPct > 0 ? 'lt-change-up' : (openPct < 0 ? 'lt-change-down' : 'lt-change-flat');
                    el.removeAttribute('data-code');
                    el.removeAttribute('data-date');
                } else if (el.classList.contains('lt-trajectory-live-close') && q.change_pct !== null && q.change_pct !== undefined && isFinite(Number(q.change_pct))) {
                    var pct = Number(q.change_pct);
                    window._watchLiveQuotes[el.getAttribute('data-code')] = pct;
                    el.textContent = (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
                    el.className = pct > 0 ? 'lt-change-up' : (pct < 0 ? 'lt-change-down' : 'lt-change-flat');
                    var referenceCard = el.closest('.lt-reference-stock');
                    if (referenceCard) referenceCard.classList.toggle('lt-reference-down', pct < 0);
                    if (result.trading) {
                        el.classList.add('lt-trajectory-live-close');
                    } else {
                        el.removeAttribute('data-code');
                        el.removeAttribute('data-date');
                    }
                }
            }
            watchRebalanceRef();
        })
        .catch(function() {})
        .then(function() { _ltTrajectoryLivePctBusy = false; });
}

function watchJumpTheme(i) {
    var el = document.getElementById('wt-row-' + i);
    if (!el) return;
    el.scrollIntoView({behavior: 'smooth', block: 'start'});
    el.classList.remove('lt-row-flash'); void el.offsetWidth; el.classList.add('lt-row-flash');
}
function watchGoNav() {
    var n = document.getElementById('wtThemeNav');
    if (n) n.scrollIntoView({behavior: 'smooth', block: 'start'});
}
function watchBoardKey(code) { return {'主': 'main', '创': 'gem', '科': 'star', '北': 'bj'}[watchBoardOf(code)]; }

/* 首列「题材」下方的表现总结：基准=参考日(昨日)的票 → 最新日表现；再列最新日新增（新首板/其他连板/大涨）。
 * 基准按 连板(高→低) → 首板 → 大涨 分行；结果：最新日涨停=晋级(N板)/涨停，否则=最新日涨跌幅（红涨绿跌，盘中随 30s 轮询刷新）。 */
function watchThemeSummary(tag, c, bodyId) {
    var latest = c.latest;
    var base = (c.referenceByTag[tag] || []).concat(c.refSurgeByTag[tag] || []);
    var today = (c.stocksByTag[tag] && c.stocksByTag[tag][latest]) || [];
    var tSurge = (c.surgeByTag[tag] && c.surgeByTag[tag][latest]) || [];
    if (!base.length && !today.length && !tSurge.length) return '';
    var navs = _ltTrajectoryStockNavs;
    var navRef = bodyId ? ('_ltTrajNavById[\x27' + bodyId + '\x27]') : '_ltTrajectoryStockNavs';
    function fmt(v) { var n = Number(v); return (v === null || v === undefined || v === '' || !isFinite(n)) ? '--' : (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
    function pcls(v) { var n = Number(v); return (v === null || v === undefined || v === '' || !isFinite(n)) ? 'lt-change-flat' : (n > 0 ? 'lt-change-up' : (n < 0 ? 'lt-change-down' : 'lt-change-flat')); }
    function stk(s, resultHtml) {
        var name = (s.name || '').replace(/'/g, ''), code = s.code || '';
        navs.push([{name: name, code: code}]);
        return '<span class="lt-th-stk" title="' + _kplEsc(name + ' ' + code) + '" onclick="event.stopPropagation();openDsStockFromRhythm(\x27' + name + '\x27, \x27' + code + '\x27, \x27\x27, ' + navRef + '[' + (navs.length - 1) + '], 0)">' +
            _kplEsc(name) + (resultHtml ? ' ' + resultHtml : '') + '</span>';
    }
    function liveAttrs(code) { return ' lt-trajectory-live-close" data-code="' + _kplEsc(code) + '" data-date="' + _kplEsc(latest); }
    // 基准的结果：最新日涨停 → 晋级；否则最新日涨跌幅
    // 今日涨停股的「涨停时间 + 涨幅」（盘中涨幅随 30s 轮询更新，收盘后取日线）
    function limitInfo(code) {
        var tl = c.todayLimit[code];
        if (!tl) return '';
        var tm = (tl.first_time && tl.first_time < 999999) ? '<i class="lt-th-time">' + _kplLevelFormatTime(tl.first_time) + '</i>' : '';
        var lp = tl.close_pending ? watchLastPct(code, tl.cur_pct) : null;
        var pct = tl.close_pending ? (lp === null ? '<b class="lt-change-flat' + liveAttrs(code) + '">--</b>' : '<b class="' + pcls(lp) + liveAttrs(code) + '">' + fmt(lp) + '</b>')
            : (tl.close_pct === null || tl.close_pct === undefined ? '' : '<b class="' + pcls(tl.close_pct) + '">' + fmt(tl.close_pct) + '</b>');
        return tm + pct;
    }
    function baseResult(s) {
        var tl = c.todayLimit[s.code];
        if (tl) return limitInfo(s.code) + '<em class="lt-th-up">' + (s.is_surge ? '涨停' : '晋级' + (tl.lianban >= 2 ? tl.lianban + '板' : '')) + '</em>';
        if (s.close_pending) {
            var bp = watchLastPct(s.code, s.cur_pct);
            return bp === null ? '<b class="lt-change-flat' + liveAttrs(s.code) + '">--</b>' : '<b class="' + pcls(bp) + liveAttrs(s.code) + '">' + fmt(bp) + '</b>';
        }
        return '<b class="' + pcls(s.close_pct) + '">' + fmt(s.close_pct) + '</b>';
    }
    var html = '';
    if (base.length) {
        var groups = {}, baseCodes = {};
        base.forEach(function(s) {
            var lv = s.is_surge ? 0 : Math.max(1, s.lianban || 1);
            (groups[lv] = groups[lv] || []).push(s);
            baseCodes[s.code] = true;
        });
        var lvs = Object.keys(groups).map(Number).sort(function(a, b) {
            return (a === 0 ? -1 : a) < (b === 0 ? -1 : b) ? 1 : -1;      // 连板高→低、首板、大涨最后
        });
        html += '<div class="lt-th-sec"><div class="lt-th-sec-title">' + _kplEsc((c.refDate || '').slice(5)) + ' 的票 → ' + _kplEsc(latest.slice(5)) + ' 表现</div>';
        lvs.forEach(function(lv) {
            var lab = lv === 0 ? '大涨' : (lv === 1 ? '首板' : lv + '板');
            html += '<div class="lt-th-row"><span class="lt-th-lv lt-th-lv-' + (lv === 0 ? 'surge' : (lv >= 2 ? 'lb' : 'first')) + '">' + lab + '</span>';
            groups[lv].forEach(function(s) { html += stk(s, baseResult(s)); });
            html += '</div>';
        });
        html += '</div>';
        c._baseCodes = baseCodes;
    } else {
        c._baseCodes = {};
    }
    var bc = c._baseCodes;
    var newFirst = today.filter(function(s) { return !bc[s.code] && (s.lianban || 1) <= 1; });
    var newLb = today.filter(function(s) { return !bc[s.code] && (s.lianban || 1) >= 2; });
    var newSurge = tSurge.filter(function(s) { return !bc[s.code]; });
    if (newFirst.length || newLb.length || newSurge.length) {
        html += '<div class="lt-th-sec"><div class="lt-th-sec-title">' + _kplEsc(latest.slice(5)) + ' 新增</div>';
        if (newLb.length) {
            html += '<div class="lt-th-row"><span class="lt-th-lv lt-th-lv-lb">连板</span>';
            newLb.forEach(function(s) { html += stk(s, limitInfo(s.code) + '<em class="lt-th-up">' + (c.refLimit[s.code] ? '晋级' : '') + s.lianban + '板</em>'); });
            html += '</div>';
        }
        if (newFirst.length) {
            html += '<div class="lt-th-row"><span class="lt-th-lv lt-th-lv-first">新首板</span>';
            newFirst.forEach(function(s) {
                html += stk(s, limitInfo(s.code) + (s.is_restart ? '<i class="lt-th-restart">重启</i>' : ''));
            });
            html += '</div>';
        }
        if (newSurge.length) {
            html += '<div class="lt-th-row"><span class="lt-th-lv lt-th-lv-surge">大涨</span>';
            newSurge.forEach(function(s) {
                html += stk(s, '<b class="' + pcls(s.change_pct) + (s.close_pending ? liveAttrs(s.code) : '') + '">' + fmt(s.change_pct) + '</b>');
            });
            html += '</div>';
        }
        html += '</div>';
    }
    return html;
}

function watchRenderTrajectory(data, bodyId) {
    if (!data || !data.dates || data.dates.length === 0 || !data.freq_by_tag) {
        return '<div class="empty" style="padding:15px;color:#666;font-size:0.82em;">暂无轨迹数据</div>';
    }
    _ltTrajectoryStockNavs = [];   // 每次渲染重置，随自动刷新重渲染避免数组无限增长
    var EXCLUDE_TAGS = ['ST', '并购重组', 'ST摘帽', '实控人变更', '业绩预亏', '风险提示', '中报增长', '国有企业', '英伟达概念', '借壳上市', '资产注入', '定增', '增发', '年报增长', '业绩预增', '高送转'];
    function shouldExclude(tag) {
        for (var ei = 0; ei < EXCLUDE_TAGS.length; ei++) {
            if (tag.indexOf(EXCLUDE_TAGS[ei]) >= 0) return true;
        }
        return false;
    }

    var dates = data.dates.slice();
    dates.reverse();
    var freqByTag = data.freq_by_tag || {};
    var tagTotals = data.tag_totals || {};
    var stocksByTag = data.stocks_by_tag || {};
    var referenceDate = data.reference_enabled ? (data.reference_date || '') : '';
    var referenceByTag = data.reference_stocks_by_tag || {};
    var surgeByTag = data.surge_by_tag || {};                      // 大涨股：创/科/北 涨幅>10% 且未涨停
    var refSurgeByTag = data.reference_surge_by_tag || {};
    var riseByTag = data.rise_by_tag || {};                        // 最新日右栏：未涨停但涨幅>2%（题材匹配含 KPL/开盘红/同花顺）
    var displayCols = dates.map(function(d, i) { return {date: d, isReference: false, latest: i === 0}; });
    if (referenceDate && dates.length) displayCols.splice(1, 0, {date: referenceDate, isReference: true, latest: false});
    var sortedTags = Array.from(new Set(Object.keys(tagTotals).concat(Object.keys(referenceByTag)))).filter(function(t) {
        return !shouldExclude(t);
    });
    // 需求3：标签按「最近活跃优先」排序——(最近有连板的日期↓, 当天最高连板↓, 总数↓)
    var tagRank = {};
    for (var ti = 0; ti < sortedTags.length; ti++) {
        var t = sortedTags[ti];
        var dateCounts = freqByTag[t] || {};
        var lastDate = '';
        for (var di in dateCounts) {
            if (dateCounts[di] > 0 && di > lastDate) lastDate = di;   // YYYY-MM-DD 可直接字典序比较
        }
        var hOnLast = 0;
        var dayStocks = (stocksByTag[t] && stocksByTag[t][lastDate]) || [];
        for (var si = 0; si < dayStocks.length; si++) {
            if ((dayStocks[si].lianban || 0) > hOnLast) hOnLast = dayStocks[si].lianban;
        }
        tagRank[t] = {lastDate: lastDate, hOnLast: hOnLast, total: tagTotals[t] || 0};
    }
    sortedTags.sort(function(a, b) {
        var ra = tagRank[a], rb = tagRank[b];
        if (ra.lastDate !== rb.lastDate) return (ra.lastDate > rb.lastDate) ? -1 : 1;   // 最近活跃在前
        if (ra.hOnLast !== rb.hOnLast) return rb.hOnLast - ra.hOnLast;                    // 当天最高板降序
        return rb.total - ra.total;                                                      // 总数降序
    });
    if (sortedTags.length > 60) sortedTags = sortedTags.slice(0, 60);

    watchMarksLoad(dates[0]);
    window._watchLiveQuotes = {};      // 本轮渲染以服务端当前涨幅为准，之后由实时轮询覆盖
    var sumCtx = {latest: dates[0], refDate: referenceDate, referenceByTag: referenceByTag, refSurgeByTag: refSurgeByTag,
                  stocksByTag: stocksByTag, surgeByTag: surgeByTag, riseByTag: riseByTag, todayLimit: {}, refLimit: {}, refAll: {},
                  yd20ByTag: data.yd20 || {}, idx: {}};
    sortedTags.forEach(function(t, i) { sumCtx.idx[t] = i; });
    window._watchSortedTags = sortedTags.slice();
    window._watchYd20 = data.yd20 || {};
    window._watchStrong20 = data.strong20 || null;
    window._watchTrajData = data;
    window._watchStrength = data.strength || null;
    Object.keys(referenceByTag).forEach(function(t) { (referenceByTag[t] || []).forEach(function(x) { sumCtx.refLimit[x.code] = 1; sumCtx.refAll[x.code] = 1; }); });
    Object.keys(refSurgeByTag).forEach(function(t) { (refSurgeByTag[t] || []).forEach(function(x) { sumCtx.refAll[x.code] = 1; }); });
    window._watchTodayLimit = sumCtx.todayLimit;
    Object.keys(stocksByTag).forEach(function(t) {
        ((stocksByTag[t] && stocksByTag[t][dates[0]]) || []).forEach(function(x) { sumCtx.todayLimit[x.code] = {lianban: x.lianban || 1, first_time: x.first_time, close_pct: x.close_pct, close_pending: x.close_pending}; });
    });
    var HUES = [212, 350, 38, 138, 270, 18, 178, 320];     // 莫兰迪色相循环（雾蓝/豆沙/沙驼/灰绿/藕紫/陶土/灰青/紫灰），低饱和由 CSS 控制；导航按钮与行标题同色
    // 最新日涨停数 TOP5 → R1~R5（同数量时保持表格顺序）
    var limitCnt = function(tag) { return ((stocksByTag[tag] && stocksByTag[tag][dates[0]]) || []).length; };
    var rankOf = {};
    sortedTags.map(function(t, i) { return {t: t, i: i, n: limitCnt(t)}; })
        .filter(function(x) { return x.n > 0; })
        .sort(function(a, b) { return b.n - a.n || a.i - b.i; })
        .slice(0, 5).forEach(function(x, r) { rankOf[x.t] = r + 1; });
    // 新题材：前一交易日该题材没有出现（无涨停、无大涨），最新日出现（有涨停或大涨）
    var prevDay = dates[1] || '';
    var appeared = function(tag, d) {
        return !!d && (((freqByTag[tag] || {})[d] || 0) > 0 || (((surgeByTag[tag] || {})[d] || []).length > 0));
    };
    var isNewTheme = {};
    sortedTags.forEach(function(t) { if (prevDay && appeared(t, dates[0]) && !appeared(t, prevDay)) isNewTheme[t] = 1; });
    var newTitle = '新题材：' + prevDay.slice(5) + ' 没有出现，' + dates[0].slice(5) + ' 新出现';
    var newBadge = function(tag) { return isNewTheme[tag] ? '<span class="lt-new-badge" title="' + newTitle + '">NEW</span>' : ''; };
    var newMini = function(tag) { return isNewTheme[tag] ? '<span class="lt-new-mini" title="' + newTitle + '"></span>' : ''; };
    var rBadge = function(tag) { return rankOf[tag] ? '<span class="lt-r-badge lt-r-' + rankOf[tag] + '" title="最新日涨停数第 ' + rankOf[tag] + '（' + limitCnt(tag) + ' 只）">R' + rankOf[tag] + '</span>' : ''; };
    var html = '<div class="lt-theme-nav" id="wtThemeNav"><span class="lt-theme-nav-title">题材导航<small>R1~R5 = 涨停数 TOP5 · 红点 = 新题材</small></span>';
    sortedTags.forEach(function(tag, i) {
        var n = limitCnt(tag);
        html += '<button class="lt-theme-nav-btn' + (rankOf[tag] ? ' lt-nav-top' : '') + '" style="--th-h:' + HUES[i % HUES.length] + '" onclick="watchJumpTheme(' + i + ')" title="跳转到 ' + _kplEsc(tag) + '">' +
            rBadge(tag) + newMini(tag) + _kplEsc(tag) + (n ? ' <i>' + n + '</i>' : '') + '</button>';
    });
    html += '</div>';
    html += '<div class="lt-trajectory-wrapper"><table class="lt-trajectory-matrix">';
    html += '<tr><th class="lt-trajectory-col-header lt-col-theme">题材</th>';
    displayCols.forEach(function(col) {
        if (col.isReference) {
            html += '<th class="lt-trajectory-col-header lt-reference-header lt-col-ref" title="' + _kplEsc(col.date) + ' 的票，价格为最新交易日表现"><div class="lt-th-top">参考列 · ' + _kplEsc(col.date.slice(5)) + '</div><div class="lt-latest-split"><div class="lt-latest-left"><small>晋级 / 阳线 · 涨幅↓</small></div><div class="lt-latest-right lt-ref-right"><small>阴线 · 跌幅↓</small></div></div></th><th class="lt-col-gap"></th>';
        } else {
            var dateLabel = col.date.slice(5) + (col.latest ? (_twsRefreshGate() ? ' · 盘中' : ' · 最新') : '');
            if (col.latest) {
                html += '<th class="lt-trajectory-col-header lt-col-latest" title="' + col.date + '"><div class="lt-th-top">' + dateLabel + '</div><div class="lt-latest-split"><div class="lt-latest-left"><small>涨停 / 大涨</small></div><div class="lt-latest-right"><small>涨幅&gt;2% 未涨停</small></div></div></th>';
            } else {
                html += '<th class="lt-trajectory-col-header" title="' + col.date + '">' + dateLabel + '</th>';
            }
        }
    });
    html += '</tr>';

    sortedTags.forEach(function(tag, tagIdx) {
        var total = tagTotals[tag] || 0;
        var dateCounts = freqByTag[tag] || {};
        html += '<tr class="lt-theme-row" id="wt-row-' + tagIdx + '" style="--th-h:' + HUES[tagIdx % HUES.length] + '">';
        html += '<td class="lt-trajectory-row-header lt-th-cell" title="' + _kplEsc(tag) + ' (共' + total + '次)"><div class="lt-th-name">' + newBadge(tag) + rBadge(tag) + '<span class="lt-tag-link" title="点击查看该题材的涨停节奏（题材复盘）" onclick="event.stopPropagation();watchOpenTheme(\x27' + (tag||'').replace(/'/g,'') + '\x27)">' + _kplEsc(tag) + '</span> <span class="lt-th-total">' + total + '</span></div>' + watchThemeKlineBtn(tag, sumCtx) + watchThemeSummary(tag, sumCtx, bodyId) + watchThemeMarks(tag) + '</td>';
        // 连板序号逻辑: 从最右（最旧）到最左（最新），连续出现则递增，断板则重置为1
        var counter = 0;
        var seqMap = {};  // date → counter value
        for (var di = dates.length - 1; di >= 0; di--) {
            var d = dates[di];
            if (dateCounts[d]) {
                counter++;
                seqMap[d] = counter;
            } else {
                counter = 0;
                seqMap[d] = 0;
            }
        }
        displayCols.forEach(function(col) {
            var d = col.date;
            var cellStocks = col.isReference ? ((referenceByTag[tag] || []).slice()) : ((stocksByTag[tag] && stocksByTag[tag][d]) || []);
            var cnt = col.isReference ? cellStocks.length : (dateCounts[d] || 0);
            var surgeStocks = col.isReference ? (refSurgeByTag[tag] || []).slice() : ((surgeByTag[tag] && surgeByTag[tag][d]) || []);
            var riseStocks = (col.latest && !col.isReference) ? (riseByTag[tag] || []) : [];
            if (cnt > 0 || surgeStocks.length > 0 || riseStocks.length > 0) {
                var seq = col.isReference ? (seqMap[d] || 1) : (seqMap[d] || 0);
                var cls = '';
                var marker = '';
                if (cnt === 0) { cls = 'lt-surge-only'; marker = ''; }
                else if (seq === 1) { cls = 'lt-first'; marker = '①'; }
                else if (seq === 2) { cls = 'lt-second'; marker = '②'; }
                else if (seq === 3) { cls = 'lt-third'; marker = '③'; }
                else if (seq === 4) { cls = 'lt-fourth'; marker = '④'; }
                else { cls = 'lt-fifth'; marker = seq; }
                html += '<td class="lt-trajectory-cell ' + cls + (col.isReference ? ' lt-reference-cell lt-col-ref' : '') + (col.latest ? ' lt-col-latest' : '') + '">';
                var isSplit = (col.latest && !col.isReference) || col.isReference;
                var tagLabel = cnt > 1 ? tag.slice(0, 4) + '(+' + cnt + ')' : tag.slice(0, 4);
                // 格子内列出该题材当日的股票（涨停在前、大涨在后）
                var allStocks = cellStocks.concat(surgeStocks);
                var refSplitAt = -1, refRightCount = 0, refSpacer1 = -1, refSpacer2 = -1, leftCount = allStocks.length;
                if (col.isReference) {
                    // 参考列：晋级/阳线在左（涨幅高→低），阴线在右（跌幅大→小）；每栏内「昨日涨停」与「昨日大涨」上下分开，中间空一行
                    var val = function(x) { var v = Number(x.cur_pct !== undefined && x.cur_pct !== null ? x.cur_pct : x.close_pct); return (x.cur_pct === null && x.close_pct === null) || !isFinite(v) ? null : v; };
                    var promoted = function(x) { return !!sumCtx.todayLimit[x.code]; };
                    var keyL = function(x) { return promoted(x) ? 1000 + (val(x) || 0) : (val(x) === null ? -1000 : val(x)); };
                    var leftLim = [], leftSur = [], rightLim = [], rightSur = [];
                    allStocks.forEach(function(x) {
                        var v = val(x), toLeft = promoted(x) || v === null || v >= 0;
                        (toLeft ? (x.is_surge ? leftSur : leftLim) : (x.is_surge ? rightSur : rightLim)).push(x);
                    });
                    var byGain = function(a, b) { return keyL(b) - keyL(a); }, byDrop = function(a, b) { return val(a) - val(b); };
                    leftLim.sort(byGain); leftSur.sort(byGain); rightLim.sort(byDrop); rightSur.sort(byDrop);
                    allStocks = leftLim.concat(leftSur, rightLim, rightSur);
                    leftCount = leftLim.length + leftSur.length;
                    refRightCount = rightLim.length + rightSur.length;
                    refSplitAt = leftCount;
                    if (leftLim.length && leftSur.length) refSpacer1 = leftLim.length;
                    if (rightLim.length && rightSur.length) refSpacer2 = leftCount + rightLim.length;
                }
                if (isSplit) {
                    // 层次：题材标题条（跨左右两栏）→ 两栏各自小标题 → 股票
                    html += '<div class="lt-cell-title"><span class="lt-marker">' + marker + '</span>' + _kplEsc(tagLabel) + '</div>';
                    html += '<div class="lt-latest-split"><div class="lt-latest-left"><div class="lt-sub-title">' + (col.isReference ? '晋级 / 阳线' : '涨停 / 大涨') + ' · ' + leftCount + '</div>';
                } else {
                    html += '<span class="lt-marker">' + marker + '</span>' + _kplEsc(tagLabel);
                }
                if (allStocks.length > 0) {
                    var navIdx = _ltTrajectoryStockNavs.length;
                    var navList = [];
                    for (var si = 0; si < allStocks.length; si++) {
                        navList.push({name: allStocks[si].name || '', code: allStocks[si].code || ''});
                    }
                    _ltTrajectoryStockNavs.push(navList);
                    html += '<div class="lt-cell-stocks">';
                    var surgeSepDone = false;
                    for (var si = 0; si < allStocks.length; si++) {
                        var s = allStocks[si];
                        if (col.isReference && si === refSplitAt && refRightCount) html += '</div></div><div class="lt-latest-right lt-ref-right"><div class="lt-sub-title">阴线 · ' + refRightCount + '</div><div class="lt-cell-stocks">';
                        if (col.isReference && (si === refSpacer1 || si === refSpacer2)) html += '<div class="lt-ref-spacer"></div>';
                        var sName = (s.name || '').replace(/'/g, '');
                        var sCode = s.code || '';
                        if (!sName || !sCode) continue;
                        var latestCol = !col.isReference && (d === dates[0]);   // dates 已 reverse，[0] 即最新交易日
                        var refPctNow = (s.cur_pct !== undefined && s.cur_pct !== null) ? s.cur_pct : s.close_pct;
                        var referenceDown = col.isReference && refPctNow !== null && refPctNow !== undefined && Number(refPctNow) < 0;
                        if (col.isReference) { /* 参考列按涨跌分栏，不再按涨停/大涨分隔 */ }
                        else if (s.is_surge && !surgeSepDone && si > 0) { html += '<div class="lt-surge-sep"><span>大涨 &gt;10%</span></div>'; surgeSepDone = true; }
                        else if (s.is_surge && !surgeSepDone) { html += '<div class="lt-surge-sep lt-surge-sep-top"><span>大涨 &gt;10%</span></div>'; surgeSepDone = true; }
                        var boardMark = '<i class="lt-board lt-board-' + watchBoardKey(sCode) + '">' + watchBoardOf(sCode) + '</i>';
                        var lbCls = s.is_surge ? 'lt-cell-stock-surge' : s.is_restart ? 'lt-cell-stock-restart'
                                 : (s.lianban >= 5 ? 'lt-lb-high'
                                 : 'lt-lb-' + (s.lianban >= 2 ? s.lianban : 1));
                        var chipCls = 'lt-cell-stock ' + lbCls + (latestCol ? ' lt-latest' : '') + (col.isReference ? ' lt-reference-stock' : '') + (referenceDown ? ' lt-reference-down' : '');
                        // 晋级：昨日(参考列)的涨停/大涨票，今日涨停 → 最新列与参考列同一只票都打「晋级」；
                        // NEW：最新列中昨日不在参考列的新首板（含重启）/新增大涨
                        var flagHtml = '';
                        var flagUp = '<i class="lt-flag lt-flag-up" title="晋级：昨日涨停/大涨，今日涨停">晋级</i>';
                        if (col.isReference) {
                            if (sumCtx.todayLimit[sCode]) flagHtml = flagUp;
                        } else if (latestCol) {
                            if (!s.is_surge && sumCtx.refAll[sCode]) flagHtml = flagUp;
                            else if (!sumCtx.refAll[sCode] && (s.is_surge || (s.lianban || 1) <= 1)) flagHtml = '<i class="lt-flag lt-flag-new" title="' + (s.is_surge ? '新增大涨' : '新首板') + '">NEW</i>';
                        }
                        var restartMark = s.is_restart ? ' <i class="lt-restart-mark">重启</i>' : '';
                        var miniTags = '';
                        if (s.tags && s.tags.length) {
                            for (var ti = 0; ti < s.tags.length; ti++) {
                                miniTags += '<i class="lt-tag-mini">' + _kplEsc(s.tags[ti]) + '</i>';
                            }
                        }
                        var navRef = bodyId ? ('_ltTrajNavById[\x27' + bodyId + '\x27]') : '_ltTrajectoryStockNavs';
                        var cellTm = (s.first_time && s.first_time < 999999) ? '<span class="lt-cell-time">' + _kplLevelFormatTime(s.first_time) + '</span>' : '';
                        var fmtPct = function(value) {
                            if (value === null || value === undefined || value === '') return '--';
                            var n = Number(value);
                            return isFinite(n) ? (n > 0 ? '+' : '') + n.toFixed(2) + '%' : '--';
                        };
                        var pctClass = function(value) {
                            if (value === null || value === undefined || value === '') return 'lt-change-flat';
                            var n = Number(value);
                            return n > 0 ? 'lt-change-up' : (n < 0 ? 'lt-change-down' : 'lt-change-flat');
                        };
                        // 盘中：服务端带的实时涨幅(cur_pct) → 本页上一轮轮询缓存，都没有才显示「待收盘」；新数据到达即替换，不出现空档
                        var qc = (window._watchQuoteCache || {})[sCode] || {};
                        var hasNum = function(v) { return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); };
                        var openVal = hasNum(s.open_pct) ? s.open_pct : (s.close_pending && hasNum(qc.open_pct) ? qc.open_pct : null);
                        var liveVal = watchLastPct(sCode, !s.close_pending ? s.close_pct : s.cur_pct);
                        var openText = fmtPct(openVal);
                        var closeText = fmtPct(liveVal);
                        var closeClass = pctClass(liveVal);
                        var priceDate = col.isReference ? dates[0] : d;
                        var openPending = s.close_pending && !hasNum(s.open_pct);
                        var liveOpenAttrs = openPending ? ' lt-trajectory-live-open" data-code="' + _kplEsc(sCode) + '" data-date="' + _kplEsc(priceDate) : '';
                        var liveCloseAttrs = s.close_pending ? ' lt-trajectory-live-close" data-code="' + _kplEsc(sCode) + '" data-date="' + _kplEsc(priceDate) : '';
                        var priceLine = '<span class="lt-cell-stock-ohlc" title="' + _kplEsc(priceDate) + ' 开盘涨跌幅 / 收盘涨跌幅">' +
                            '<em>开</em><b class="' + pctClass(openVal) + liveOpenAttrs + '">' + openText + '</b><i class="lt-ohlc-divider">·</i><em>收</em><b class="' + closeClass + liveCloseAttrs + '">' + closeText + '</b></span>';
                        html += '<span class="' + chipCls + '" data-code="' + _kplEsc(sCode) + '" data-surge="' + (s.is_surge ? 1 : 0) + '" data-pct="' + (refPctNow === null || refPctNow === undefined ? '' : refPctNow) + '" title="' + _kplEsc(sName + ' · 开 ' + openText + ' · 收 ' + closeText) + '" onclick="event.stopPropagation();openDsStockFromRhythm(\x27' + sName + '\x27, \x27' + sCode + '\x27, \x27\x27, ' + navRef + '[' + navIdx + '], ' + si + ')">' +
                            '<span class="lt-cell-stock-main">' + boardMark + _kplEsc(sName) + cellTm + (s.is_surge ? ' <b class="lt-surge-b">大涨</b>' : ' <b>' + s.lianban + '板</b>') + miniTags + restartMark + '</span>' + priceLine + flagHtml + '</span>';
                    }
                    html += '</div>';
                }
                if (col.latest && !col.isReference) {
                    html += '</div><div class="lt-latest-right"><div class="lt-sub-title">未涨停 &gt;2% · ' + riseStocks.length + '<span class="lt-sub-cap">开盘 / 现价</span></div>';
                    var riseMain = riseStocks.filter(function(x) { return watchBoardOf(x.code) === '主'; });
                    var riseGem = riseStocks.filter(function(x) { return watchBoardOf(x.code) !== '主'; });
                    var riseOrd = riseMain.concat(riseGem);          // 上：主板；下：创/科/北（20cm 系）
                    var riseSub = function(t, n) { return '<div class="lt-rise-sub">' + t + ' · ' + n + '</div>'; };
                    if (riseOrd.length) {
                        html += riseSub('主板', riseMain.length) + (riseMain.length ? '' : '<div class="lt-rise-empty">—</div>');
                        var riseNavIdx = _ltTrajectoryStockNavs.length;
                        _ltTrajectoryStockNavs.push(riseOrd.map(function(x) { return {name: x.name || '', code: x.code || ''}; }));
                        var riseNavRef = bodyId ? ('_ltTrajNavById[\x27' + bodyId + '\x27]') : '_ltTrajectoryStockNavs';
                        riseOrd.forEach(function(x, xi) {
                            if (xi === riseMain.length) html += riseSub('创/科/北', riseGem.length);
                            var rn = (x.name || '').replace(/'/g, '');
                            var xq = (window._watchQuoteCache || {})[x.code] || {};
                            var rv = Number(x.change_pct);
                            var ov = (x.open_pct === null || x.open_pct === undefined) ? (xq.open_pct === undefined || xq.open_pct === null ? null : Number(xq.open_pct)) : Number(x.open_pct);
                            var pc = function(v) { return v > 0 ? 'lt-change-up' : (v < 0 ? 'lt-change-down' : 'lt-change-flat'); };
                            var fp = function(v) { return (v === null || !isFinite(v)) ? '--' : (v > 0 ? '+' : '') + v.toFixed(2) + '%'; };
                            var attr = function(kind) { return ' lt-trajectory-live-' + kind + '" data-code="' + _kplEsc(x.code) + '" data-date="' + _kplEsc(dates[0]); };
                            var liveCur = x.close_pending ? attr('close') : '';
                            var liveOpen = (x.close_pending && ov === null) ? attr('open') : '';
                            // 近15个交易日内最近一次涨停/大涨：M(+N)，M=当时连板数（大涨记 1），N=断板天数；名称后空一格
                            var hist = (x.prev_m !== undefined && x.prev_m !== null)
                                ? '<i class="lt-rise-hist' + (x.prev_m >= 3 ? ' hot' : '') + '" title="' + _kplEsc(x.prev_date.slice(5)) + ' ' + (x.prev_m >= 2 ? x.prev_m + '连板' : '首板/大涨') + '，已断板 ' + x.prev_n + ' 天">' + x.prev_m + '(+' + x.prev_n + ')</i>'
                                : '<i class="lt-rise-hist"></i>';
                            var px = (x.open_px ? '开盘价 ' + Number(x.open_px).toFixed(2) : '') + (x.price ? ' · 现价 ' + Number(x.price).toFixed(2) : '');
                            html += '<div class="lt-rise-stk" title="' + _kplEsc(rn + ' ' + x.code + (px ? ' · ' + px : '')) + '" onclick="event.stopPropagation();openDsStockFromRhythm(\x27' + rn + '\x27, \x27' + x.code + '\x27, \x27\x27, ' + riseNavRef + '[' + riseNavIdx + '], ' + xi + ')">' +
                                '<i class="lt-board lt-board-' + watchBoardKey(x.code) + '">' + watchBoardOf(x.code) + '</i><span class="lt-rise-name">' + _kplEsc(rn) + '</span>' + hist +
                                '<b class="' + (ov === null ? 'lt-change-flat' : pc(ov)) + liveOpen + '">' + fp(ov) + '</b><b class="' + pc(rv) + liveCur + '">' + fp(rv) + '</b></div>';
                        });
                    } else {
                        html += '<div class="lt-rise-empty">—</div>';
                    }
                    html += '</div></div>';
                } else if (col.isReference) {
                    html += refRightCount ? '</div></div>' : '</div><div class="lt-latest-right lt-ref-right"><div class="lt-sub-title">阴线 · 0</div><div class="lt-rise-empty">—</div></div></div>';
                }
                html += '</td>';
            } else {
                html += '<td class="lt-trajectory-cell-empty' + (col.isReference ? ' lt-reference-cell lt-col-ref' : '') + (col.latest ? ' lt-col-latest' : '') + '">-</td>';
            }
            if (col.isReference) html += '<td class="lt-col-gap"></td>';
        });
        html += '</tr>';
    });
    html += '</table></div>';
    html += _ltRenderTrajectorySummary(data.summary);
    // 每个独立窗口（实时/题材风向）各自保存导航数组，供 chip 弹框左右导航
    if (bodyId) {
        _ltTrajNavById[bodyId] = _ltTrajectoryStockNavs;
    }
    if (!_ltTrajectoryLivePctTimer) _ltTrajectoryLivePctTimer = setInterval(_ltTrajectoryPollLivePct, 30000);
    setTimeout(_ltTrajectoryPollLivePct, 0);
    return html;
}



/* ===== 那些异动的涨停与20cm：近20个交易日大涨（>10%）过的创业板/科创板股票 + 涨停过的主板股票，按 KPL 题材归类，题材顺序与「涨停原因标签轨迹」一致；
 * 每个题材内上下两部分（虚线分割）：上 = 主板，下 = 创业板 / 科创板，两部分排序逻辑一致 ===== */
function watchJumpYd20(i) {
    var el = document.getElementById('wyd-row-' + i) || document.getElementById('watchYd20Section');
    if (!el) return;
    el.scrollIntoView({behavior: 'smooth', block: 'start'});
    el.classList.remove('lt-row-flash'); void el.offsetWidth; el.classList.add('lt-row-flash');
}
var _watchYdNavs = [];
var _wydKB = {main: true, gem: true};      // 异动走势弹框：主 / 创·科 显示开关（默认全部显示）
var _wydKAll = [];
function watchYd20Kline(name, fav) {
    var list = (window._watchYdShown || window._watchYd20 || {})[name] || [];
    if (fav) list = list.filter(function(x) { return watchYdFavHas(x.code); });
    var key = (fav ? 'wyf-' : 'wyd-') + name.replace(/'/g, '');
    _wydKAll = list.map(function(x) { return {stock_name: x.name, stock_code: x.code}; });
    _tmmThemeKlineOrder[key] = _wydKAll.slice();
    _tmmOpenThemeKline(name.replace(/'/g, ''), key);
    var body = document.getElementById('tmmThemeKlineBody'), colbar = document.getElementById('tmmThemeKlineColbar');
    if (!body || !colbar) return;
    var nMain = _wydKAll.filter(function(x) { return watchBoardKey(x.stock_code) === 'main'; }).length;
    colbar.insertAdjacentHTML('afterend', '<div class="kpl-kline-colbar wyd-kl-board" id="wydKlBoard"><span class="kpl-kline-colbar-label">板块:</span>' +
        '<button type="button" class="kpl-kline-colbtn" data-k="main" onclick="watchYdKlineBoard(\'main\')">主板 10cm <i>' + nMain + '</i></button>' +
        '<button type="button" class="kpl-kline-colbtn" data-k="gem" onclick="watchYdKlineBoard(\'gem\')">创 / 科 20cm <i>' + (_wydKAll.length - nMain) + '</i></button></div>');
    watchYdKlineApply(true);
}
function watchYdKlineBoard(k) { _wydKB[k] = !_wydKB[k]; watchYdKlineApply(); }
function watchYdKlineApply(first) {
    var body = document.getElementById('tmmThemeKlineBody');
    if (!body) return;
    [].forEach.call(body.querySelectorAll('#wydKlBoard .kpl-kline-colbtn'), function(b) { b.classList.toggle('active', !!_wydKB[b.getAttribute('data-k')]); });
    var hits = _wydKAll.filter(function(x) { return _wydKB[watchBoardKey(x.stock_code) === 'main' ? 'main' : 'gem']; });
    _tmmThemeKlineHits = hits;
    var counter = document.getElementById('tmmThemeKlineCounter');
    if (counter) counter.textContent = hits.length + ' 只股票 · 日K / 分时';
    if (first && hits.length === _wydKAll.length) return;      // 默认全部显示：弹框已渲染好，不重复渲染
    var old = body.querySelector('.concept-kline-grid'), cols = old ? old.style.gridTemplateColumns : '';
    [].forEach.call(body.querySelectorAll('.concept-kline-grid, .wyd-kl-empty'), function(e) { e.remove(); });
    if (!hits.length) { body.insertAdjacentHTML('beforeend', '<div class="empty wyd-kl-empty" style="padding:24px;text-align:center;">没有选中的板块，请至少选择一项</div>'); return; }
    body.insertAdjacentHTML('beforeend', renderKplKlineGrid(hits));
    var g = body.querySelector('.concept-kline-grid');
    if (g && cols) g.style.gridTemplateColumns = cols;
}

/* ===== 我的收藏（5角星）：按股票代码存 localStorage；收藏模块沿用下方同款题材块 / 卡片，只展示收藏的股票 ===== */
var _wydFav = (function() { try { return JSON.parse(localStorage.getItem('watchYdFav') || '{}') || {}; } catch (e) { return {}; } })();
function watchYdFavHas(code) { return !!_wydFav[code]; }
function watchYdFavToggle(code, name, ev) {
    if (ev) { ev.stopPropagation(); ev.preventDefault(); }
    if (_wydFav[code]) delete _wydFav[code]; else _wydFav[code] = {name: name, t: Date.now()};
    try { localStorage.setItem('watchYdFav', JSON.stringify(_wydFav)); } catch (e) {}
    var on = !!_wydFav[code];
    [].forEach.call(document.querySelectorAll('.wyd-star[data-c="' + code + '"]'), function(e) { e.classList.toggle('on', on); e.textContent = on ? '★' : '☆'; });
    watchYdFavRender();
}
function watchYdFavOpen() {
    var b = document.getElementById('watchYdFavBody'), a = document.getElementById('watchYdFavArrow');
    if (!b) return;
    var open = b.style.display === 'none';
    b.style.display = open ? '' : 'none';
    if (a) a.textContent = open ? '▼' : '▶';
}
var _WYD_ORDER = {lb: 0, first: 1, surge: 2, broken: 3};
function watchYdSort(a, b) {
    return (_WYD_ORDER[a.status] - _WYD_ORDER[b.status]) ||
        (a.status === 'lb' ? b.streak - a.streak : (a.status === 'broken' ? a.gap - b.gap : 0)) || (b.last_pct - a.last_pct) || (a.code < b.code ? -1 : 1);
}
function watchYdIsMain(st) { return watchBoardKey(st.code) === 'main'; }
function watchYdLabel(st) { return st.status === 'lb' ? st.streak + '板' : (st.status === 'first' ? '首板' : (st.status === 'surge' ? '大涨' : '断' + st.gap + '日')); }
function watchRenderYd20() {
    var body = document.getElementById('watchYd20Body');
    if (!body) return;
    var raw = window._watchYd20 || {}, order = (window._watchSortedTags || []).slice();
    // 只保留轨迹里实际展示的题材行；只属于未展示题材（被排除/超出60行）的股票并入「未归类」
    var yd = {}, shown = {}, orphan = {};
    order.forEach(function(t) { if (raw[t] && raw[t].length) { yd[t] = raw[t]; raw[t].forEach(function(x) { shown[x.code] = 1; }); } });
    Object.keys(raw).forEach(function(t) {
        if (yd[t]) return;
        raw[t].forEach(function(x) { if (!shown[x.code]) orphan[x.code] = x; });
    });
    // 排序：盘中按当日涨幅（高→低）；收盘后沿用后端的 连板 > 首板 > 大涨 > 断N日
    var live = typeof _twsRefreshGate === 'function' && _twsRefreshGate();
    var orphanList = Object.keys(orphan).map(function(c) { return orphan[c]; }).sort(watchYdSort);
    if (orphanList.length) yd['未归类'] = orphanList;
    if (live) {
        Object.keys(yd).forEach(function(t) {
            yd[t] = yd[t].slice().sort(function(a, b) { return (b.cur_pct == null ? -999 : b.cur_pct) - (a.cur_pct == null ? -999 : a.cur_pct); });
        });
    }
    // 每个题材内：主板在上、创业板/科创板在下（各自保持上面的排序）
    Object.keys(yd).forEach(function(t) {
        var m = yd[t].filter(watchYdIsMain), g = yd[t].filter(function(x) { return !watchYdIsMain(x); });
        yd[t] = m.concat(g);
    });
    window._watchYdShown = yd;
    var note = document.getElementById('watchYdSortNote');
    if (note) note.textContent = live ? '盘中按当日涨幅排序' : '按 连板 > 首板 > 大涨 > 断板 排序';
    var rows = [];
    order.forEach(function(t, i) { if (yd[t]) rows.push({name: t, i: i}); });
    if (yd['未归类']) rows.push({name: '未归类', i: -1});
    window._watchYdIndex = [];
    if (!rows.length) { body.innerHTML = '<div class="lt-trajectory-loading">近20个交易日暂无涨停的主板 / 大涨的创业板、科创板股票</div>'; return; }
    _watchYdNavs = [];
    var HUES = [212, 350, 38, 138, 270, 18, 178, 320];
    var uniq = {}, firstCard = {};
    rows.forEach(function(r) { yd[r.name].forEach(function(x) { uniq[x.code] = 1; }); });
    var cnt = document.getElementById('watchYd20Count');
    if (cnt) cnt.textContent = Object.keys(uniq).length + ' 只 · ' + rows.length + ' 个题材';
    function fmt(v) { v = Number(v); return (v > 0 ? '+' : '') + v.toFixed(2) + '%'; }
    function cls(v) { return Number(v) >= 0 ? 'lt-change-up' : 'lt-change-down'; }
    function blockHtml(r, k, list, fav) {
        var h = '';
    
        var hue = HUES[(r.i >= 0 ? r.i : k) % HUES.length];
        var nm = r.name.replace(/'/g, '');
        var blockId = (fav ? 'wyf-row-' : 'wyd-row-') + (r.i >= 0 ? r.i : 'x' + k);
        if (!fav) window._watchYdIndex.push({type: 'theme', name: r.name, id: blockId, n: list.length});
        var navIdx = _watchYdNavs.length;
        _watchYdNavs.push(list.map(function(x) { return {name: x.name, code: x.code}; }));
        var c = {lb: 0, first: 0, surge: 0, broken: 0}, nMain = 0;
        list.forEach(function(x) { c[x.status]++; if (watchYdIsMain(x)) nMain++; });
        h += '<div class="wyd-block" id="' + blockId + '" data-t="' + _kplEsc(r.name.toLowerCase()) + '" data-tn="' + _kplEsc(r.name) + '" style="--th-h:' + hue + '">' +
            '<div class="wyd-side"><div class="lt-th-name wyd-name">' +
            (r.name === '未归类' ? _kplEsc(r.name) : '<span class="lt-tag-link" title="点击查看该题材的涨停节奏（题材复盘）" onclick="watchOpenTheme(\x27' + nm + '\x27)">' + _kplEsc(r.name) + '</span>') +
            ' <span class="lt-th-total">' + list.length + '</span></div>' +
            '<div class="wyd-stat"><span class="wyd-s-lb">连板 <b>' + c.lb + '</b></span><span class="wyd-s-first">首板 <b>' + c.first + '</b></span><span class="wyd-s-surge">大涨 <b>' + c.surge + '</b></span><span class="wyd-s-broken">断 <b>' + c.broken + '</b></span></div>' +
            '<div class="wyd-btns"><button type="button" class="ms-tp-kline-btn" onclick="watchYd20Kline(\x27' + nm + '\x27' + (fav ? ',1' : '') + ')" title="查看该题材近20个交易日涨停过的主板 / 大涨过的创业板、科创板股票K线走势（' + list.length + ' 只）">📈 异动走势</button>' +
            (r.i >= 0 ? '<button type="button" class="ms-tp-kline-btn wyd-up" onclick="watchJumpTheme(' + r.i + ')" title="回到轨迹中的该题材">↑ 轨迹</button>' : '') + '</div></div>' +
            '<div class="wyd-parts">';
        list.forEach(function(st, si) {
            if (si === 0 || (si === nMain && nMain > 0)) {
                if (si > 0) h += '</div>';
                h += '<div class="wyd-split' + (si === 0 ? ' wyd-split-top' : '') + '"><span>' + '↑ 主板 10cm　｜　↓ 创 / 科 20cm' + '</span></div>' + '<div class="wyd-grid' + (si < nMain ? ' wyd-grid-main' : ' wyd-grid-gem') + '">';
            }
            var snm = (st.name || '').replace(/'/g, '');
            var cardId = '';
            if (!fav && !firstCard[st.code]) {
                firstCard[st.code] = cardId = 'wyd-c-' + st.code;
                window._watchYdIndex.push({type: 'stock', name: st.name, code: st.code, id: cardId, theme: r.name});
            }
            var tip = st.days.map(function(d) { return d.date.slice(5) + ' ' + fmt(d.pct); }).join('  ');
            var trKey = st.trend ? (st.trend === 'yin' ? 'n' : 'y') + Math.min(st.trend_n, 4) : '';
            var trTxt = !st.trend ? '' : (st.trend === 'yin' ? st.trend_n + '阴' : (st.trend_n === 1 ? '首阳' : st.trend_n + '阳'));
            var trTip = !st.trend ? '' : (st.trend === 'yin' ? '连续第 ' + st.trend_n + ' 个阴线' : '阴线之后第 ' + st.trend_n + ' 个阳线' + (st.trend_n === 1 ? '（阴线回调后的首阳）' : ''));
            h += '<div class="wyd-card wyd-' + st.status + '" data-n="' + _kplEsc((st.name + ' ' + st.code).toLowerCase()) + '" data-c="' + st.code + '" data-b="' + watchBoardOf(st.code) + '" data-tr="' + trKey + '" data-gap="' + st.gap + '"' +
                (cardId ? ' id="' + cardId + '"' : '') + ' title="' + _kplEsc(snm + ' ' + st.code + '｜' + trTip + '｜近20日大涨：' + tip) + '" onclick="openDsStockFromRhythm(\x27' + snm + '\x27, \x27' + st.code + '\x27, \x27\x27, _watchYdNavs[' + navIdx + '], ' + si + ')">' +
                '<div class="wyd-c-top"><i class="lt-board lt-board-' + watchBoardKey(st.code) + '">' + watchBoardOf(st.code) + '</i>' +
                '<span class="wyd-c-name">' + _kplEsc(snm) + '</span><code>' + st.code + '</code><span class="wyd-badge wyd-b-' + st.status + '">' + watchYdLabel(st) + '</span>' +
                '<span class="wyd-star' + (watchYdFavHas(st.code) ? ' on' : '') + '" data-c="' + st.code + '" title="收藏 / 取消收藏" onclick="watchYdFavToggle(\x27' + st.code + '\x27, \x27' + snm + '\x27, event)">' + (watchYdFavHas(st.code) ? '★' : '☆') + '</span></div>' +
                (st.cur_pct != null ? '<div class="wyd-c-bot"><small>最新</small><span class="' + cls(st.cur_pct) + '">' + fmt(st.cur_pct) + '</span>' +
                    (trTxt ? '<span class="wyd-tr wyd-tr-' + st.trend + (st.trend === 'yang' && st.trend_n === 1 ? ' first' : '') + '" title="' + trTip + '">' + trTxt + '</span>' : '') + '</div>' : '') + '</div>';
        });
        h += '</div></div></div>';
        return h;
    }
    window._watchYdBlockHtml = blockHtml;
    var h = '';
    rows.forEach(function(r, k) { h += blockHtml(r, k, yd[r.name], false); });
    body.innerHTML = h;
    watchYdFactorRender();
    watchYdFilter();
    watchYdFavRender();
}

/* 我的收藏模块：与下方同款题材块，只含收藏的股票；题材顺序、题材内排序、主板在上 / 创科在下 与下方一致 */
function watchYdFavRender() {
    var body = document.getElementById('watchYdFavBody');
    if (!body) return;
    var yd = window._watchYdShown || {}, order = (window._watchSortedTags || []).slice(), rows = [];
    var favYd = {};
    order.forEach(function(t, i) { if (yd[t]) { var l = yd[t].filter(function(x) { return watchYdFavHas(x.code); }); if (l.length) { favYd[t] = l; rows.push({name: t, i: i}); } } });
    if (yd['未归类']) { var lu = yd['未归类'].filter(function(x) { return watchYdFavHas(x.code); }); if (lu.length) { favYd['未归类'] = lu; rows.push({name: '未归类', i: -1}); } }
    var seen = {}, n = 0;
    rows.forEach(function(r) { favYd[r.name].forEach(function(x) { if (!seen[x.code]) { seen[x.code] = 1; n++; } }); });
    var cnt = document.getElementById('watchYdFavCount'), total = Object.keys(_wydFav).length;
    if (cnt) cnt.textContent = n + ' 只 · ' + rows.length + ' 个题材' + (total > n ? '（另有 ' + (total - n) + ' 只近20日已无异动，暂不显示）' : '');
    if (!rows.length) { body.innerHTML = '<div class="lt-trajectory-loading">' + (total ? '收藏的股票近20日暂无异动' : '还没有收藏：点下方卡片右上角的 ☆ 即可加入') + '</div>'; return; }
    if (!window._watchYdBlockHtml) return;
    body.innerHTML = rows.map(function(r, k) { return window._watchYdBlockHtml(r, k, favYd[r.name], true); }).join('');
}

/* 搜索框：题材 / 股票名称 / 代码 自动补全，范围 = 本章节下面所有的题材和股票 */
function watchYdSuggest() {
    var inp = document.getElementById('watchYdSearch'), box = document.getElementById('watchYdSug');
    if (!inp || !box) return;
    var q = inp.value.trim().toLowerCase();
    if (!q) { box.classList.remove('on'); box.innerHTML = ''; return; }
    var idx = window._watchYdIndex || [];
    var hit = idx.filter(function(x) { return x.name.toLowerCase().indexOf(q) >= 0 || (x.code && x.code.indexOf(q) >= 0); });
    hit.sort(function(a, b) {
        var pa = a.name.toLowerCase().indexOf(q) === 0 ? 0 : 1, pb = b.name.toLowerCase().indexOf(q) === 0 ? 0 : 1;
        return pa - pb || (a.type === b.type ? 0 : (a.type === 'theme' ? -1 : 1));
    });
    hit = hit.slice(0, 12);
    box.innerHTML = hit.length ? hit.map(function(x, i) {
        return '<div class="wyd-sug-i" data-i="' + idx.indexOf(x) + '"><em>' + (x.type === 'theme' ? '题材' : '个股') + '</em><span>' + _kplEsc(x.name) + '</span>' +
            '<small>' + (x.type === 'theme' ? x.n + ' 只' : x.code + ' · ' + _kplEsc(x.theme)) + '</small></div>';
    }).join('') : '<div class="wyd-sug-none">没有匹配的题材或股票</div>';
    box.classList.add('on');
}
/* 过滤：市场（创/科）、阴阳（首阳 / x阳 / x阴）、断板天数 ≤ N、搜索（题材 / 股票）；各组不选 = 不限制。
 * 搜题材名 → 显示该题材全部股票；搜股票名称/代码 → 只显示命中的卡片；再与其余条件取交集。 */
var _wydF = {boards: {}, trends: {}, combo: ''};
function watchYdFilterToggle(group, key, el) {
    var m = _wydF[group];
    if (m[key]) delete m[key]; else m[key] = 1;
    if (el) el.classList.toggle('on', !!m[key]);
    watchYdFilter();
}
function watchYdFilterReset() {
    _wydF = {boards: {}, trends: {}, combo: ''};
    watchYdFactorRender();
    [].forEach.call(document.querySelectorAll('#watchYdFilter .wyd-f-chip.on:not(.wyd-f-factor)'), function(e) { e.classList.remove('on'); });
    var n = document.getElementById('watchYdBreak'), q = document.getElementById('watchYdSearch');
    if (n) n.value = '';
    if (q) q.value = '';
    var sg = document.getElementById('watchYdSug');
    if (sg) sg.classList.remove('on');
    watchYdFilter();
}
function watchYdFilter() {
    var inp = document.getElementById('watchYdSearch'), body = document.getElementById('watchYd20Body');
    if (!inp || !body) return;
    var q = inp.value.trim().toLowerCase(), shown = 0;
    var nb = document.getElementById('watchYdBreak'), maxBreak = nb && nb.value !== '' ? Number(nb.value) : null;
    var hasB = Object.keys(_wydF.boards).length > 0, hasT = Object.keys(_wydF.trends).length > 0;
    var combo = _wydF.combo && (window._watchYdCombos || {})[_wydF.combo];
    var active = !!q || hasB || hasT || maxBreak !== null || !!combo, seen = {};
    var old = body.querySelector('.wyd-nomatch');
    if (old) old.remove();
    [].forEach.call(body.querySelectorAll('.wyd-block'), function(b) {
        var themeHit = !q || b.getAttribute('data-t').indexOf(q) >= 0, n = 0;
        var comboBlock = !combo || combo.tags.indexOf(b.getAttribute('data-tn')) >= 0;
        [].forEach.call(b.querySelectorAll('.wyd-card'), function(c) {
            var ok = comboBlock && (!combo || combo.codes[c.getAttribute('data-c')]) && (themeHit || c.getAttribute('data-n').indexOf(q) >= 0) &&
                (!hasB || _wydF.boards[c.getAttribute('data-b')]) &&
                (!hasT || _wydF.trends[c.getAttribute('data-tr')]) &&
                (maxBreak === null || Number(c.getAttribute('data-gap')) <= maxBreak);
            c.style.display = ok ? '' : 'none';
            if (ok) { n++; seen[c.getAttribute('data-n')] = 1; }
        });
        b.style.display = n ? '' : 'none';
        if (n) shown++;
    });
    var st = document.getElementById('watchYdStat');
    if (st) st.innerHTML = active ? '匹配 <b>' + Object.keys(seen).length + '</b> 只 · ' + shown + ' 个题材' : '';
    if (active && !shown) body.insertAdjacentHTML('afterbegin', '<div class="lt-trajectory-loading wyd-nomatch">没有符合当前过滤条件的题材或股票</div>');
}
function watchYdPick(i) {
    var x = (window._watchYdIndex || [])[i];
    var box = document.getElementById('watchYdSug');
    if (box) box.classList.remove('on');
    var inp = document.getElementById('watchYdSearch');
    if (!x || !inp) return;
    inp.value = x.name;
    watchYdFilter();
    var sec = document.getElementById('watchYd20Body');
    window.scrollTo({top: sec.getBoundingClientRect().top + window.scrollY - 150, behavior: 'smooth'});
}
document.addEventListener('input', function(e) { if (e.target && e.target.id === 'watchYdSearch') { watchYdFilter(); watchYdSuggest(); } });
document.addEventListener('focusin', function(e) { if (e.target && e.target.id === 'watchYdSearch') watchYdSuggest(); });
document.addEventListener('keydown', function(e) {
    if (!e.target || e.target.id !== 'watchYdSearch') return;
    if (e.key === 'Enter') { var f = document.querySelector('#watchYdSug .wyd-sug-i'); if (f) watchYdPick(Number(f.getAttribute('data-i'))); }
    else if (e.key === 'Escape') { document.getElementById('watchYdSug').classList.remove('on'); }
});
document.addEventListener('mousedown', function(e) {
    var it = e.target && e.target.closest && e.target.closest('#watchYdSug .wyd-sug-i');
    if (it) { e.preventDefault(); watchYdPick(Number(it.getAttribute('data-i'))); return; }
    if (!(e.target && e.target.closest && e.target.closest('.wyd-search'))) { var b = document.getElementById('watchYdSug'); if (b) b.classList.remove('on'); }
});


/* ===== 利好因子加权 =====
 * 热门标签 = 「细分题材晋级」最新日有涨停的标签。两两组合 A + B（A 分数更高），在下方「近20日大涨股」里找同时带 A、B 的股票
 * （标签 = 该股在本章节出现的题材行）。自带组合不推荐：今日涨停且今日标签同时含 A、B 的股票（例：粤芯半导自带 芯片+次新股）不计入；
 * 剔除后没有股票的组合不显示。
 * 加权分（每次刷新 / 有新涨停时随数据重算）：
 *   标签分 = 早盘分 + 数量分
 *     早盘分 = 40 × (1 − 该标签今日最早封板的交易分钟数 / 240)，9:25 封板满分 40，15:00 为 0（午休不计）
 *     数量分 = 12 × √(今日涨停数 + 今日大涨数)，数量越多越高（今日大涨 = 创/科 今日涨幅>10% 未涨停）
 *   组合分 = 标签 A 分 + 标签 B 分；按组合分从高到低排序。 */
function watchYdTradeMin(t) {      // HHMMSS → 距 9:25 的交易分钟（午休 11:30~13:00 不计）
    t = Number(t);
    if (!t || t >= 999999) return null;
    var m = Math.floor(t / 10000) * 60 + Math.floor(t / 100) % 100;
    if (m > 780) m -= 90; else if (m > 690) m = 690;
    return Math.max(0, m - 565);
}
function watchYdFmtTime(t) {
    t = Number(t);
    return t && t < 999999 ? ('0' + Math.floor(t / 10000)).slice(-2) + ':' + ('0' + Math.floor(t / 100) % 100).slice(-2) : '--';
}
function watchYdFactors() {
    var shown = window._watchYdShown || {}, data = (typeof _themeWindStrengthData !== 'undefined') ? _themeWindStrengthData : null;
    var days = data && data.promotion && data.promotion.days;
    if (!days || !days.length) return [];
    var today = days[days.length - 1], info = {}, todayTags = {};
    (today.themes || []).forEach(function(t) {
        var first = 999999;
        (t.stocks || []).forEach(function(st) {
            if (st.first_time && st.first_time < first) first = st.first_time;
            (todayTags[st.code] = todayTags[st.code] || {})[t.theme] = 1;
        });
        var n = t.cnt || (t.stocks || []).length;
        if (n > 0) info[t.theme] = {cnt: n, first: first, surge: 0};     // 今日没有涨停的不算热门标签
    });
    var codeTags = {}, tags = [];
    Object.keys(shown).forEach(function(t) {
        if (t === '未归类' || !info[t]) return;
        tags.push(t);
        shown[t].forEach(function(st) {
            if (watchYdIsMain(st)) return;                        // 利好因子只看创/科近20日大涨股
            (codeTags[st.code] = codeTags[st.code] || {})[t] = 1;
            if (st.status === 'surge') info[t].surge++;          // 今日大涨（gap=0 且未涨停）
        });
    });
    tags.forEach(function(t) {
        var i = info[t], m = watchYdTradeMin(i.first);
        i.early = m === null ? 0 : 40 * (1 - Math.min(m, 240) / 240);
        i.num = 12 * Math.sqrt(i.cnt + i.surge);
        i.score = i.early + i.num;
    });
    var out = [];
    for (var i = 0; i < tags.length; i++) {
        for (var j = i + 1; j < tags.length; j++) {
            var a = tags[i], b = tags[j];
            if (info[b].score > info[a].score || (info[b].score === info[a].score && b < a)) { var x = a; a = b; b = x; }
            var stocks = shown[a].filter(function(st) {
                var tt = todayTags[st.code];
                return !watchYdIsMain(st) && codeTags[st.code][b] && !(tt && tt[a] && tt[b]);
            });
            if (!stocks.length) continue;
            out.push({a: a, b: b, ia: info[a], ib: info[b], score: info[a].score + info[b].score, stocks: stocks});
        }
    }
    out.sort(function(p, q) { return (q.score - p.score) || (q.stocks.length - p.stocks.length) || (p.a < q.a ? -1 : 1); });
    return out;
}
function watchYdFactorRender() {
    var box = document.getElementById('watchYdFactor');
    if (!box) return;
    var list = watchYdFactors(), cnt = document.getElementById('watchYdFactorCnt');
    window._watchYdCombos = {};
    if (cnt) cnt.textContent = list.length;
    if (_wydF.combo && !list.some(function(c) { return c.a + '|' + c.b === _wydF.combo; })) _wydF.combo = '';
    if (!list.length) { box.innerHTML = '<div class="wyd-f-none">暂无符合条件的组合（今日涨停标签交叉后，近20日大涨股里没有同时带两个标签、且非今日涨停自带的股票）</div>'; return; }
    function tagHtml(t, i) {
        return '<span class="wyd-fx-tag" title="' + _kplEsc(t + '：今日涨停 ' + i.cnt + ' + 大涨 ' + i.surge + '，最早封板 ' + watchYdFmtTime(i.first) + '，标签分 ' + i.score.toFixed(1) + '（早盘 ' + i.early.toFixed(1) + ' + 数量 ' + i.num.toFixed(1) + '）') + '">' +
            _kplEsc(t) + '<i>' + (i.cnt + i.surge) + '</i><small>' + watchYdFmtTime(i.first) + '</small></span>';
    }
    box.innerHTML = '<div class="wyd-factor-head">⚡ 利好因子加权 <small>今日有涨停的标签 × 标签，近20日大涨股交叉命中 · 点击一组只看该组合 · 加权分 = 两标签分之和（标签分 = 涨停越早越高 + 涨停/大涨数量越多越高）· 随刷新实时重算</small></div><div class="wyd-factor-list">' +
        list.map(function(c, i) {
            var key = c.a + '|' + c.b;
            window._watchYdCombos[key] = {tags: [c.a, c.b], codes: {}};
            c.stocks.forEach(function(st) { window._watchYdCombos[key].codes[st.code] = 1; });
            var names = c.stocks.slice(0, 6).map(function(st) { return _kplEsc(st.name); }).join('、') + (c.stocks.length > 6 ? ' 等' + c.stocks.length + '只' : '');
            return '<div class="wyd-fx' + (_wydF.combo === key ? ' on' : '') + '" data-k="' + _kplEsc(key) + '" onclick="watchYdFactorPick(this)">' +
                '<b class="wyd-fx-rank">' + (i + 1) + '</b>' + tagHtml(c.a, c.ia) + '<em>+</em>' + tagHtml(c.b, c.ib) +
                '<span class="wyd-fx-score" title="加权分 = ' + c.ia.score.toFixed(1) + ' + ' + c.ib.score.toFixed(1) + '">' + c.score.toFixed(0) + '</span><span class="wyd-fx-stocks">' + names + '</span></div>';
        }).join('') + '</div>';
}
function watchYdFactorPick(el) {
    var key = el.getAttribute('data-k');
    _wydF.combo = _wydF.combo === key ? '' : key;
    [].forEach.call(document.querySelectorAll('#watchYdFactor .wyd-fx'), function(e) { e.classList.toggle('on', e.getAttribute('data-k') === _wydF.combo); });
    watchYdFilter();
    if (_wydF.combo) { var b = document.getElementById('watchYd20Body'); window.scrollTo({top: b.getBoundingClientRect().top + window.scrollY - 150, behavior: 'smooth'}); }
}
function watchYdFactorToggle() {
    var box = document.getElementById('watchYdFactor'), btn = document.getElementById('watchYdFactorBtn');
    if (!box) return;
    var open = box.style.display === 'none';
    box.style.display = open ? '' : 'none';
    if (btn) btn.classList.toggle('on', open);
}
