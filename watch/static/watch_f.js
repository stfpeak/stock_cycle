/* F 页：风向标。目标：一眼看出今天哪些「亮瞎眼的一致」在带队、它们发散出什么属性、谁在跟风，
 * 以及今日题材结构（主升 / 轮动 / 提案 / 炸板发酵）和近 10 个交易日的运行轨迹。
 * 数据：/api/fx_compass（6688 的 _fx_build）。盘中 15s 刷新；点近10日卡片可回看当日。 */
(function () {
    var fCxSig = '', fCx = {mode: '', a: -1, b: -1, view: 'list', limit: 24}, fSort = (function () { try { return localStorage.getItem('watchFSort') || 't'; } catch (e) { return 't'; } })(), fData = null, fDate = '', fTimer = null, fBusy = false, fWake = null, fY = 0;
    var KIND = {
        yz_up: {n: '一字板晋级', c: '#ff5252', d: '连板股一字开盘，竞价就定了'},
        open_up: {n: '连板开盘晋级', c: '#ff8a3d', d: '连板股开盘即封（9:30~9:31）'},
        rebound: {n: '断板反包', c: '#e040fb', d: '2 天内断板后，开盘 10 分钟内（≤9:40）反包上板'},
        yz_first: {n: '首板一字', c: '#ffca28', d: '首板直接一字，无换手'},
        fast: {n: '开盘快封', c: '#66bb6a', d: '9:36 之前封板（首板/连板都算）'},
        big: {n: '大市值大涨', c: '#26c6da', d: '总市值≥500亿且涨幅≥3%'}
    };
    var ORDER = ['yz_up', 'open_up', 'rebound', 'yz_first', 'fast'];

    function esc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function lbHtml(n) { return n > 1 ? '<b class="f-lb f-lb' + Math.min(n, 5) + '">' + n + '板</b>' : (n === 1 ? '<span class="f-lb0">首板</span>' : ''); }
    function timeHtml(t) { return t === '09:25' ? '竞价' : (t || ''); }
    /* 两层标签：①涨停原因+简介（热色）②开盘啦 板块+tags（暗色），与时间轴同源并补全 */
    function layers(s) {
        var rt = s.rt || [], seen = {}, a = [];
        rt.forEach(function (t) { seen[t] = 1; });
        (s.aux || s.tags || []).forEach(function (t) { if (!seen[t]) { seen[t] = 1; a.push(t); } });
        if (!rt.length && (!a.length || layOff)) return '';
        return '<span class="f-lay">' + (rt.length ? '<span class="f-l1">' + tagsHtml(rt, 'f-tag-hot') + '</span>' : '') + (a.length && !layOff ? '<span class="f-l2">' + tagsHtml(a) + '</span>' : '') + '</span>';
    }
    var layOff = false;
    function withLay(html, s) { var l = layers(s); return l ? '<span class="f-sc">' + html + l + '</span>' : html; }
    function chip(s) {
        return withLay(chip0(s), s);
    }
    function chip0(s) {
        return '<span class="f-chip f-st' + (s.zb ? ' f-zb' : '') + '" data-code="' + s.code + '" data-name="' + esc(s.name) + '">' + esc(s.name) +
            (s.lb > 1 ? '<b class="f-lb f-lb' + Math.min(s.lb, 5) + '">' + s.lb + '</b>' : '') +
            (s.t ? '<small>' + timeHtml(s.t) + '</small>' : '') + (s.yz ? '<i class="f-yz">一字</i>' : '') +
            (s.zb ? '<i class="f-bomb">炸</i>' : s.zbn ? '<i class="f-bomb f-bomb2">炸' + s.zbn + '</i>' : '') + '</span>';
    }
    function tagsHtml(tags, cls) { return (tags || []).map(function (t) { return '<em class="f-tag ' + (cls || '') + '">' + esc(t) + '</em>'; }).join(''); }
    function pct(p) { return p == null ? '' : '<b class="' + (p >= 0 ? 'f-up' : 'f-dn') + '">' + (p >= 0 ? '+' : '') + Number(p).toFixed(1) + '%</b>'; }

    /* 发散结构树：根=领头/提案/炸板属性，枝=属性（或角色），叶=跟风票 */
    function treeHtml(rootHtml, branches) {
        return '<div class="f-tree">' + rootHtml + '<ul class="f-br">' + branches.map(function (b) {
            return '<li class="' + (b.cls || '') + '"><div class="f-node">' + b.label + '</div>' + (b.leaves ? '<div class="f-chips f-leaves">' + b.leaves + '</div>' : '') + '</li>';
        }).join('') + '</ul></div>';
    }
    function fundHtml(c) {
        if (c.fund == null) return c.auction ? '<span class="f-fund f-dim">封单 竞价中</span>' : '';
        var t = c.trend, tr = '';
        if (t) tr = '<b class="f-tr f-tr-' + t.state + '">' + (t.state === 'up' ? '↑加强' : t.state === 'down' ? '↓减弱' : '→持平') + ' ' + (t.d >= 0 ? '+' : '') + t.d + '亿<small>/' + t.min + '分</small></b>';
        else if (fData && fData.live) tr = '<small class="f-dim">趋势采集中</small>';
        return '<span class="f-fund">封单 <b>' + c.fund + '</b> 亿</span>' + tr;
    }
    function rankBadges(c) {
        if (c.kind === 'big') return '';
        var t = c.rk_t <= 3 ? '<i class="f-rk f-rk-t" title="最早上板第' + c.rk_t + '">⏱' + c.rk_t + '</i>' : '';
        var f = c.fund != null && c.rk_f <= 3 ? '<i class="f-rk f-rk-f" title="封单第' + c.rk_f + '">💰' + c.rk_f + '</i>' : '';
        var s = c.trend && c.trend.d > 0 && c.rk_s <= 3 ? '<i class="f-rk f-rk-s" title="封单加强第' + c.rk_s + '">📈' + c.rk_s + '</i>' : '';
        return t + f + s;
    }
    function dzCard(c) {
        var k = KIND[c.kind];
        var meta = c.kind === 'big'
            ? '<span class="f-mv">' + c.mv + ' 亿</span>' + pct(c.pct) + (c.open_pct != null ? '<small class="f-op">开' + (c.open_pct >= 0 ? '+' : '') + c.open_pct + '%</small>' : '')
            : lbHtml(c.lb) + '<small class="f-time">' + (c.auction ? '竞价' : timeHtml(c.t)) + '</small>' + (c.yz && c.kind === 'rebound' ? '<i class="f-yz">一字</i>' : '');
        var root = '<div class="f-root"><div class="f-lead"><span class="f-name f-st" data-code="' + c.code + '" data-name="' + esc(c.name) + '">' + esc(c.name) + '</span>' +
            (c.board !== '主' ? '<span class="f-bd">' + c.board + '</span>' : '') + meta + rankBadges(c) + '</div>' +
            (c.kind === 'big' ? '' : '<div class="f-fundrow">' + fundHtml(c) + '</div>') + '</div>';
        var br = (c.follow || []).map(function (f) {
            return {label: '<em class="f-tag f-tag-hot">' + esc(f.tag) + '</em><span class="f-bn">发散 → ' + f.n + ' 只跟风</span>', leaves: f.stocks.map(chip).join('')};
        });
        if (!br.length) br = [{label: '<span class="f-nofl">暂无同属性跟风涨停（独立走强）' + (c.tags && c.tags.length ? ' · ' + c.tags.slice(0, 2).map(esc).join(' / ') : '') + '</span>', cls: 'f-br-none'}];
        return '<div class="f-card f-dz" style="--k:' + k.c + '">' + treeHtml(root, br) + '</div>';
    }
    function sortCards(arr) {
        var key = fSort === 'f' ? 'rk_f' : fSort === 's' ? 'rk_s' : 'rk_t';
        return arr.slice().sort(function (a, b) {
            if (key === 'rk_s') { var da = (a.trend && a.trend.d) || -1e9, db = (b.trend && b.trend.d) || -1e9; if (da !== db) return db - da; }
            return (a[key] || 99) - (b[key] || 99);
        });
    }
    function rankBoard(d) {
        var list = d.dazzle.filter(function (c) { return c.kind !== 'big'; });
        if (!list.length) return '';
        function col(title, key, val, hint) {
            var arr = list.slice().sort(function (a, b) { return a[key] - b[key]; }).filter(function (c) { return val(c) != null; });
            return '<div class="f-rkc"><div class="f-rkh">' + title + '<small>' + hint + '</small></div>' + (arr.length ? arr.map(function (c, i) {
                return '<div class="f-rki"><b class="f-rkn">' + (i + 1) + '</b><span class="f-st" data-code="' + c.code + '" data-name="' + esc(c.name) + '">' + esc(c.name) + '</span>' + (c.lb > 1 ? '<b class="f-lb f-lb' + Math.min(c.lb, 5) + '">' + c.lb + '</b>' : '') +
                    '<em style="--k:' + KIND[c.kind].c + '">' + KIND[c.kind].n.slice(0, 4) + '</em><span class="f-rkv">' + val(c) + '</span></div>';
            }).join('') : '<div class="f-dim f-rkw">暂无（盘中约 2 分钟后出现）</div>') + '</div>';
        }
        return '<div class="f-rank">' +
            col('⏱ 最早上板', 'rk_t', function (c) { return c.auction ? '竞价' : timeHtml(c.t) + (c.fund != null ? ' · ' + c.fund + '亿' : ''); }, '同刻按封单') +
            col('💰 封单最大', 'rk_f', function (c) { return c.fund != null ? c.fund + ' 亿' : null; }, '封板资金') +
            col('📈 封单加强', 'rk_s', function (c) { return c.trend && c.trend.d > 0 ? '+' + c.trend.d + '亿 /' + c.trend.min + '分' : null; }, '近5分钟增量') + '</div>';
    }
    function leadChip(c) { return withLay(leadChip0(c), c); }
    function leadChip0(c) {
        var k = KIND[c.kind], t = c.trend;
        var tr = t ? '<b class="f-tr f-tr-' + t.state + '">' + (t.state === 'up' ? '↑' : t.state === 'down' ? '↓' : '→') + (t.d >= 0 ? '+' : '') + t.d + '</b>' : '';
        return '<span class="f-lchip f-st" style="--k:' + k.c + '" data-code="' + c.code + '" data-name="' + esc(c.name) + '"><i class="f-lk">' + k.n.slice(0, 4) + '</i>' + esc(c.name) +
            (c.lb > 1 ? '<b class="f-lb f-lb' + Math.min(c.lb, 5) + '">' + c.lb + '</b>' : '') + '<small>' + (c.auction ? '竞价' : timeHtml(c.t)) + '</small>' +
            (c.fund != null ? '<span class="f-lf">' + c.fund + '亿</span>' : '') + tr + rankBadges(c) + '</span>';
    }
    function sortLeaders(arr) {
        var key = fSort === 'f' ? 'rk_f' : fSort === 's' ? 'rk_s' : 'rk_t';
        return arr.slice().sort(function (a, b) { return (yzLb(b) - yzLb(a)) || ((a[key] || 99) - (b[key] || 99)); });
    }
    function yzLb(c) { return (c.kind === 'yz_up' || c.kind === 'yz_first') ? (c.lb || 1) : 0; }   // 竞价一字：板数越高越靠前，非一字为 0
    function attrTree(a, spont) {
        layOff = true;
        try { return attrTree0(a, spont); } finally { layOff = false; }
    }
    function attrTagsHtml(tags, cls) {      // 属性名可点：跳到首页「涨停原因标签轨迹」对应题材行
        return (tags || []).map(function (t) { return '<em class="f-tag f-jt ' + (cls || '') + '" data-jt="' + esc(t) + '" title="跳转到首页标签轨迹">' + esc(t) + '</em>'; }).join('');
    }
    function attrTree0(a, spont) {
        var lds = sortLeaders(a.leaders || []);
        var first = lds.length ? lds[0].t || '竞价' : (a.waves[0] && a.waves[0].t0);
        var last = a.waves.length ? a.waves[a.waves.length - 1].t1 : '';
        var root = '<div class="f-root"><div class="f-lead">' + attrTagsHtml(a.tags, spont ? 'f-tag-new' : 'f-tag-hot') + '<span class="f-cnt">' + a.n + ' 只涨停 · ' + timeHtml(first) + ' → ' + last + '</span></div></div>';
        var br = [];
        if (lds.length) br.push({label: '<span class="f-bn f-bn-lead">⭐ 开盘带头 ' + lds.length + ' 只</span><small class="f-dim">一致性早已确认，后面的跟风是它们发酵出来的</small>', leaves: lds.map(leadChip).join('')});
        a.waves.forEach(function (w, i) {
            br.push({label: '<span class="f-bn">' + (a.waves.length > 1 ? '第' + (i + 1) + '波 ' : '跟风 ') + w.t0 + (w.t1 !== w.t0 ? ' ~ ' + w.t1 : '') + ' · ' + w.n + ' 只</span>', leaves: w.stocks.map(chip).join('')});
        });
        if (a.zb && a.zb.length) br.push({label: '<span class="f-bn f-bn-zb">💥 同属性炸板 ' + a.zb.length + ' 只</span>', leaves: a.zb.map(chip).join('')});
        return '<div class="f-card f-at' + (spont ? ' f-at-sp' : '') + '">' + treeHtml(root, br) + '</div>';
    }
    function dazzleHtml(d) {
        var by = {};
        d.dazzle.forEach(function (c) { (by[c.kind] = by[c.kind] || []).push(c); });
        var seg = [['t', '最早上板'], ['f', '封单最大'], ['s', '封单加强']].map(function (x) {
            return '<button type="button" class="f-seg' + (fSort === x[0] ? ' on' : '') + '" data-sort="' + x[0] + '">' + x[1] + '</button>';
        }).join('');
        var bigs = by.big || [];
        var cv = d.cover || {}, cvOk = cv.zt === cv.zt_in && cv.zb === cv.zb_in;
        var cover = '<div class="f-cover' + (cvOk ? '' : ' f-cover-bad') + '">' + (cvOk ? '✓' : '⚠') + ' 涨停 ' + cv.zt_in + '/' + cv.zt + ' 已入树 · 炸板 ' + cv.zb_in + '/' + cv.zb + ' 已入炸板发酵</div>';
        var out = '<h2 class="f-h">① 亮瞎眼的一致 <small>竞价/开盘就确认的强一致；同属性的涨停按时间整合成一棵发酵树</small><span class="f-sorts">排序 ' + seg + '</span></h2>' + cover + rankBoard(d);
        var any = false;
        ORDER.forEach(function (k) {
            var arr = by[k];
            if (!arr) return;
            any = true;
            out += '<div class="f-kstrip" style="--k:' + KIND[k].c + '"><span class="f-ksn"><b>' + KIND[k].n + '</b> ' + arr.length + '<small>' + KIND[k].d + '</small></span><div class="f-krows">' + sortLeaders(arr).map(function (c) { return '<div class="f-krow">' + leadChip(c) + '</div>'; }).join('') + '</div></div>';
        });
        if (!any) out += '<div class="f-empty">暂无亮瞎眼的一致（竞价 9:25 后出现）</div>';
        var key = fSort === 'f' ? 'rk_f' : fSort === 's' ? 'rk_s' : 'rk_t';
        var attrs = (d.attrs || []).slice().sort(function (x, y) {
            var bx = Math.min.apply(null, x.leaders.map(function (c) { return c[key] || 99; }).concat([99])), by2 = Math.min.apply(null, y.leaders.map(function (c) { return c[key] || 99; }).concat([99]));
            var yx = Math.max.apply(null, x.leaders.map(yzLb).concat([0])), yy = Math.max.apply(null, y.leaders.map(yzLb).concat([0]));
            return (yy - yx) || bx - by2 || y.n - x.n;
        });
        out += '<h2 class="f-h f-h2">🌳 属性发酵树 <small>按属性整合：带头票 → 按时间连成的各波跟风（同一只票只挂在它所属的主属性下）</small></h2>';
        out += attrs.length ? '<div class="f-grid f-grid-at">' + attrs.map(function (a) { return attrTree(a, false); }).join('') + '</div>' : '<div class="f-empty">暂无带头票发酵出跟风</div>';
        if ((d.spont || []).length) out += '<h2 class="f-h f-h2">🌱 其他属性 <small>没有开盘带头票的涨停，按各自最大的属性归树（盘中自发）</small></h2><div class="f-grid f-grid-at">' + d.spont.map(function (a) { return attrTree(a, true); }).join('') + '</div>';
        if ((d.orphans || []).length) out += '<div class="f-big f-solo"><span class="f-bigh">孤票 <small>没有同属性的涨停</small></span><div class="f-chips">' + d.orphans.map(chip).join('') + '</div></div>';
        var solo = {}; (d.solo || []).forEach(function (c) { solo[c] = 1; });
        var soloCards = d.dazzle.filter(function (c) { return solo[c.code]; });
        if (soloCards.length) out += '<div class="f-big f-solo"><span class="f-bigh">独立走强 <small>同属性没有跟风涨停</small></span>' + soloCards.map(leadChip).join('') + '</div>';
        if (bigs.length) {
            out += '<div class="f-big"><span class="f-bigh">大市值大涨 <small>≥500亿 · ≥3%</small></span>' + bigs.map(function (c) {
                return withLay('<span class="f-bchip f-st" data-code="' + c.code + '" data-name="' + esc(c.name) + '">' + esc(c.name) + pct(c.pct) + '<small>' + c.mv + '亿</small></span>', c);
            }).join('') + '</div>';
        }
        return out;
    }
    function noL2(fn) { layOff = true; try { return fn(); } finally { layOff = false; } }
    function proposeHtml(d) { return noL2(function () { return proposeHtml0(d); }); }
    function proposeHtml0(d) {
        var out = '<h2 class="f-h">② 新题材提案 <small>首板打头、近 5 个交易日没涨停过的属性，今日有人跟涨</small></h2>';
        if (!d.propose.length) return out + '<div class="f-empty">今日没有新题材提案</div>';
        return out + '<div class="f-grid">' + d.propose.map(function (p) {
            var root = '<div class="f-root"><div class="f-lead"><span class="f-newb">NEW</span>' + tagsHtml(p.tags, 'f-tag-new') + '<span class="f-cnt">' + p.n + ' 只涨停</span></div></div>';
            return '<div class="f-card f-pp">' + treeHtml(root, [
                {label: '<span class="f-bn">提案 X · 首板打头</span>', leaves: chip(p.lead)},
                {label: '<span class="f-bn">跟涨 Y · ' + p.follow.length + ' 只</span>', leaves: p.follow.length ? p.follow.map(chip).join('') : '<small class="f-dim">暂无</small>'}]) + '</div>';
        }).join('') + '</div>';
    }
    function zbHtml(d) { return noL2(function () { return zbHtml0(d); }); }
    function zbHtml0(d) {
        var out = '<h2 class="f-h">③ 炸板发酵 <small>炸板票的属性，以及同属性的跟风是否同样炸板</small></h2>';
        if (!d.zbtheme.length && !(d.zb_orphans || []).length) return out + '<div class="f-empty">暂无炸板</div>';
        return out + '<div class="f-grid">' + d.zbtheme.map(function (z) {
            var root = '<div class="f-root"><div class="f-lead">' + tagsHtml(z.tags, 'f-tag-zb') + '<span class="f-cnt f-cnt-zb">炸 ' + z.n_zb + ' 只</span><span class="f-cnt">封 ' + z.n_sealed + ' 只</span></div></div>';
            var br = [{label: '<span class="f-bn f-bn-zb">💥 炸板 ' + z.n_zb + ' 只</span>', leaves: z.zb.map(chip).join('')}];
            if (z.recap.length) br.push({label: '<span class="f-bn">炸后回封 ' + z.recap.length + ' 只</span>', leaves: z.recap.map(chip).join('')});
            if (z.sealed.length) br.push({label: '<span class="f-bn">同属性封板 ' + z.n_sealed + ' 只</span>', leaves: z.sealed.map(chip).join('')});
            return '<div class="f-card f-zbc">' + treeHtml(root, br) + '</div>';
        }).join('') + '</div>' + ((d.zb_orphans || []).length ? '<div class="f-big f-solo"><span class="f-bigh">炸板·无属性/无同伴 <small>' + d.zb_orphans.length + ' 只</small></span><div class="f-chips">' + d.zb_orphans.map(chip).join('') + '</div></div>' : '');
    }
    function spark(series) {
        var mx = Math.max.apply(null, series.concat([1]));
        return '<span class="f-spark">' + series.map(function (n, i) {
            return '<i class="' + (i === series.length - 1 ? 'f-cur' : '') + '" style="height:' + (2 + Math.round(n / mx * 16)) + 'px" title="' + n + '"></i>';
        }).join('') + '</span>';
    }
    function structCol(title, cls, rows, hint) {
        var body = rows.length ? rows.map(function (r) {
            var tr = r.trend === 'up' ? '<b class="f-up">↑</b>' : r.trend === 'down' ? '<b class="f-dn">↓</b>' : '<b class="f-dim">→</b>';
            return '<div class="f-srow"><div class="f-s1"><b>' + esc(r.tag) + '</b>' + tr + '<span class="f-cnt">' + r.n + ' 只</span></div>' +
                '<div class="f-s2"><span class="f-st" data-code="' + r.lead_code + '" data-name="' + esc(r.lead) + '">' + esc(r.lead) + '</span>' + (r.maxlb > 1 ? '<b class="f-lb f-lb' + Math.min(r.maxlb, 5) + '">' + r.maxlb + '板</b>' : '') +
                (r.zb ? '<i class="f-bomb">炸' + r.zb + '</i>' : '') + spark(r.series) + '</div></div>';
        }).join('') : '<div class="f-empty f-empty-s">无</div>';
        return '<div class="f-scol ' + cls + '"><div class="f-sh"><b>' + title + '</b><small>' + hint + '</small></div>' + body + '</div>';
    }
    function structHtml(d) {
        var s = d.struct;
        return '<h2 class="f-h">④ 题材结构 <small>今日涨停 ≥2 只的属性，结合近 5 日活跃度分类</small></h2><div class="f-struct">' +
            structCol('🔥 主升', 'f-s-main', s.main, '近5日 ≥3 日活跃且今日 ≥3 只') +
            structCol('🔄 轮动', 'f-s-rot', s.rotate, '间歇活跃 / 今日只有零星') +
            structCol('💡 提案', 'f-s-pro', s.propose, '近5日首次出现') + '</div>';
    }
    function timelineHtml(d) {
        var days = d.days.slice().reverse(), m = {days: d.matrix.days.slice().reverse(), rows: d.matrix.rows.map(function (r) { return {tag: r.tag, v: r.v.slice().reverse()}; })};
        var cards = days.map(function (s) {
            var dz = '';
            ['yz_up', 'open_up', 'rebound', 'yz_first', 'fast'].forEach(function (k) { if (s.dz[k]) dz += '<i style="--k:' + KIND[k].c + '" title="' + KIND[k].n + '">' + KIND[k].n.slice(0, 2) + ' ' + s.dz[k] + '</i>'; });
            return '<div class="f-day' + (s.date === d.date ? ' f-day-on' : '') + '" data-day="' + s.date + '"><div class="f-dd">' + s.date.slice(5) + '</div><div class="f-dz-n"><b>' + s.zt + '</b>涨停' + (s.zb && s.date === d.date ? ' · 炸' + s.zb : '') + '</div>' +
                '<div class="f-dh">高度 <b>' + s.maxlb + '</b>板<small>' + esc(s.maxlb_name) + '</small></div><div class="f-dzs">' + dz + '</div>' + (s.ferment && s.ferment.a ? '<div class="f-dfer">发酵 ' + s.ferment.a + ' 属性 · 带头 ' + s.ferment.a_lead + '</div>' : '') +
                '<div class="f-dtags">' + s.tags.map(function (t) { return '<em>' + esc(t.tag) + ' ' + t.n + '</em>'; }).join('') + '</div></div>';
        }).join('');
        var mx = 1;
        m.rows.forEach(function (r) { r.v.forEach(function (n) { if (n > mx) mx = n; }); });
        var head = '<div class="f-mr f-mh"><span class="f-mt"></span>' + m.days.map(function (x) { return '<span class="f-mc">' + x.slice(8) + '</span>'; }).join('') + '</div>';
        var rows = m.rows.map(function (r) {
            return '<div class="f-mr"><span class="f-mt" title="' + esc(r.tag) + '">' + esc(r.tag) + '</span>' + r.v.map(function (n) {
                return '<span class="f-mc" style="' + (n ? 'background:rgba(255,112,67,' + (0.12 + 0.78 * n / mx).toFixed(2) + ')' : '') + '">' + (n || '') + '</span>';
            }).join('') + '</div>';
        }).join('');
        var fa = {a: 0, a_lead: 0, a_prev: 0, a_none: 0};
        days.forEach(function (x) { var f = x.ferment || {}; ['a', 'a_lead', 'a_prev', 'a_none'].forEach(function (k) { fa[k] += f[k] || 0; }); });
        var fsum = fa.a ? '<div class="f-fsum">盘中发酵属性 <b>' + fa.a + '</b> 个（9:40 后同属性晋级 ≥3 只连成一波）：<b class="f-up">开盘带头 ' + fa.a_lead + '（' + Math.round(fa.a_lead / fa.a * 100) + '%）</b> · 昨日涨停带头 ' + fa.a_prev + ' · 自发 ' + fa.a_none + '</div>' : '';
        return '<h2 class="f-h">⑤ 近 10 个交易日运行轨迹 <small>最新在最左；点日期卡片回看当日；下方为各属性每日涨停只数（热力）</small></h2>' + fsum + '<div class="f-days">' + cards + '</div><div class="f-matrix">' + head + rows + '</div>';
    }

    /* ⑥ 多属性交叉：竞价一字 + 开盘10分钟快封票的热属性 → 全市场具备 ≥2/≥3 个热属性的票 */
    function cxAttrName(a) { return a.names[0]; }
    function cxFiltered(c) {
        var list = c.stocks;
        if (fCx.mode === '3') return list.filter(function (r) { return r.hits.length >= 3; });
        if (fCx.mode === '2') return list.filter(function (r) { return r.hits.length === 2; });
        if (fCx.a >= 0 && fCx.b >= 0 && fCx.a !== fCx.b) return list.filter(function (r) { return r.hits.indexOf(fCx.a) >= 0 && r.hits.indexOf(fCx.b) >= 0; });
        return [];
    }
    function cxSort(arr) {
        return arr.slice().sort(function (x, y) { return (y.hits.length - x.hits.length) || ((y.pct == null ? -99 : y.pct) - (x.pct == null ? -99 : x.pct)); });
    }
    function cxPctHtml(p) { return p == null ? '<b class="f-dim">--</b>' : '<b class="' + (p >= 0 ? 'f-up' : 'f-dn') + '">' + (p >= 0 ? '+' : '') + p.toFixed(2) + '%</b>'; }
    function cxHits(r, c) {
        return r.hits.map(function (i) { return '<em class="f-tag f-tag-hot">' + esc(cxAttrName(c.attrs[i])) + '</em>'; }).join('');
    }
    function cxListHtml(list, c) {
        return '<div class="f-cxlist">' + list.map(function (r) {
            return '<div class="f-cxr"><span class="f-name2 f-st" data-code="' + r.code + '" data-name="' + esc(r.name) + '">' + esc(r.name) + '</span>' +
                (r.board !== '主' ? '<span class="f-bd">' + r.board + '</span>' : '') + '<span class="f-cxp" data-pct="' + r.code + '">' + cxPctHtml(r.pct) + '</span>' +
                (r.zt ? '<i class="f-yz">涨停</i>' : '') + (r.seed ? '<i class="f-seed">带头</i>' : '') + '<span class="f-cxh">' + cxHits(r, c) + '</span></div>';
        }).join('') + '</div>';
    }
    function cxChartsHtml(list, c) {
        var shown = list.slice(0, fCx.limit);
        return '<div class="f-cxlist f-cxg">' + shown.map(function (r) {
            return '<div class="f-cxt"><div class="f-cxth"><span class="f-name2 f-st" data-code="' + r.code + '" data-name="' + esc(r.name) + '">' + esc(r.name) + '</span><span class="f-cxp" data-pct="' + r.code + '">' + cxPctHtml(r.pct) + '</span>' +
                (r.zt ? '<i class="f-yz">涨停</i>' : '') + '</div><div class="f-cxh">' + cxHits(r, c) + '</div>' +
                '<img class="f-cxi" loading="lazy" src="' + (window.sinaKlineImg ? sinaKlineImg(r.code) : '') + '" onerror="if(window.retryImg)retryImg(this)" alt="">' +
                '<img class="f-cxi" loading="lazy" src="' + (window.sinaMinImg ? sinaMinImg(r.code) : '') + '" onerror="if(window.retryImg)retryImg(this)" alt=""></div>';
        }).join('') + '</div>' + (list.length > shown.length ? '<button type="button" class="f-cxmore" data-cx="more">再加载 24 只（共 ' + list.length + '）</button>' : '');
    }
    function crossHtml(d) {
        var c = d.cross;
        var out = '<h2 class="f-h">⑥ 多属性交叉 <small>竞价一字 + 开盘 10 分钟内快速涨停的票 → 它们的热属性 → 全市场同时具备 ≥2 / ≥3 个热属性的票</small></h2>';
        if (!c || !c.attrs || c.attrs.length < 2) return out + '<div class="f-empty">热属性不足 2 个（竞价/开盘快封的票太少），暂无交叉</div>';
        out += '<div class="f-cxattrs"><span class="f-cxl">热属性（' + c.seeds + ' 只开盘一致票）</span>' + c.attrs.map(function (a) {
            return '<span class="f-cxa" title="' + esc(a.seeds.join('、')) + '">' + esc(a.names.join(' / ')) + '<small>涨停' + a.n + (a.ns ? ' · 一致' + a.ns : '') + '</small></span>';
        }).join('') + '</div>';
        var opts = function (sel) { return '<option value="-1">选择属性</option>' + c.attrs.map(function (a, i) { return '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + esc(cxAttrName(a)) + '</option>'; }).join(''); };
        var n3 = c.stocks.filter(function (r) { return r.hits.length >= 3; }).length, n2all = c.n2 != null ? c.n2 : c.stocks.length - n3;
        out += '<div class="f-cxbar"><button type="button" class="f-seg' + (fCx.mode === '3' ? ' on' : '') + '" data-cx="m3">≥3 个属性 ' + (c.n3 != null ? c.n3 : n3) + '</button>' +
            '<button type="button" class="f-seg' + (fCx.mode === '2' ? ' on' : '') + '" data-cx="m2">2 个属性 ' + n2all + '</button>' +
            '<span class="f-cxpair' + (fCx.mode === 'p' ? ' on' : '') + '">交集：<select data-cx="sa">' + opts(fCx.a) + '</select> ∩ <select data-cx="sb">' + opts(fCx.b) + '</select></span>' +
            '<button type="button" class="f-seg f-seg-chart' + (fCx.view === 'chart' ? ' on' : '') + '" data-cx="chart">📈 一键看涨幅 + K线</button></div>';
        out += '<div class="f-cxpairs"><small>常见 2 属性交集：</small>' + c.pairs.slice(0, 8).map(function (p) {
            return '<button type="button" class="f-cxpc' + (fCx.mode === 'p' && fCx.a === p.a && fCx.b === p.b ? ' on' : '') + '" data-cx="pair" data-a="' + p.a + '" data-b="' + p.b + '">' + esc(cxAttrName(c.attrs[p.a])) + ' × ' + esc(cxAttrName(c.attrs[p.b])) + ' <b>' + p.n + '</b></button>';
        }).join('') + '</div>';
        var list = cxSort(cxFiltered(c));
        out += '<div class="f-cxsum">' + (fCx.mode === 'p' ? (fCx.a >= 0 && fCx.b >= 0 ? '交集 ' : '请选择两个属性 ') : '') + (!fCx.mode ? '点上方「≥3 个属性 / 2 个属性 / 常见交集」或选择两个属性后显示' : list.length ? '共 ' + list.length + ' 只，按属性个数、当日涨幅排序' + (fCx.mode === '2' ? '（最多显示涨幅居前 350 只）' : '') : '暂无') + '</div>';
        out += '<div id="fCxBody">' + (list.length ? (fCx.view === 'chart' ? cxChartsHtml(list, c) : cxListHtml(list, c)) : '') + '</div>';
        return out;
    }
    function updateCrossPct() {      // 图表视图下刷新只更新涨幅，不重载图片
        var c = fData && fData.cross, root = document.getElementById('watchFRoot');
        if (!c || !root) return;
        var m = {}; c.stocks.forEach(function (r) { m[r.code] = r.pct; });
        [].forEach.call(root.querySelectorAll('.f-cxp[data-pct]'), function (el) { el.innerHTML = cxPctHtml(m[el.getAttribute('data-pct')]); });
    }
    function render() {
        var root = document.getElementById('watchFRoot'), d = fData;
        if (!root || !d) return;
        var st = d.live ? '<span class="f-state f-on"><i class="f-dot"></i>' + (d.auction_phase ? '竞价 ' : '盘中 ') + d.updated + '</span>' : '<span class="f-state">' + (d.date === d.latest ? '收盘 ' : '回看 ') + d.date.slice(5) + '</span>';
        root.querySelector('.f-status').innerHTML = st;
        var s = d.stats;
        var stats = '<div class="f-stats"><div><b class="f-s1c">' + s.zt + '</b><small>涨停</small></div><div><b class="f-s2c">' + s.zb + '</b><small>炸板</small></div>' +
            '<div><b class="f-s3c">' + s.maxlb + '</b><small>最高板</small></div><div><b class="f-s4c">' + s.dz + '</b><small>亮瞎眼一致</small></div><div><b class="f-s5c">' + s.big + '</b><small>大市值大涨</small></div></div>';
        var bodyEl = root.querySelector('.f-body'), keep = fCx.view === 'chart' ? root.querySelector('#fCross') : null;
        bodyEl.innerHTML = stats + dazzleHtml(d) + proposeHtml(d) + zbHtml(d) + structHtml(d) + timelineHtml(d) + '<div id="fCrossSlot"></div>';
        var slot = bodyEl.querySelector('#fCrossSlot');
        if (keep && fCxSig === d.date) { slot.parentNode.replaceChild(keep, slot); updateCrossPct(); }
        else { slot.outerHTML = '<div id="fCross">' + crossHtml(d) + '</div>'; fCxSig = d.date; }
    }
    function load() {
        if (fBusy) return;
        fBusy = true;
        fetch('/api/fx_compass?date=' + encodeURIComponent(fDate) + '&_t=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
            fBusy = false;
            if (!d || d.error) { var b = document.querySelector('#watchFRoot .f-body'); if (b && !fData) b.innerHTML = '<div class="f-empty">加载失败：' + esc(d && d.error) + '</div>'; return; }
            fData = d; render();
        }).catch(function () { fBusy = false; });
    }
    function schedule() {
        clearTimeout(fTimer);
        var root = document.getElementById('watchFRoot');
        if (!root || root.style.display === 'none') return;
        if (fDate && fData && fDate !== fData.latest) return;                 // 回看历史日不轮询
        if (fData && fData.active === false) {
            fTimer = setTimeout(function () { load(); schedule(); }, Math.min(3600, Math.max(30, fData.resume_in || 3600)) * 1000 + 2000);
            return;
        }
        fTimer = setTimeout(function () { load(); schedule(); }, fData && fData.live ? 15000 : 60000);
    }
    function wake() {
        try { if (navigator.wakeLock && !fWake) navigator.wakeLock.request('screen').then(function (l) { fWake = l; l.addEventListener('release', function () { fWake = null; }); }).catch(function () {}); } catch (e) {}
    }
    document.addEventListener('visibilitychange', function () {
        var root = document.getElementById('watchFRoot');
        if (document.visibilityState === 'visible' && root && root.style.display !== 'none') { wake(); load(); schedule(); }
    });
    function cxRerender() {
        var box = document.getElementById('fCross');
        if (box && fData) { box.innerHTML = crossHtml(fData); fCx.limit = fCx.limit || 24; }
    }
    window.watchOpenF = function () {
        var main = document.getElementById('watchRoot'), back = document.getElementById('watchBackNav');
        var root = document.getElementById('watchFRoot');
        if (!root) {
            root = document.createElement('div');
            root.id = 'watchFRoot';
            root.innerHTML = '<div class="f-top"><button type="button" class="f-back" onclick="watchCloseF()">‹ 盯盘</button><b class="f-title">F 风向标</b><span class="f-status"></span>' +
                (window.watchGoBtns ? watchGoBtns('F') : '') + '</div><div class="f-body"><div class="f-empty">加载中…</div></div>';
            root.addEventListener('click', function (e) {
                var cx = e.target.closest && e.target.closest('[data-cx]');
                if (cx && cx.tagName !== 'SELECT') {
                    var act = cx.getAttribute('data-cx');
                    if (act === 'm3') fCx.mode = '3'; else if (act === 'm2') fCx.mode = '2';
                    else if (act === 'pair') { fCx.mode = 'p'; fCx.a = +cx.getAttribute('data-a'); fCx.b = +cx.getAttribute('data-b'); }
                    else if (act === 'chart') { fCx.view = fCx.view === 'chart' ? 'list' : 'chart'; fCx.limit = 24; }
                    else if (act === 'more') fCx.limit += 24;
                    cxRerender(); return;
                }
                var jt = e.target.closest && e.target.closest('.f-jt');
                if (jt) {
                    var nm = jt.getAttribute('data-jt');
                    if (window.__watchFOnly) { location.href = '/?jt=' + encodeURIComponent(nm); return; }
                    watchCloseF();
                    setTimeout(function () { if (window.watchJumpThemeByName && !watchJumpThemeByName(nm) && window.showToast) showToast('表格中暂无题材「' + nm + '」', 'info'); }, 120);
                    return;
                }
                var sg = e.target.closest && e.target.closest('.f-seg');
                if (sg) { fSort = sg.getAttribute('data-sort'); try { localStorage.setItem('watchFSort', fSort); } catch (x) {} render(); return; }
                var day = e.target.closest && e.target.closest('.f-day');
                if (day) { fDate = day.getAttribute('data-day'); if (fData && fDate === fData.latest) fDate = ''; load(); schedule(); window.scrollTo(0, 0); return; }
                var st = e.target.closest && e.target.closest('.f-st');
                if (st) {
                    e.stopPropagation();
                    var blk = st.closest('.f-cxlist') || st.closest('.f-card') || st.closest('.f-big') || st.closest('.f-rkc') || st.closest('.f-srow') || st.parentNode, nav = [], idx = -1;
                    [].forEach.call(blk.querySelectorAll('.f-st'), function (el) {
                        if (el === st) idx = nav.length;
                        nav.push({code: el.getAttribute('data-code'), name: el.getAttribute('data-name')});
                    });
                    if (window.openDsStockFromRhythm) openDsStockFromRhythm(st.getAttribute('data-name'), st.getAttribute('data-code'), '', nav, idx);
                }
            });
            root.addEventListener('change', function (e) {
                var el = e.target;
                if (!el.getAttribute || el.tagName !== 'SELECT') return;
                var act = el.getAttribute('data-cx');
                if (act === 'sa') fCx.a = +el.value; else if (act === 'sb') fCx.b = +el.value; else return;
                fCx.mode = 'p'; cxRerender();
            });
            document.querySelector('.container').appendChild(root);
        }
        if (main && main.style.display !== 'none') fY = window.scrollY;
        if (main) main.style.display = 'none';
        if (back) back.style.display = 'none';
        if (window.watchFloatNavShow) watchFloatNavShow(false);
        root.style.display = '';
        window.scrollTo(0, 0);
        wake(); load(); schedule();
    };
    window.watchCloseF = function () {
        if (window.__watchFOnly) { location.href = '/'; return; }
        var root = document.getElementById('watchFRoot'), main = document.getElementById('watchRoot'), back = document.getElementById('watchBackNav');
        if (root) root.style.display = 'none';
        clearTimeout(fTimer);
        if (main) main.style.display = '';
        if (back) back.style.display = '';
        if (window.watchFloatNavShow) watchFloatNavShow(true);
        window.scrollTo(0, fY || 0);
    };
})();
