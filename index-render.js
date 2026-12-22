/* 首页渲染（中英共用）：中文页读内联 REPORT_DATA，英文页运行时读取 data/*.json 组装 */
(function () {
    var I18N = window.SITE_I18N || { lang: 'cn', T: function (c, e) { return c; }, match: function () { return true; } };
    var EN = I18N.lang === 'en';
    var T = function (cn, en) { return EN ? en : cn; };
    var root = document.body.getAttribute('data-root') || './';
    var app = document.getElementById('app');
    var D = null;
    var metaByIso = {};
    var isoByName = {};
    var regionSortState = {};
    var expandedRows = new Set();
    var currentSearchValue = '';

    function fmt(n) { return Number(n).toLocaleString('en-US'); }
    function barCls(pct) {
        if (pct >= 80) return 'high';
        if (pct >= 60) return 'mid';
        if (pct >= 40) return 'low';
        return 'very-low';
    }
    function pdc(cnName) {
        return (window.PUBLIC_DC && window.PUBLIC_DC.countries && window.PUBLIC_DC.countries[cnName]) || null;
    }
    function esc(s) {
        return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* ── 英文页：把 data/*.json 组装成与 REPORT_DATA 同形的结构 ── */
    function buildDataFromJson(j) {
        var t = j.report.totals;
        var regions = (j.markets || []).map(function (m) {
            return {
                name: EN ? (m.labelEn || m.label) : m.label,
                icon: m.icon,
                countries: (m.countries_regions || []).map(function (iso) {
                    var c = j.countries_regions[iso];
                    if (!c) return null;
                    var meta = metaByIso[iso] || {};
                    var tes = c.tesla || {};
                    var gens = tes.generations || {};
                    var A = {}, O = {};
                    Object.keys(gens.all || {}).forEach(function (k) { A[k] = [gens.all[k].sites || 0, gens.all[k].stalls || 0]; });
                    Object.keys(gens.open || {}).forEach(function (k) { O[k] = [gens.open[k].sites || 0, gens.open[k].stalls || 0]; });
                    var pt = {};
                    Object.keys(tes.plugTypes || {}).forEach(function (k) { pt[k] = [tes.plugTypes[k].total || 0, tes.plugTypes[k].open || 0]; });
                    return {
                        name: I18N.name ? I18N.name(meta) || iso : (meta.name || iso),
                        cnName: meta.name || iso,
                        iso2: iso,
                        isRegion: ['HK', 'TW', 'MO'].indexOf(iso) >= 0,
                        open: (tes.sites && tes.sites.open) || 0,
                        total: (tes.sites && tes.sites.total) || 0,
                        openStalls: (tes.stalls && tes.stalls.open) || 0,
                        totalStalls: (tes.stalls && tes.stalls.total) || 0,
                        plugTypes: pt,
                        gen: {
                            A: A, O: O,
                            nb: (gens.zeroStall && gens.zeroStall.sites) || 0,
                            onb: (gens.zeroStall && gens.zeroStall.openSites) || 0
                        }
                    };
                }).filter(Boolean)
            };
        });
        var latestYm = String(j.report.period || '').replace('-', '');
        return {
            reportDate: EN ? (j.report.labelEn || j.report.label) : j.report.label,
            reportType: EN ? (j.report.typeEn || j.report.type) : j.report.type,
            totalSites: t.sites, openSites: t.openSites,
            totalStalls: t.stalls, openStalls: t.openStalls,
            openRate: t.openSitePct, totalCountries: t.countries_regions,
            regions: regions,
            changes: (j.changes || []).map(function (c) {
                return {
                    type: EN ? (c.typeEn || c.type) : c.type,
                    flag: c.flag,
                    items: (EN ? (c.itemsEn || c.items) : c.items) || []
                };
            }),
            archive: (j.archive || []).map(function (a) {
                return {
                    label: EN ? (a.labelEn || a.label) : a.label,
                    stats: EN ? (a.statsEn || a.stats) : a.stats,
                    ym: a.ym,
                    url: a.ym === latestYm ? ('reports/' + a.ym + '.html') : ('reports/#month-' + a.ym)
                };
            })
        };
    }

    function renderMain() {
        var isLight = document.documentElement.getAttribute('data-theme') === 'light';
        var stallOpenRate = D.totalStalls > 0 ? (D.openStalls / D.totalStalls * 100) : 0;
        var headerHtml = (window.SITE_HEADER && window.SITE_HEADER.build)
            ? window.SITE_HEADER.build(D, { liveSearch: true })
            : '';
        var html = headerHtml;
        if (D.changes && D.changes.length > 0) {
            html += '<div class="changes-section"><details open><summary>' +
                '<span class="icon">📊</span><h2>' + T('本月变化', 'This month in numbers') + '</h2><span class="toggle-hint">▾</span>' +
                '</summary><div class="changes-body">';
            D.changes.filter(function (c) { return !(c.flag === '📋' || /方法论|Methodology/i.test(c.type || '')); }).forEach(function (c) {
                var title = String(c.type || '').replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').trim();
                var isNewTracking = c.flag === '🆕' || title.indexOf('新增追踪') >= 0 || /newly tracked/i.test(title);
                var items = c.items.map(function (item) {
                    var text = String(item).trim();
                    if (!isNewTracking) {
                        text = text.replace(/（[^）]*）/g, '').replace(/([+-]\d[\d,]*)站/g, '$1 站').trim();
                    }
                    return text;
                });
                html += '<div class="change-line"><span class="change-label">' + title + T('：', ': ') + '</span><span class="change-items">' + esc(items.join(T('，', ', '))) + '</span></div>';
            });
            html += '</div></details></div>';
        }
        html += '<div class="search-empty" id="searchEmpty">' + T('未找到匹配的国家/地区', 'No matching countries or regions') + '</div>';
        html += '<div class="anchor-nav">';
        D.regions.forEach(function (region, idx) {
            html += '<button class="anchor-btn" data-region="' + idx + '" onclick="scrollToRegion(' + idx + ')">' + region.icon + ' ' + esc(region.name) + '</button>';
        });
        html += '</div>';
        D.regions.forEach(function (region, ridx) {
            var countryList = region.countries.map(function (c) { return esc(c.name); }).join(T('、', ', '));
            var ss = regionSortState[ridx] || { col: null, asc: true };
            html += '<div class="region-section" id="region-' + ridx + '"><div class="region-header"><span class="icon">' + region.icon + '</span><h2>' + esc(region.name) + '</h2><span class="count">' + region.countries.length + ' ' + T('个国家/地区', 'countries and regions') + '</span></div>';
            html += '<div class="region-countries"><span>' + T('包含：', 'Includes: ') + '</span>' + countryList + '</div>';
            html += '<div class="scroll-hint">' + T('← 左右滑动查看完整数据 →', '← Scroll sideways for the full table →') + '</div><div class="table-scroll"><table class="data-table" data-region="' + ridx + '"><thead><tr>';
            html += '<th>' + T('国家/地区', 'Country/region') + '</th>';
            html += '<th class="sortable" style="text-align:right" onclick="handleSort(' + ridx + ',\'total\')' + (ss.col === 'total' ? ' sort-active' : '') + '">' + T('全部站点', 'All sites') + (ss.col === 'total' ? '<span class="sort-arrow">' + (ss.asc ? '↑' : '↓') + '</span>' : '') + '</th>';
            html += '<th class="sortable" style="text-align:right" onclick="handleSort(' + ridx + ',\'totalStalls\')' + (ss.col === 'totalStalls' ? ' sort-active' : '') + '">' + T('全部充电桩', 'Total stalls') + (ss.col === 'totalStalls' ? '<span class="sort-arrow">' + (ss.asc ? '↑' : '↓') + '</span>' : '') + '</th>';
            html += '<th class="sortable" style="text-align:right" onclick="handleSort(' + ridx + ',\'open\')' + (ss.col === 'open' ? ' sort-active' : '') + '">' + T('开放站点', 'Open sites') + (ss.col === 'open' ? '<span class="sort-arrow">' + (ss.asc ? '↑' : '↓') + '</span>' : '') + '</th>';
            html += '<th class="sortable" style="text-align:right" onclick="handleSort(' + ridx + ',\'openStalls\')' + (ss.col === 'openStalls' ? ' sort-active' : '') + '">' + T('开放充电桩', 'Open stalls') + (ss.col === 'openStalls' ? '<span class="sort-arrow">' + (ss.asc ? '↑' : '↓') + '</span>' : '') + '</th>';
            html += '<th class="sortable pct-cell" title="' + T('开放充电桩 ÷ 全部超充桩', 'Open stalls ÷ all Supercharger stalls') + '" onclick="handleSort(' + ridx + ',\'stallRate\')' + (ss.col === 'stallRate' ? ' sort-active' : '') + '">' + T('开放桩占超充桩比例', 'Stall open rate') + (ss.col === 'stallRate' ? '<span class="sort-arrow">' + (ss.asc ? '↑' : '↓') + '</span>' : '') + '</th>';
            html += '<th class="sortable pct-cell dc-share" title="' + T('开放充电桩 ÷ 当地公共直流充电桩数量', 'Open stalls ÷ public DC chargers in this market') + '" onclick="handleSort(' + ridx + ',\'dcRate\')' + (ss.col === 'dcRate' ? ' sort-active' : '') + '">' + T('开放桩占公共直流桩比例', 'Share of public DC') + (ss.col === 'dcRate' ? '<span class="sort-arrow">' + (ss.asc ? '↑' : '↓') + '</span>' : '') + '</th>';
            html += '</tr></thead><tbody>';
            var countries = region.countries.slice();
            if (ss.col) {
                countries.sort(function (a, b) {
                    var va, vb;
                    if (ss.col === 'stallRate') { va = a.totalStalls > 0 ? a.openStalls / a.totalStalls : 0; vb = b.totalStalls > 0 ? b.openStalls / b.totalStalls : 0; }
                    else if (ss.col === 'dcRate') { var da = pdc(a.cnName), db = pdc(b.cnName); va = (da && da.dc > 0) ? a.openStalls / da.dc : 0; vb = (db && db.dc > 0) ? b.openStalls / db.dc : 0; }
                    else { va = a[ss.col]; vb = b[ss.col]; }
                    return ss.asc ? va - vb : vb - va;
                });
            }
            countries.forEach(function (c) {
                var pct = c.total > 0 ? (c.open / c.total * 100) : 0;
                var stallRate = c.totalStalls > 0 ? (c.openStalls / c.totalStalls * 100) : 0;
                var dcInfo = pdc(c.cnName || c.name);
                var dcRate = (dcInfo && dcInfo.dc > 0) ? (c.openStalls / dcInfo.dc * 100) : null;
                var cls = barCls(pct);
                var isFull = pct === 100;
                var stallCls = barCls(stallRate);
                var isExpanded = expandedRows.has(c.name);
                var rowClass = isFull ? 'full-row country-row' : 'country-row';
                var expandCls = isExpanded ? ' expanded' : '';
                html += '<tr class="' + rowClass + expandCls + '" data-country="' + esc(c.name) + '"' + (c.iso2 ? ' data-iso="' + esc(c.iso2) + '"' : '') + ' onclick="toggleRowExpand(this,\'' + esc(c.name) + '\')">';
                html += '<td class="country"><span class="expand-arrow">▶</span>' + esc(c.name) + '</td>';
                html += '<td class="num">' + fmt(c.total) + '</td><td class="num">' + fmt(c.totalStalls) + '</td>';
                html += '<td class="num">' + fmt(c.open) + '</td><td class="num">' + fmt(c.openStalls) + '</td>';
                html += '<td class="pct-cell"><div class="pct-bar-wrap"><div class="pct-bar-bg"><div class="pct-bar ' + stallCls + '" style="width:' + stallRate.toFixed(1) + '%"></div></div><span class="pct-val ' + stallCls + '">' + stallRate.toFixed(1) + '%</span></div></td>';
                if (dcRate === null) {
                    html += '<td class="pct-cell dc-share"><span class="pct-val">—</span></td></tr>';
                } else {
                    var dcCls = barCls(dcRate);
                    var dcTxt = dcRate === 0 ? '0.0%' : (dcRate < 0.1 ? dcRate.toFixed(2) + '%' : dcRate.toFixed(1) + '%');
                    html += '<td class="pct-cell dc-share"><div class="pct-bar-wrap"><div class="pct-bar-bg"><div class="pct-bar ' + dcCls + '" style="width:' + Math.min(dcRate, 100).toFixed(1) + '%"></div></div><span class="pct-val ' + dcCls + '">' + dcTxt + '</span></div></td></tr>';
                }
                html += '<tr class="detail-expand-row' + (isExpanded ? ' expanded' : '') + '" data-country-detail="' + esc(c.name) + '"><td colspan="7"><div class="detail-expand-content"><h4>' + esc(c.name) + (c.isRegion ? T('（地区）', ' (region)') : '') + '</h4>';
                if (c.gen) {
                    var A = c.gen.A || {}, O = c.gen.O || {};
                    var GK = [['v2', 'V2'], ['v3', 'V3'], ['v4', 'V4'], ['urban', 'URBAN'], ['other', 'OTHER']];
                    var sum = function (o, i) { return GK.reduce(function (s, kv) { return s + ((o[kv[0]] && o[kv[0]][i]) || 0); }, 0); };
                    var tA = sum(A, 1), tO = sum(O, 1);
                    var srrT = c.totalStalls > 0 ? c.openStalls / c.totalStalls * 100 : 0;
                    html += '<div class="dsec"><div class="dsec-hd">' + T('充电桩代际', 'Hardware generation') + '</div><table class="gen-table"><thead><tr><th>' + T('代际', 'Gen') + '</th><th>' + T('全部站点', 'All sites') + '</th><th>' + T('全部充电桩', 'Total stalls') + '</th><th>' + T('开放站点', 'Open sites') + '</th><th>' + T('开放充电桩', 'Open stalls') + '</th><th class="gsep">' + T('全部桩占比', 'Share of all stalls') + '</th><th>' + T('开放桩占比', 'Share of open stalls') + '</th><th>' + T('站点开放率', 'Site open rate') + '</th><th>' + T('桩开放率', 'Stall open rate') + '</th></tr></thead><tbody>';
                    GK.forEach(function (kv) {
                        var k = kv[0], label = kv[1];
                        var a = A[k] || [0, 0], o = O[k] || [0, 0];
                        if (!a[0] && !o[0]) return;
                        var ap = tA > 0 ? a[1] / tA * 100 : 0;
                        var op = tO > 0 ? o[1] / tO * 100 : 0;
                        var orr = a[0] > 0 ? o[0] / a[0] * 100 : 0;
                        var srr = a[1] > 0 ? o[1] / a[1] * 100 : 0;
                        html += '<tr><td class="gk">' + label + '</td><td>' + fmt(a[0]) + '</td><td>' + fmt(a[1]) + '</td><td>' + fmt(o[0]) + '</td><td>' + fmt(o[1]) + '</td><td class="gp gsep">' + (tA > 0 ? ap.toFixed(1) + '%' : '—') + '</td><td class="gp">' + (tO > 0 ? op.toFixed(1) + '%' : '—') + '</td><td class="gp">' + orr.toFixed(1) + '%</td><td class="gp">' + srr.toFixed(1) + '%</td></tr>';
                    });
                    html += '<tr class="gsum"><td class="gk">' + T('合计', 'Total') + '</td><td>' + fmt(c.total) + '</td><td>' + fmt(c.totalStalls) + '</td><td>' + fmt(c.open) + '</td><td>' + fmt(c.openStalls) + '</td><td class="gp gsep">100%</td><td class="gp">' + (tO > 0 ? '100%' : '—') + '</td><td class="gp">' + pct.toFixed(1) + '%</td><td class="gp">' + srrT.toFixed(1) + '%</td></tr>';
                    html += '</tbody></table>';
                    var nt = [];
                    if (c.gen.nb > 0) nt.push(T('未建成（0 桩）', 'Not built yet (0 stalls): ') + fmt(c.gen.nb) + T(' 站', ' sites') + (c.gen.onb > 0 ? T('，其中 ', ', of which ') + fmt(c.gen.onb) + T(' 站已计划开放', ' sites plan to open') : ''));
                    nt.push(T('0 桩站不计入任何代际，混合站（同站多代际）在多行重复计数，故各行站点数相加与合计不等；桩数为实际物理桩，无重复', 'Zero-stall sites are not counted in any generation. Mixed sites (several generations at one site) appear in more than one row, so the site rows do not add up to the total; stall counts are physical stalls with no double counting.'));
                    nt.push(T('桩占比按该国总量计，开放率按该代际自身计', 'Shares are calculated against the country total; open rates are calculated within each generation.'));
                    html += '<div class="gen-note">' + nt.join('<br>') + '</div></div>';
                }
                if (c.plugTypes && Object.keys(c.plugTypes).length) {
                    var PN = { gbt: 'GBT', ccs2: 'CCS2', ccs1: 'CCS1', nacs: 'NACS', type2: 'Type2', tpc: 'TPC', multi: T('多接口', 'Multi'), other: T('其他', 'Other') };
                    var entries = Object.keys(c.plugTypes).map(function (k) {
                        var v = c.plugTypes[k];
                        return [k, Array.isArray(v) ? (v[0] || 0) : (v || 0), Array.isArray(v) ? (v[1] || 0) : 0];
                    }).filter(function (e) { return e[1] > 0; })
                        .sort(function (a, b) { return b[1] - a[1]; });
                    var parts = entries.map(function (e) {
                        return '<span class="plug-chip"><span class="pc-name">' + (PN[e[0]] || e[0]) + '</span><b>' + fmt(e[1]) + '</b><span class="pc-open">' + T('开放 ', 'Open ') + fmt(e[2]) + '</span></span>';
                    });
                    if (parts.length) html += '<div class="dsec"><div class="dsec-hd">' + T('充电桩接口类型', 'Connector types') + '</div><div class="plug-chips">' + parts.join('') + '</div><div class="plug-note">' + T('桩数按接口拆分，一桩支持多标准时在多个类型下重复计入', 'Stalls are split by connector: one stall supporting several standards is counted under each of them.') + '</div></div>';
                }
                if (dcInfo) {
                    var qmap = { official: T('官方数据', 'Official statistics'), industry: T('行业/第三方', 'Industry / third-party statistics'), estimate: T('估算', 'Estimate') };
                    var qlabel = qmap[dcInfo.quality] || T('数据', 'Data');
                    html += '<div class="dsec dc-sec"><div class="dsec-hd">' + T('当地公共直流充电桩数量', 'Public DC chargers in this market') + '</div>';
                    html += '<div class="plug-chips"><span class="plug-chip"><span class="pc-name">' + T('公共直流桩', 'Public DC') + '</span><b>' + fmt(dcInfo.dc) + '</b><span class="pc-open">' + T('单位：', 'Unit: ') + (dcInfo.unit || '') + '</span></span></div>';
                    html += '<div class="dc-meta">' + T('数据来源：', 'Source: ') + '<a href="' + dcInfo.url + '" target="_blank" rel="noopener">' + dcInfo.source + '</a> <span class="dc-badge ' + (dcInfo.quality || '') + '">' + qlabel + '</span> ｜ ' + T('数据截至：', 'Data as of ') + dcInfo.asOf + '</div>';
                    html += '<div class="dc-note">“' + (dcInfo.note || '') + '”</div></div>';
                } else {
                    html += '<div class="dsec dc-sec"><div class="dsec-hd">' + T('当地公共直流充电桩数量', 'Public DC chargers in this market') + '</div><div class="dc-meta">' + T('暂无数据', 'No data') + '</div></div>';
                }
                html += '</div></td></tr>';
            });
            html += '</tbody></table></div></div>';
        });
        if (D.archive && D.archive.length > 0) {
            html += '<div class="archive-section"><h3>📅 ' + T('历史数据', 'Archive') + '</h3><ul class="archive-list">';
            D.archive.forEach(function (a) {
                html += '<li><a href="' + a.url + '">' + esc(a.label) + '</a><span class="arch-stats">' + esc(a.stats) + '</span></li>';
            });
            html += '</ul></div>';
        }
        app.innerHTML = html;
        if (window.SITE_HEADER && window.SITE_HEADER.wire) window.SITE_HEADER.wire();
        var sv = currentSearchValue;
        if (sv) {
            var si = document.getElementById('countrySearch');
            if (si) {
                si.value = sv;
                handleSearch(sv);
            }
        }
        setupScrollSpy();
    }

    function handleSort(ridx, col) {
        var s = regionSortState[ridx] || { col: null, asc: true };
        if (s.col === col) s.asc = !s.asc; else { s.col = col; s.asc = false; }
        regionSortState[ridx] = s;
        renderMain();
    }

    function handleSearch(value) {
        currentSearchValue = value;
        var kw = String(value || '').trim().toLowerCase();
        var sections = document.querySelectorAll('.region-section');
        var total = 0;
        sections.forEach(function (sec) {
            var rows = sec.querySelectorAll('tr.country-row');
            var vis = 0;
            rows.forEach(function (row) {
                var cn = row.getAttribute('data-country');
                var iso = row.getAttribute('data-iso');
                var det = sec.querySelector('tr[data-country-detail="' + cn + '"]');
                var meta = iso && metaByIso[iso] ? metaByIso[iso] : { iso2: iso || '', name: cn };
                var hit = !kw || cn.toLowerCase().indexOf(kw) >= 0 || (I18N.match ? I18N.match(meta, kw) : false);
                if (hit) {
                    row.style.display = '';
                    if (det) det.classList.toggle('expanded', row.classList.contains('expanded'));
                    vis++;
                } else {
                    row.style.display = 'none';
                    if (det) det.classList.remove('expanded');
                }
            });
            sec.style.display = (vis === 0 && kw) ? 'none' : '';
            total += vis;
        });
        var em = document.getElementById('searchEmpty');
        if (em) em.style.display = (kw && total === 0) ? 'block' : 'none';
    }

    function scrollToRegion(idx) { var el = document.getElementById('region-' + idx); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

    function setupScrollSpy() {
        var btns = document.querySelectorAll('.anchor-btn');
        var secs = document.querySelectorAll('.region-section');
        if (!('IntersectionObserver' in window)) return;
        var obs = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) {
                    var idx = e.target.id.replace('region-', '');
                    btns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-region') === idx); });
                }
            });
        }, { threshold: 0.3, rootMargin: '-20px 0px -60% 0px' });
        secs.forEach(function (s) { obs.observe(s); });
    }

    function toggleRowExpand(rowEl, cn) {
        var det = document.querySelector('tr[data-country-detail="' + cn + '"]');
        if (!det) return;
        var on = !expandedRows.has(cn);
        if (on) expandedRows.add(cn); else expandedRows.delete(cn);
        rowEl.classList.toggle('expanded', on);
        det.classList.toggle('expanded', on);
    }

    window.handleSort = handleSort;
    window.handleSearch = handleSearch;
    window.scrollToRegion = scrollToRegion;
    window.toggleRowExpand = toggleRowExpand;

    /* ── 主题 & 首屏 ── */
    (function () {
        var saved = localStorage.getItem('tesla-tracker-theme');
        if (saved) document.documentElement.setAttribute('data-theme', saved);
        else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) document.documentElement.setAttribute('data-theme', 'light');
        var tcMeta = document.getElementById('themeColorMeta');
        if (tcMeta) tcMeta.setAttribute('content', document.documentElement.getAttribute('data-theme') === 'light' ? '#f7f8fa' : '#0a0a0f');
    })();

    function syncHead() {
        if (!EN || !D) return;
        var m = D.reportDate || '';
        if (m) document.title = 'Supercharger Openness Tracker - ' + m;
        var desc = 'Supercharger Openness Tracker: as of ' + m + ', ' + D.totalCountries + ' countries/regions, ' +
            D.totalSites + ' sites, ' + D.openSites + ' open to other-brand EVs (stall open rate ' +
            D.openRate + '%).';
        var el = document.querySelector('meta[name="description"]');
        if (el) el.setAttribute('content', desc);
        var og = document.querySelector('meta[property="og:description"]');
        if (og) og.setAttribute('content', desc);
        var ogt = document.querySelector('meta[property="og:title"]');
        if (ogt) ogt.setAttribute('content', 'Supercharger Openness Tracker - ' + m);
    }

    function boot() {
        renderMain();
        syncHead();
        var q = new URLSearchParams(window.location.search).get('q');
        if (q) {
            var input = document.getElementById('countrySearch');
            if (input) {
                input.value = q;
                handleSearch(q);
            }
        }
        if (window.location.hash) {
            var hashTarget = document.getElementById(window.location.hash.slice(1));
            if (hashTarget) window.setTimeout(function () { hashTarget.scrollIntoView(); }, 0);
        }
    }

    /* ── 国名/ISO 索引：让搜索支持 US、UK 这类简写（中文页也生效） ── */
    function loadMeta() {
        return fetch(root + 'data/country-meta.json', { cache: 'no-cache' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (m) {
                var cs = (m && m.countries) || {};
                Object.keys(cs).forEach(function (k) {
                    var e = cs[k];
                    if (!e || !e.iso2) return;
                    metaByIso[e.iso2] = e;
                    if (e.name) isoByName[e.name] = e.iso2;
                });
                // 中文页的数据只有国名：补上 iso2，搜索才能按简写命中
                if (!EN && D && D.regions) {
                    D.regions.forEach(function (rg) {
                        rg.countries.forEach(function (c) {
                            if (!c.iso2 && isoByName[c.name]) c.iso2 = isoByName[c.name];
                        });
                    });
                }
            })
            .catch(function () {});
    }

    if (window.REPORT_DATA) {
        D = window.REPORT_DATA;
        boot();
        loadMeta().then(function () {
            if (currentSearchValue) handleSearch(currentSearchValue);
        });
    } else {
        Promise.all([
            fetch(root + 'data/country-meta.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }),
            fetch(root + 'data/countries_regions.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })
        ]).then(function (res) {
            var m = res[0], j = res[1];
            var cs = (m && m.countries) || {};
            Object.keys(cs).forEach(function (k) {
                var e = cs[k];
                if (e && e.iso2) metaByIso[e.iso2] = e;
            });
            D = buildDataFromJson(j);
            boot();
        }).catch(function () {
            if (app) app.innerHTML = '<div class="search-empty" style="display:block">' + T('数据加载失败，请刷新页面重试。', 'Failed to load data. Please refresh the page.') + '</div>';
        });
    }
})();
