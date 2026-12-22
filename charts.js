(function () {
    'use strict';

    var I18N = window.SITE_I18N || { lang: 'cn', T: function (c, e) { return c; }, name: function (m) { return (m && m.name) || ''; }, match: function () { return true; }, dataBase: 'data/' };
    var T = I18N.T;

    // 数据文件里的市场 / 单位 / 报告期标签是中文：英文站优先用数据自带的 *En 字段，缺省时用本地映射兜底
    var MARKET_EN = { americas: 'Americas', europe: 'Europe', asia_pacific: 'Asia-Pacific', middle_east_africa: 'Middle East & Africa' };
    var UNIT_EN = { port: 'ports', charging_point: 'charging points', connector: 'connectors', gun: 'guns', pile: 'piles', station: 'stations', outlet: 'outlets', device: 'units', unit: 'units' };
    var MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    // 「2026-11」→「Nov 2026」，给英文站用
    function enMonthLabel(period) {
        const matched = /^(\d{4})-(\d{1,2})/.exec(String(period || ''));
        if (!matched) return '';
        const month = MONTH_EN[Number(matched[2]) - 1];
        return month ? month + ' ' + matched[1] : '';
    }

    // 数据质量标签：中文页沿用数据里的 qualityLegend，英文页用本地标签
    var QUALITY_LABELS = {
        official: T('官方统计', 'Official statistics'),
        industry: T('行业/第三方统计', 'Industry / third-party statistics'),
        estimate: T('估算', 'Estimate')
    };

    const $ = (sel, root = document) => root.querySelector(sel);
    const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";
    const fmtInt = d3.format(',');
    const fmtPct = (v) => `${Number(v).toFixed(2)}%`;

    const toNum = (v) => {
        if (v === null || v === undefined || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    };

    const METRICS = {
        totalStalls: {
            label: T('超充桩总数', 'Supercharger stalls'),
            desc: T('超充桩总数量', 'Total number of supercharger stalls'),
            type: 'count',
            get: (r) => r.totalStalls
        },
        openStalls: {
            label: T('开放桩数量', 'Open stalls'),
            desc: T('向其他品牌车型开放的超充桩数量', 'Supercharger stalls open to other brands'),
            type: 'count',
            get: (r) => r.openStalls
        },
        stallOpenPct: {
            label: T('桩开放率', 'Stall open rate'),
            desc: T('开放桩 ÷ 超充桩总数', 'Open stalls ÷ total supercharger stalls'),
            type: 'pct',
            get: (r) => r.stallOpenPct
        },
        publicDcSharePct: {
            label: T('开放桩占公共直流桩比例', 'Open stalls / public DC chargers'),
            desc: T('开放桩 ÷ 当地公共直流桩数量（含全部品牌）', 'Open stalls ÷ local public DC chargers (all brands)'),
            type: 'pct',
            get: (r) => r.publicDcSharePct
        }
    };

    const MAX_COUNTRIES = 6;

    const COUNTRY_METRICS = {
        totalStalls: {
            label: T('超充桩总数', 'Supercharger stalls'),
            type: 'count',
            svg: '#countryTotalChart',
            stage: '#countryTotalStage',
            tip: '#countryTotalTooltip'
        },
        openStalls: {
            label: T('开放桩数量', 'Open stalls'),
            type: 'count',
            svg: '#countryOpenChart',
            stage: '#countryOpenStage',
            tip: '#countryOpenTooltip'
        },
        stallOpenPct: {
            label: T('桩开放率', 'Stall open rate'),
            type: 'pct',
            svg: '#countryRateChart',
            stage: '#countryRateStage',
            tip: '#countryRateTooltip'
        },
        publicDcSharePct: {
            label: T('开放桩占公共直流桩比例', 'Open stalls / public DC chargers'),
            type: 'pct',
            svg: '#countryShareChart',
            stage: '#countryShareStage',
            tip: '#countryShareTooltip'
        }
    };

    const state = {
        history: null,
        report: null,
        meta: null,
        rows: [],
        months: [],
        marketLabels: {},
        marketLabelsEn: {},
        qualityLabels: {},
        metric: 'stallOpenPct',
        market: 'all',
        search: '',
        topN: '20',
        trendHidden: new Set(),
        colors: null,
        countryHistory: null,
        countryList: [],
        countryMonths: [],
        countrySelected: [],
        countrySlots: {},
        countryHidden: new Set(),
        countrySearch: '',
        countryNoticeTimer: null
    };

    function isLight() {
        return document.documentElement.getAttribute('data-theme') === 'light';
    }

    function cssVar(name, fallback) {
        const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return value || fallback;
    }

    function getColors() {
        return {
            total: cssVar('--chart-total', '#6aa9ff'),
            open: cssVar('--chart-open', '#22d3ee'),
            rate: cssVar('--chart-rate', '#ff7a59'),
            barLow: cssVar('--chart-bar-low', '#1f3d73'),
            barHigh: cssVar('--chart-bar-high', '#6aa9ff'),
            grid: cssVar('--chart-grid', 'rgba(255,255,255,.075)'),
            axis: cssVar('--chart-axis', '#8a8aa8'),
            text: cssVar('--chart-text', '#c8d4ea'),
            series: [1, 2, 3, 4, 5, 6].map((n) => cssVar(`--chart-series-${n}`, '#6aa9ff'))
        };
    }

    // 市场名：中文页用数据里的 label，英文页优先 labelEn，其次本地映射
    function marketText(id) {
        const cn = state.marketLabels[id] || id || '';
        if (I18N.lang !== 'en') return cn;
        return state.marketLabelsEn[id] || MARKET_EN[id] || cn;
    }

    function qualityLabel(quality) {
        if (!quality) return '—';
        if (I18N.lang === 'en') return QUALITY_LABELS[quality] || quality;
        return state.qualityLabels[quality] || QUALITY_LABELS[quality] || quality;
    }

    function buildRows(data, meta) {
        const metaByIso = new Map();
        Object.values((meta && meta.countries) || {}).forEach((c) => {
            if (c && c.iso2) metaByIso.set(c.iso2, c);
        });
        const marketLabels = {};
        const marketLabelsEn = {};
        (data.markets || []).forEach((m) => {
            marketLabels[m.id] = m.label;
            marketLabelsEn[m.id] = m.labelEn || MARKET_EN[m.id] || '';
        });
        state.marketLabels = marketLabels;
        state.marketLabelsEn = marketLabelsEn;
        state.qualityLabels = (data.publicDcMeta && data.publicDcMeta.qualityLegend) || {};

        const rows = [];
        Object.values(data.countries_regions || {}).forEach((c) => {
            const stalls = (c.tesla && c.tesla.stalls) || {};
            const ratios = c.ratios || {};
            const publicDc = c.publicDc || {};
            const totalStalls = toNum(stalls.total);
            const openStalls = toNum(stalls.open);
            let stallOpenPct = toNum(ratios.openStallPct);
            if (stallOpenPct === null && totalStalls && openStalls !== null) {
                stallOpenPct = openStalls / totalStalls * 100;
            }
            const metaEntry = metaByIso.get(c.iso2) || { iso2: c.iso2, name: c.iso2 };
            rows.push({
                iso2: c.iso2,
                name: I18N.name(metaEntry) || c.iso2,
                cnName: metaEntry.name || c.iso2,
                meta: metaEntry,
                market: c.market,
                marketLabel: marketText(c.market),
                totalStalls,
                openStalls,
                stallOpenPct,
                publicDcSharePct: toNum(ratios.openStallToPublicDcPct),
                publicDcCount: toNum(publicDc.count),
                publicDcUnitLabel: publicDc.unitLabel || publicDc.unit || '',
                publicDcUnitLabelEn: publicDc.unitLabelEn || UNIT_EN[publicDc.unit] || '',
                publicDcAsOf: publicDc.asOf || '',
                publicDcQuality: publicDc.quality || ''
            });
        });
        return rows;
    }

    function formatMetric(key, value) {
        if (value === null || value === undefined || !Number.isFinite(value)) return '—';
        return METRICS[key].type === 'pct' ? fmtPct(value) : fmtInt(value);
    }

    function deltaText(cur, prev, type) {
        if (prev === null || prev === undefined || !Number.isFinite(prev)) return '';
        if (type === 'pct') {
            const diff = cur - prev;
            return T('环比 ', 'MoM ') + `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}pp`;
        }
        if (prev === 0) return '';
        const diff = (cur - prev) / prev * 100;
        return T('环比 ', 'MoM ') + `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`;
    }

    function initMeta(data) {
        $('#periodLabel').textContent = reportLabelText();
        $('#dcUpdated').textContent = (data.publicDcMeta && data.publicDcMeta.updated) || '—';
        const marketSelect = $('#rankMarket');
        marketSelect.innerHTML = '<option value="all">' + T('全部市场', 'All markets') + '</option>' + (data.markets || [])
            .map((m) => `<option value="${m.id}">${T(m.label, m.labelEn || MARKET_EN[m.id] || m.label)}</option>`)
            .join('');
    }

    // 报告期文案：「2026年11月」/「Nov 2026」
    function reportLabelText() {
        const report = state.report || {};
        const cn = report.label || report.period || '—';
        return T(cn, report.labelEn || enMonthLabel(report.period) || cn);
    }

    // 月度标签：数据里是「2026年11月」，英文站按 period 转
    function monthText(m) {
        if (!m) return '—';
        const cn = m.label || m.period || '';
        return T(cn, m.labelEn || enMonthLabel(m.period) || cn);
    }

    function initTrendLegend() {
        const items = [
            { key: 'totalStalls', label: T('超充桩总数', 'Supercharger stalls'), cls: 'total' },
            { key: 'openStalls', label: T('开放桩数量', 'Open stalls'), cls: 'open' },
            { key: 'stallOpenPct', label: T('开放率', 'Open rate'), cls: 'rate' }
        ];
        const legend = $('#trendLegend');
        legend.innerHTML = items.map((it) => (
            `<button type="button" class="legend-item" data-series="${it.key}" aria-pressed="${state.trendHidden.has(it.key) ? 'false' : 'true'}">` +
            `<span class="legend-swatch ${it.cls}"></span>${it.label}</button>`
        )).join('');
        legend.addEventListener('click', (event) => {
            const btn = event.target.closest('.legend-item');
            if (!btn) return;
            const key = btn.dataset.series;
            if (state.trendHidden.has(key)) state.trendHidden.delete(key);
            else state.trendHidden.add(key);
            btn.setAttribute('aria-pressed', state.trendHidden.has(key) ? 'false' : 'true');
            renderTrend();
        });
    }

    function bindEvents() {
        $('#rankMetrics').addEventListener('click', (event) => {
            const btn = event.target.closest('.metric-tab');
            if (!btn) return;
            state.metric = btn.dataset.metric;
            $('#rankMetrics').querySelectorAll('.metric-tab').forEach((b) => {
                b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
            });
            renderRank();
        });

        $('#rankMarket').addEventListener('change', (event) => {
            state.market = event.target.value;
            renderRank();
        });

        $('#rankSearch').addEventListener('input', (event) => {
            state.search = event.target.value.trim();
            renderRank();
        });

        $('#rankTopN').addEventListener('change', (event) => {
            state.topN = event.target.value;
            renderRank();
        });

        $('#trendPng').addEventListener('click', () => exportTrendPng());
        $('#trendCsv').addEventListener('click', () => exportTrendCsv());
        $('#rankPng').addEventListener('click', () => exportRankPng());
        $('#rankCsv').addEventListener('click', () => exportRankCsv());
        $('#countryPng').addEventListener('click', () => exportCountryPng());
        $('#countryCsv').addEventListener('click', () => exportCountryCsv());

        const countrySearch = $('#countryPickSearch');
        const countryDropdown = $('#countryDropdown');
        countrySearch.addEventListener('focus', () => {
            renderCountryDropdown();
            countryDropdown.hidden = false;
        });
        countrySearch.addEventListener('input', (event) => {
            state.countrySearch = event.target.value.trim();
            renderCountryDropdown();
            countryDropdown.hidden = false;
        });
        countrySearch.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                countryDropdown.hidden = true;
                countrySearch.blur();
            }
        });
        countryDropdown.addEventListener('click', (event) => {
            const opt = event.target.closest('.country-option');
            if (!opt) return;
            toggleCountry(opt.dataset.iso);
        });
        document.addEventListener('mousedown', (event) => {
            if (!event.target.closest('#countryPicker')) countryDropdown.hidden = true;
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !countryDropdown.hidden) countryDropdown.hidden = true;
        });
        $('#countrySelected').addEventListener('click', (event) => {
            const btn = event.target.closest('.chip-remove');
            if (!btn) return;
            toggleCountry(btn.dataset.iso, true);
        });
        $('#countryLegend').addEventListener('click', (event) => {
            const btn = event.target.closest('.legend-item');
            if (!btn) return;
            const iso = btn.dataset.iso;
            if (state.countryHidden.has(iso)) state.countryHidden.delete(iso);
            else state.countryHidden.add(iso);
            renderCountry();
        });
        $('#countryClear').addEventListener('click', () => {
            state.countrySelected = [];
            state.countryHidden.clear();
            assignCountrySlots();
            renderCountry();
            renderCountryDropdown();
        });

        const themeObserver = new MutationObserver(() => {
            state.colors = getColors();
            renderAll();
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(renderAll, 140);
        });
    }

    function renderAll() {
        state.colors = getColors();
        renderTrend();
        renderRank();
        renderCountry();
    }

    function renderTrend() {
        const svg = d3.select('#trendChart');
        const stage = $('#trendStage');
        const colors = state.colors;
        const months = state.months;
        const width = Math.max(320, stage.clientWidth || 760);
        const compact = width < 620;
        const height = compact ? 320 : 380;
        const margin = {
            top: 20,
            right: compact ? 44 : 58,
            bottom: 36,
            left: compact ? 50 : 62
        };
        const innerW = Math.max(100, width - margin.left - margin.right);
        const innerH = height - margin.top - margin.bottom;

        svg.attr('viewBox', `0 0 ${width} ${height}`)
            .attr('width', width)
            .attr('height', height)
            .attr('font-family', FONT);
        svg.selectAll('*').remove();

        if (!months.length) {
            svg.append('text')
                .attr('x', width / 2).attr('y', height / 2)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .attr('font-size', 13)
                .text(T('暂无月度历史数据', 'No monthly history yet'));
            $('#trendFoot').textContent = '';
            return;
        }

        const x = d3.scalePoint()
            .domain(months.map((d) => d.period))
            .range([margin.left, width - margin.right])
            .padding(0.35);

        const countValues = months.flatMap((d) => [d.totalStalls, d.openStalls]).filter((v) => Number.isFinite(v));
        const rateValues = months.map((d) => d.openRatePct).filter((v) => Number.isFinite(v));
        const cMin = d3.min(countValues) || 0;
        const cMax = d3.max(countValues) || 1;
        const cPad = (cMax - cMin) * 0.18 || cMax * 0.02 || 1;
        const yLeft = d3.scaleLinear()
            .domain([Math.max(0, cMin - cPad), cMax + cPad])
            .range([height - margin.bottom, margin.top])
            .nice(4);

        const rMin = d3.min(rateValues) || 0;
        const rMax = d3.max(rateValues) || 1;
        const rPad = Math.max((rMax - rMin) * 1.2, 0.8);
        const yRight = d3.scaleLinear()
            .domain([Math.max(0, rMin - rPad), Math.min(100, rMax + rPad)])
            .range([height - margin.bottom, margin.top]);

        yLeft.ticks(5).forEach((tick) => {
            svg.append('line')
                .attr('x1', margin.left).attr('x2', width - margin.right)
                .attr('y1', yLeft(tick)).attr('y2', yLeft(tick))
                .attr('stroke', colors.grid)
                .attr('stroke-width', 1);
        });

        const xAxis = d3.axisBottom(x).tickSizeOuter(0).tickFormat((p) => T(`${Number(p.slice(5))}月`, MONTH_EN[Number(p.slice(5)) - 1] || p));
        const yAxisLeft = d3.axisLeft(yLeft).ticks(5).tickFormat((d) => fmtInt(Math.round(d)));
        const yAxisRight = d3.axisRight(yRight).ticks(5).tickFormat((d) => `${d.toFixed(1)}%`);

        const gx = svg.append('g').attr('transform', `translate(0,${height - margin.bottom})`).call(xAxis);
        const gl = svg.append('g').attr('transform', `translate(${margin.left},0)`).call(yAxisLeft);
        const gr = svg.append('g').attr('transform', `translate(${width - margin.right},0)`).call(yAxisRight);

        [gx, gl, gr].forEach((g) => {
            g.selectAll('path,line').attr('stroke', colors.axis).attr('stroke-width', 1);
            g.selectAll('text')
                .attr('fill', colors.axis)
                .attr('font-size', compact ? 10 : 11.5)
                .attr('font-family', FONT);
        });

        svg.append('text')
            .attr('x', margin.left).attr('y', margin.top - 5)
            .attr('fill', colors.axis).attr('font-size', 10.5)
            .text(T('桩数', 'Stalls'));
        svg.append('text')
            .attr('x', width - margin.right).attr('y', margin.top - 5)
            .attr('fill', colors.axis).attr('font-size', 10.5)
            .attr('text-anchor', 'end')
            .text(T('开放率', 'Open rate'));

        const series = [
            { key: 'totalStalls', label: T('超充桩总数', 'Supercharger stalls'), color: colors.total, axis: 'left', dashed: false, get: (d) => d.totalStalls },
            { key: 'openStalls', label: T('开放桩数量', 'Open stalls'), color: colors.open, axis: 'left', dashed: false, get: (d) => d.openStalls },
            { key: 'stallOpenPct', label: T('开放率', 'Open rate'), color: colors.rate, axis: 'right', dashed: true, get: (d) => d.openRatePct }
        ];

        series.forEach((s) => {
            const yScale = s.axis === 'right' ? yRight : yLeft;
            const visible = !state.trendHidden.has(s.key);
            const g = svg.append('g')
                .attr('class', `trend-series trend-${s.key}`)
                .style('display', visible ? null : 'none');
            const line = d3.line()
                .x((d) => x(d.period))
                .y((d) => yScale(s.get(d)))
                .curve(d3.curveMonotoneX);
            g.append('path')
                .datum(months)
                .attr('fill', 'none')
                .attr('stroke', s.color)
                .attr('stroke-width', 2.4)
                .attr('stroke-linecap', 'round')
                .attr('stroke-linejoin', 'round')
                .attr('stroke-dasharray', s.dashed ? '5 4' : null)
                .attr('d', line);
            g.selectAll('circle')
                .data(months)
                .join('circle')
                .attr('cx', (d) => x(d.period))
                .attr('cy', (d) => yScale(s.get(d)))
                .attr('r', 4)
                .attr('fill', isLight() ? '#ffffff' : '#141420')
                .attr('stroke', s.color)
                .attr('stroke-width', 2.2);
        });

        const hoverG = svg.append('g').attr('class', 'trend-hover-layer').style('display', 'none');
        const vline = hoverG.append('line')
            .attr('y1', margin.top).attr('y2', height - margin.bottom)
            .attr('stroke', colors.axis).attr('stroke-width', 1)
            .attr('stroke-dasharray', '3 3').attr('opacity', 0.65);
        const focus = hoverG.append('g');

        const overlay = svg.append('rect')
            .attr('x', margin.left).attr('y', margin.top)
            .attr('width', innerW).attr('height', innerH)
            .attr('fill', 'transparent')
            .style('cursor', 'crosshair');

        overlay.on('mousemove', function (event) {
            const [mx] = d3.pointer(event, svg.node());
            const nearest = d3.least(months, (d) => Math.abs(x(d.period) - mx));
            if (!nearest) return;
            hoverG.style('display', null);
            vline.attr('x1', x(nearest.period)).attr('x2', x(nearest.period));
            focus.selectAll('circle')
                .data(series.filter((s) => !state.trendHidden.has(s.key)))
                .join('circle')
                .attr('cx', x(nearest.period))
                .attr('cy', (s) => (s.axis === 'right' ? yRight : yLeft)(s.get(nearest)))
                .attr('r', 5.5)
                .attr('fill', (s) => s.color)
                .attr('stroke', isLight() ? '#ffffff' : '#141420')
                .attr('stroke-width', 2);
            showTrendTooltip(event, nearest);
        }).on('mouseleave', () => {
            hoverG.style('display', 'none');
            $('#trendTooltip').hidden = true;
        });

        const first = months[0];
        const last = months[months.length - 1];
        const firstText = monthText(first);
        const lastText = monthText(last);
        $('#trendFoot').textContent = T(
            `数据范围：${firstText} — ${lastText} · 共 ${months.length} 个月 · 纵轴为截断刻度，便于观察变化趋势`,
            `Range: ${firstText} — ${lastText} · ${months.length} months · y axes are truncated to make the trend easier to read`
        );
    }

    function showTrendTooltip(event, d) {
        const stage = $('#trendStage');
        const tip = $('#trendTooltip');
        const colors = state.colors;
        const idx = state.months.findIndex((m) => m.period === d.period);
        const prev = idx > 0 ? state.months[idx - 1] : null;
        const rows = [
            { label: T('超充桩总数', 'Supercharger stalls'), color: colors.total, value: fmtInt(d.totalStalls), delta: deltaText(d.totalStalls, prev && prev.totalStalls, 'count') },
            { label: T('开放桩数量', 'Open stalls'), color: colors.open, value: fmtInt(d.openStalls), delta: deltaText(d.openStalls, prev && prev.openStalls, 'count') },
            { label: T('开放率', 'Open rate'), color: colors.rate, value: fmtPct(d.openRatePct), delta: deltaText(d.openRatePct, prev && prev.openRatePct, 'pct') }
        ];
        tip.innerHTML =
            `<div class="tt-title"><span>${monthText(d)}</span></div>` +
            rows.map((r) => (
                `<div class="tt-row"><span class="tt-label"><span class="tt-dot" style="background:${r.color}"></span>${r.label}</span>` +
                `<span class="tt-val">${r.value}${r.delta ? `<span class="tt-delta">${r.delta}</span>` : ''}</span></div>`
            )).join('') +
            `<div class="tt-sub">${T('超充桩月度快照', 'Monthly supercharger snapshot')}</div>`;
        tip.hidden = false;

        const [px, py] = d3.pointer(event, stage);
        const tw = tip.offsetWidth;
        const th = tip.offsetHeight;
        let left = px + 14;
        let top = py - th / 2;
        if (left + tw > stage.clientWidth - 8) left = px - tw - 14;
        left = Math.max(8, Math.min(left, stage.clientWidth - tw - 8));
        top = Math.max(8, Math.min(top, stage.clientHeight - th - 8));
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
    }

    // 搜索命中：先判精确 iso2 / 别名（US、UK、UAE…），两位字母代码不再参与名称子串匹配，
    // 否则英文名里带 "us" 的国家（Belarus、Cyprus…）会被 "US" 一起搜出来
    function searchHit(row, q) {
        if (!q) return true;
        if (I18N.match({ iso2: row.iso2, name: '', nameEn: '' }, q)) return true;
        if (/^[a-z]{2}$/.test(q)) return false;
        const hay = `${row.name} ${row.cnName || ''} ${row.iso2} ${row.marketLabel}`.toLowerCase();
        return hay.includes(q) || I18N.match(row.meta, q);
    }

    function getRankRows() {
        const metric = METRICS[state.metric];
        let rows = state.rows.filter((r) => {
            if (state.market !== 'all' && r.market !== state.market) return false;
            if (!searchHit(r, state.search.toLowerCase())) return false;
            const v = metric.get(r);
            return v !== null && v !== undefined && Number.isFinite(v);
        });
        rows.sort((a, b) => metric.get(b) - metric.get(a) || a.name.localeCompare(b.name, I18N.lang === 'en' ? 'en' : 'zh-CN'));
        const total = rows.length;
        if (state.topN !== 'all') rows = rows.slice(0, Number(state.topN));
        rows = rows.map((r, i) => ({ ...r, rank: i + 1, value: metric.get(r) }));
        return { rows, total, metric };
    }

    function renderRank() {
        const svg = d3.select('#rankChart');
        const stage = $('#rankStage');
        const colors = state.colors;
        const { rows, total, metric } = getRankRows();
        const marketLabel = state.market === 'all' ? T('全部市场', 'All markets') : marketText(state.market);

        $('#rankSub').textContent = `${metric.label} · ${marketLabel}` +
            `${state.search ? T(` · 搜索“${state.search}”`, ` · search "${state.search}"`) : ''}` +
            T(` · 共 ${total} 个${rows.length < total ? `，显示前 ${rows.length} 个` : ''}`,
                ` · ${total} in total${rows.length < total ? `, showing top ${rows.length}` : ''}`);
        $('#rankLegend').innerHTML = `<span class="legend-note">${metric.desc}${metric.type === 'pct' ? T('（单位：%）', ' (unit: %)') : T('（单位：桩）', ' (unit: stalls)')}</span>`;
        $('#rankFoot').textContent = T(`数据截至 ${reportLabelText()} · 悬停条形查看四项指标与公共直流桩数量`,
            `Data as of ${reportLabelText()} · hover a bar to see all four metrics and the public DC charger count`);

        const width = Math.max(320, stage.clientWidth || 760);
        const compact = width < 620;
        const margin = {
            top: 6,
            right: compact ? 56 : 78,
            bottom: 30,
            left: compact ? 96 : 122
        };
        const height = Math.max(220, rows.length * 26 + margin.top + margin.bottom);

        svg.attr('viewBox', `0 0 ${width} ${height}`)
            .attr('width', width)
            .attr('height', height)
            .attr('font-family', FONT);
        svg.selectAll('*').remove();

        if (!rows.length) {
            svg.append('text')
                .attr('x', width / 2).attr('y', height / 2)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .attr('font-size', 13)
                .text(T('当前筛选条件下没有数据', 'No data for the current filters'));
            return;
        }

        const maxVal = d3.max(rows, (d) => d.value) || 1;
        const x = d3.scaleLinear()
            .domain([0, maxVal * 1.08])
            .range([margin.left, width - margin.right]);
        const y = d3.scaleBand()
            .domain(rows.map((d) => d.iso2))
            .range([margin.top, height - margin.bottom])
            .padding(0.28);

        x.ticks(compact ? 4 : 5).forEach((tick) => {
            svg.append('line')
                .attr('x1', x(tick)).attr('x2', x(tick))
                .attr('y1', margin.top).attr('y2', height - margin.bottom)
                .attr('stroke', colors.grid)
                .attr('stroke-width', 1);
        });

        const barColor = d3.scaleSqrt()
            .domain([0, maxVal || 1])
            .range([colors.barLow, colors.barHigh]);

        svg.append('g')
            .selectAll('rect')
            .data(rows)
            .join('rect')
            .attr('x', x(0))
            .attr('y', (d) => y(d.iso2))
            .attr('height', y.bandwidth())
            .attr('width', (d) => Math.max(0, x(d.value) - x(0)))
            .attr('rx', 3)
            .attr('fill', (d) => barColor(d.value))
            .attr('opacity', 0.9)
            .style('cursor', 'pointer')
            .on('mousemove', function (event, d) {
                d3.select(this).attr('opacity', 1);
                showRankTooltip(event, d);
            })
            .on('mouseleave', function () {
                d3.select(this).attr('opacity', 0.9);
                $('#rankTooltip').hidden = true;
            });

        svg.append('g')
            .selectAll('text')
            .data(rows)
            .join('text')
            .attr('x', (d) => x(d.value) + 6)
            .attr('y', (d) => y(d.iso2) + y.bandwidth() / 2 + 4)
            .attr('fill', colors.text)
            .attr('font-size', compact ? 10.5 : 11.5)
            .attr('font-weight', 600)
            .text((d) => metric.type === 'pct' ? fmtPct(d.value) : fmtInt(d.value));

        const yAxis = d3.axisLeft(y)
            .tickSize(0)
            .tickPadding(8)
            .tickFormat((iso) => {
                const r = rows.find((x) => x.iso2 === iso);
                const name = r ? r.name : iso;
                const limit = I18N.lang === 'en' ? 13 : 8;
                return name.length > limit ? `${name.slice(0, limit - 1)}…` : name;
            });
        const gy = svg.append('g').attr('transform', `translate(${margin.left},0)`).call(yAxis);
        gy.select('.domain').remove();
        gy.selectAll('text')
            .attr('fill', colors.text)
            .attr('font-size', compact ? 10.5 : 11.5)
            .attr('font-family', FONT);

        const xAxis = d3.axisBottom(x)
            .ticks(compact ? 4 : 5)
            .tickSizeOuter(0)
            .tickFormat((d) => {
                if (metric.type === 'pct') return `${Math.round(d)}%`;
                return d >= 10000
                    ? T(`${(d / 10000).toFixed(1).replace('.0', '')}万`, `${Math.round(d / 1000)}k`)
                    : fmtInt(d);
            });
        const gx = svg.append('g').attr('transform', `translate(0,${height - margin.bottom})`).call(xAxis);
        gx.selectAll('path,line').attr('stroke', colors.axis);
        gx.selectAll('text')
            .attr('fill', colors.axis)
            .attr('font-size', compact ? 10 : 11)
            .attr('font-family', FONT);
    }

    function showRankTooltip(event, r) {
        const stage = $('#rankStage');
        const tip = $('#rankTooltip');
        const quality = qualityLabel(r.publicDcQuality);
        const metricRows = Object.keys(METRICS).map((key) => (
            `<div class="tt-row"><span class="tt-label">${METRICS[key].label}</span>` +
            `<span class="tt-val">${formatMetric(key, METRICS[key].get(r))}</span></div>`
        )).join('');
        const denominator = r.publicDcCount === null || r.publicDcCount === undefined
            ? '—'
            : `${fmtInt(r.publicDcCount)}${r.publicDcUnitLabel ? ` ${T(r.publicDcUnitLabel, r.publicDcUnitLabelEn || r.publicDcUnitLabel)}` : ''}`;

        tip.innerHTML =
            `<div class="tt-title"><span>#${r.rank} ${r.name}</span><span class="tt-tag">${r.marketLabel}</span></div>` +
            metricRows +
            `<div class="tt-sep"></div>` +
            `<div class="tt-row"><span class="tt-label">${T('公共直流桩数量', 'Public DC chargers')}</span><span class="tt-val">${denominator}</span></div>` +
            `<div class="tt-row"><span class="tt-label">${T('数量更新', 'Count updated')}</span><span class="tt-val">${r.publicDcAsOf || '—'}</span></div>` +
            `<div class="tt-row"><span class="tt-label">${T('数据质量', 'Data quality')}</span><span class="tt-val">${quality}</span></div>`;
        tip.hidden = false;

        const [px, py] = d3.pointer(event, stage);
        const tw = tip.offsetWidth;
        const th = tip.offsetHeight;
        let left = px + 16;
        let top = py - th / 2;
        if (left + tw > stage.clientWidth - 8) left = px - tw - 16;
        left = Math.max(8, Math.min(left, stage.clientWidth - tw - 8));
        top = Math.max(8, Math.min(top, stage.clientHeight - th - 8));
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
    }

    /* ---------- 国家/地区历史 ---------- */

    function monthLabel(period) {
        if (!period) return '—';
        const parts = String(period).split('-');
        return T(`${parts[0]}年${Number(parts[1])}月`, `${MONTH_EN[Number(parts[1]) - 1] || ''} ${parts[0]}`.trim());
    }

    function initCountryHistory(data) {
        if (!data || !data.countries) {
            state.countryHistory = null;
            state.countryList = [];
            state.countryMonths = [];
            return;
        }
        const period = (state.report && state.report.period) || '';
        state.countryHistory = data;
        state.countryMonths = (data.months || [])
            .filter((m) => !period || m <= period)
            .sort((a, b) => a.localeCompare(b));

        const marketOrder = ((state.meta && state.meta.markets) || []).map((m) => m.id);
        const list = Object.values(data.countries).map((c) => ({
            iso2: c.iso2,
            name: I18N.name(c) || c.iso2,
            cnName: c.name || c.iso2,
            nameEn: c.nameEn || '',
            meta: c,
            market: c.market || '',
            marketLabel: marketText(c.market) || T('其他', 'Other')
        }));
        list.sort((a, b) => {
            const ia = marketOrder.indexOf(a.market);
            const ib = marketOrder.indexOf(b.market);
            const sa = ia < 0 ? 99 : ia;
            const sb = ib < 0 ? 99 : ib;
            if (sa !== sb) return sa - sb;
            return a.name.localeCompare(b.name, I18N.lang === 'en' ? 'en' : 'zh-CN');
        });
        state.countryList = list;
        if (!state.countrySelected.length && list.some((c) => c.iso2 === 'US')) {
            state.countrySelected = ['US'];
        }
        assignCountrySlots();
    }

    function assignCountrySlots() {
        const next = {};
        state.countrySelected.forEach((iso) => {
            next[iso] = state.countrySlots[iso] !== undefined ? state.countrySlots[iso] : -1;
        });
        const used = new Set(Object.values(next).filter((s) => s >= 0));
        Object.keys(next).forEach((iso) => {
            if (next[iso] >= 0) return;
            let slot = 0;
            for (let i = 0; i < 6; i++) {
                if (!used.has(i)) { slot = i; used.add(i); break; }
            }
            next[iso] = slot;
        });
        state.countrySlots = next;
    }

    function countryColor(iso) {
        const slot = state.countrySlots[iso] === undefined ? 0 : state.countrySlots[iso];
        return state.colors.series[slot % state.colors.series.length];
    }

    function showCountryNotice(msg) {
        const el = $('#countryNotice');
        el.textContent = msg;
        el.hidden = false;
        clearTimeout(state.countryNoticeTimer);
        state.countryNoticeTimer = setTimeout(() => { el.hidden = true; }, 2600);
    }

    function toggleCountry(iso, forceRemove) {
        const idx = state.countrySelected.indexOf(iso);
        if (idx >= 0) {
            state.countrySelected.splice(idx, 1);
            state.countryHidden.delete(iso);
        } else {
            if (forceRemove) return;
            if (state.countrySelected.length >= MAX_COUNTRIES) {
                showCountryNotice(T(`最多同时选择 ${MAX_COUNTRIES} 个国家/地区`, `You can compare up to ${MAX_COUNTRIES} countries/regions`));
                return;
            }
            state.countrySelected.push(iso);
            state.countryHidden.delete(iso);
        }
        assignCountrySlots();
        renderCountry();
        renderCountryDropdown();
    }

    function renderCountryChips() {
        const box = $('#countrySelected');
        const countries = state.countryHistory ? state.countryHistory.countries : {};
        if (!state.countrySelected.length) {
            box.innerHTML = '<span class="country-empty-option" style="padding:0;text-align:left">' + T('未选择国家/地区', 'No country/region selected') + '</span>';
            return;
        }
        box.innerHTML = state.countrySelected.map((iso) => {
            const c = countries[iso] || { name: iso };
            const name = I18N.name(c) || iso;
            return `<span class="country-chip"><span class="chip-dot" style="background:${countryColor(iso)}"></span>${name}` +
                `<button type="button" class="chip-remove" data-iso="${iso}" aria-label="${T('移除 ', 'Remove ') + name}">×</button></span>`;
        }).join('');
    }

    function renderCountryLegend() {
        const legend = $('#countryLegend');
        const countries = state.countryHistory ? state.countryHistory.countries : {};
        legend.innerHTML = state.countrySelected.filter((iso) => countries[iso]).map((iso) => {
            const c = countries[iso];
            const hidden = state.countryHidden.has(iso);
            return `<button type="button" class="legend-item" data-iso="${iso}" aria-pressed="${hidden ? 'false' : 'true'}"` +
                `${hidden ? ' style="opacity:.45"' : ''}>` +
                `<span class="chip-dot" style="background:${countryColor(iso)}"></span>${I18N.name(c) || iso}</button>`;
        }).join('');
    }

    function renderCountryDropdown() {
        const dropdown = $('#countryDropdown');
        if (!state.countryList.length) {
            dropdown.innerHTML = '<div class="country-empty-option">' + T('暂无国家/地区数据', 'No country/region data') + '</div>';
            return;
        }
        const q = state.countrySearch.trim().toLowerCase();
        const list = state.countryList.filter((c) => searchHit(c, q));
        if (!list.length) {
            dropdown.innerHTML = '<div class="country-empty-option">' + T('没有匹配的国家/地区', 'No matching country/region') + '</div>';
            return;
        }
        const groups = [];
        const map = new Map();
        list.forEach((c) => {
            const key = c.marketLabel || T('其他', 'Other');
            if (!map.has(key)) {
                const g = { label: key, items: [] };
                map.set(key, g);
                groups.push(g);
            }
            map.get(key).items.push(c);
        });
        dropdown.innerHTML = groups.map((g) => (
            `<div class="country-group-label">${g.label}</div>` +
            g.items.map((c) => {
                const on = state.countrySelected.includes(c.iso2);
                const sub = T(
                    c.nameEn ? `${c.iso2} · ${c.nameEn}` : c.iso2,
                    c.cnName ? `${c.iso2} · ${c.cnName}` : c.iso2
                );
                return `<button type="button" class="country-option" data-iso="${c.iso2}" role="option" aria-selected="${on}">` +
                    `<span class="country-check">${on ? '✓' : ''}</span>` +
                    `<span class="country-option-name">${c.name}</span>` +
                    `<span class="country-option-en">${sub}</span></button>`;
            }).join('')
        )).join('');
    }

    function renderCountryFoot() {
        const countries = state.countryHistory.countries;
        const missing = state.countrySelected.filter((iso) => {
            const h = (countries[iso] && countries[iso].history) || {};
            return !state.countryMonths.some((m) => toNum(h[m] && h[m].totalStalls) !== null);
        }).map((iso) => I18N.name(countries[iso]) || iso);
        let text = T(`数据截至 ${reportLabelText()} · 共 ${state.countryMonths.length} 个月 · 缺失月份断线不补值`,
            `Data as of ${reportLabelText()} · ${state.countryMonths.length} months · gaps are left unconnected, not filled`);
        if (missing.length) {
            text += T(` · ${missing.join('、')} 暂无历史数据`,
                ` · no history for ${missing.join(', ')}`);
        }
        $('#countryFoot').textContent = text;
    }

    function showCountryTooltip(event, stage, tip, idx, series, metricType) {
        const month = state.countryMonths[idx];
        const rows = series.map((s) => {
            const v = s.values[idx];
            const text = v === null || v === undefined ? '—' : (metricType === 'pct' ? fmtPct(v) : fmtInt(v));
            return `<div class="tt-row"><span class="tt-label"><span class="chip-dot" style="display:inline-block;vertical-align:middle;margin-right:6px;background:${s.color}"></span>${s.name}</span>` +
                `<span class="tt-val">${text}</span></div>`;
        }).join('');
        tip.innerHTML = `<div class="tt-title"><span>${monthLabel(month)}</span></div>` + rows;
        tip.hidden = false;

        const [px, py] = d3.pointer(event, stage);
        const tw = tip.offsetWidth;
        const th = tip.offsetHeight;
        let left = px + 16;
        let top = py - th / 2;
        if (left + tw > stage.clientWidth - 8) left = px - tw - 16;
        left = Math.max(8, Math.min(left, stage.clientWidth - tw - 8));
        top = Math.max(8, Math.min(top, stage.clientHeight - th - 8));
        tip.style.left = `${left}px`;
        tip.style.top = `${top}px`;
    }

    function renderCountryMetric(key) {
        const meta = COUNTRY_METRICS[key];
        const svg = d3.select(meta.svg);
        const stage = $(meta.stage);
        const tip = $(meta.tip);
        const colors = state.colors;
        const months = state.countryMonths;
        const width = Math.max(240, stage.clientWidth || 420);
        const compact = width < 420;
        const height = compact ? 190 : 230;
        const margin = {
            top: 12,
            right: 14,
            bottom: 28,
            left: meta.type === 'pct' ? (compact ? 38 : 44) : (compact ? 44 : 54)
        };
        const innerW = Math.max(60, width - margin.left - margin.right);
        const innerH = height - margin.top - margin.bottom;

        svg.attr('viewBox', `0 0 ${width} ${height}`)
            .attr('width', width)
            .attr('height', height)
            .attr('font-family', FONT);
        svg.selectAll('*').remove();
        tip.hidden = true;

        const x = d3.scalePoint()
            .domain(months)
            .range([margin.left, width - margin.right])
            .padding(0.35);

        const countries = state.countryHistory.countries;
        const selected = state.countrySelected.filter((iso) => countries[iso]);
        const visible = selected.filter((iso) => !state.countryHidden.has(iso));
        const series = visible.map((iso) => {
            const c = countries[iso];
            const hist = c.history || {};
            return {
                iso,
                name: I18N.name(c) || iso,
                color: countryColor(iso),
                values: months.map((m) => toNum(hist[m] && hist[m][key]))
            };
        });
        const allValues = series.flatMap((s) => s.values).filter((v) => v !== null);

        if (!series.length || !allValues.length) {
            svg.append('text')
                .attr('x', width / 2).attr('y', height / 2)
                .attr('text-anchor', 'middle')
                .attr('fill', colors.axis)
                .attr('font-size', 12)
                .text(selected.length
                    ? T('暂无该指标历史数据', 'No history for this metric yet')
                    : T('请选择国家/地区', 'Select a country/region'));
            return;
        }

        let y;
        if (meta.type === 'pct') {
            y = d3.scaleLinear().domain([0, 100]).range([height - margin.bottom, margin.top]);
        } else {
            const max = d3.max(allValues) || 1;
            y = d3.scaleLinear().domain([0, max * 1.08]).range([height - margin.bottom, margin.top]).nice(4);
        }

        y.ticks(4).forEach((tick) => {
            svg.append('line')
                .attr('x1', margin.left).attr('x2', width - margin.right)
                .attr('y1', y(tick)).attr('y2', y(tick))
                .attr('stroke', colors.grid)
                .attr('stroke-width', 1);
        });

        const step = Math.max(1, Math.ceil(months.length / (compact ? 4 : 6)));
        const tickSet = new Set();
        months.forEach((m, i) => {
            if (i % step === 0 || i === months.length - 1) tickSet.add(m);
        });
        const tickValues = months.filter((m) => tickSet.has(m));
        const xAxis = d3.axisBottom(x).tickValues(tickValues).tickSizeOuter(0).tickFormat((p) => T(`${Number(p.slice(5))}月`, MONTH_EN[Number(p.slice(5)) - 1] || p));
        const yAxis = d3.axisLeft(y).ticks(4).tickFormat((d) => {
            if (meta.type === 'pct') return `${Math.round(d)}%`;
            if (d >= 1000) return `${(d / 1000).toFixed(d >= 10000 ? 0 : 1)}k`;
            return fmtInt(Math.round(d));
        });

        const gx = svg.append('g').attr('transform', `translate(0,${height - margin.bottom})`).call(xAxis);
        const gy = svg.append('g').attr('transform', `translate(${margin.left},0)`).call(yAxis);
        [gx, gy].forEach((g) => {
            g.selectAll('path,line').attr('stroke', colors.axis).attr('stroke-width', 1);
            g.selectAll('text')
                .attr('fill', colors.axis)
                .attr('font-size', compact ? 10 : 10.5)
                .attr('font-family', FONT);
        });

        const line = d3.line()
            .defined((v) => v !== null)
            .x((v, i) => x(months[i]))
            .y((v) => y(v));

        series.forEach((s) => {
            const definedCount = s.values.filter((v) => v !== null).length;
            if (definedCount > 1) {
                svg.append('path')
                    .datum(s.values)
                    .attr('fill', 'none')
                    .attr('stroke', s.color)
                    .attr('stroke-width', 2)
                    .attr('stroke-linejoin', 'round')
                    .attr('stroke-linecap', 'round')
                    .attr('d', line);
            }
            s.values.forEach((v, i) => {
                if (v === null) return;
                svg.append('circle')
                    .attr('cx', x(months[i]))
                    .attr('cy', y(v))
                    .attr('r', definedCount === 1 ? 5 : 3.2)
                    .attr('fill', s.color)
                    .attr('stroke', isLight() ? '#ffffff' : '#12121e')
                    .attr('stroke-width', 1.2);
            });
        });

        const xs = months.map((m) => x(m));
        const hoverLine = svg.append('line')
            .attr('class', 'country-hover')
            .attr('y1', margin.top).attr('y2', height - margin.bottom)
            .attr('stroke', colors.axis)
            .attr('stroke-width', 1)
            .attr('stroke-dasharray', '3 3')
            .attr('opacity', 0);

        svg.append('rect')
            .attr('x', margin.left).attr('y', margin.top)
            .attr('width', innerW).attr('height', innerH)
            .attr('fill', 'transparent')
            .style('cursor', 'crosshair')
            .on('mousemove', (event) => {
                const [px] = d3.pointer(event, stage);
                let idx = 0;
                let best = Infinity;
                xs.forEach((v, i) => {
                    const d = Math.abs(v - px);
                    if (d < best) { best = d; idx = i; }
                });
                hoverLine.attr('x1', xs[idx]).attr('x2', xs[idx]).attr('opacity', 1);
                showCountryTooltip(event, stage, tip, idx, series, meta.type);
            })
            .on('mouseleave', () => {
                hoverLine.attr('opacity', 0);
                tip.hidden = true;
            });
    }

    function renderCountry() {
        const empty = $('#countryEmpty');
        const grid = $('#countryGrid');
        if (!state.countryHistory || !state.countryMonths.length) {
            grid.hidden = true;
            empty.hidden = false;
            empty.textContent = T('暂无国家/地区历史数据', 'No country/region history yet');
            $('#countryLegend').innerHTML = '';
            $('#countryFoot').textContent = '';
            renderCountryChips();
            return;
        }
        if (!state.countrySelected.length) {
            grid.hidden = true;
            empty.hidden = false;
            empty.textContent = T('请选择至少一个国家/地区', 'Select at least one country/region');
            $('#countryLegend').innerHTML = '';
            $('#countryFoot').textContent = '';
            renderCountryChips();
            return;
        }
        empty.hidden = true;
        grid.hidden = false;
        renderCountryChips();
        renderCountryLegend();
        Object.keys(COUNTRY_METRICS).forEach((key) => renderCountryMetric(key));
        renderCountryFoot();
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function downloadCsv(rows, filename) {
        const csv = '\ufeff' + rows.map((row) => row.map((v) => {
            const s = v === null || v === undefined ? '' : String(v);
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        }).join(',')).join('\r\n');
        downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
    }

    function svgToPng(svgEl, canvas, draw) {
        return new Promise((resolve, reject) => {
            const clone = svgEl.cloneNode(true);
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            clone.querySelectorAll('.trend-hover-layer').forEach((n) => n.remove());
            clone.querySelectorAll('rect[fill="transparent"]').forEach((n) => n.remove());
            const width = Number(clone.getAttribute('width'));
            const height = Number(clone.getAttribute('height'));
            clone.setAttribute('width', width);
            clone.setAttribute('height', height);
            const xml = new XMLSerializer().serializeToString(clone);
            const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            const img = new Image();
            img.onload = () => {
                try {
                    draw(img, width, height, canvas);
                    canvas.toBlob((blob) => {
                        URL.revokeObjectURL(url);
                        if (blob) resolve(blob);
                        else reject(new Error(T('PNG 生成失败', 'Failed to generate PNG')));
                    }, 'image/png');
                } catch (err) {
                    URL.revokeObjectURL(url);
                    reject(err);
                }
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error(T('SVG 转图片失败', 'Failed to convert SVG to an image')));
            };
            img.src = url;
        });
    }

    function exportTrendPng() {
        const svgEl = $('#trendChart');
        const width = Number(svgEl.getAttribute('width'));
        const height = Number(svgEl.getAttribute('height'));
        const scale = 2;
        const pad = 36;
        const headerH = 116;
        const canvas = document.createElement('canvas');
        canvas.width = width * scale + pad * 2;
        canvas.height = headerH + height * scale + pad;
        const ctx = canvas.getContext('2d');
        const bg = isLight() ? '#ffffff' : '#141420';
        const titleColor = isLight() ? '#141420' : '#ffffff';
        const colors = state.colors;

        svgToPng(svgEl, canvas, (img) => {
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = titleColor;
            ctx.font = `700 26px ${FONT}`;
            ctx.fillText(T('全球超充桩与开放趋势', 'Global supercharger stalls and open rate trend'), pad, 46);
            ctx.fillStyle = colors.axis;
            ctx.font = `13px ${FONT}`;
            ctx.fillText(T(`数据截至 ${reportLabelText()} · 超充桩总数 / 开放桩数量 / 开放率`,
                `Data as of ${reportLabelText()} · supercharger stalls / open stalls / open rate`), pad, 72);

            const legendItems = [
                { label: T('超充桩总数', 'Supercharger stalls'), color: colors.total, dashed: false, key: 'totalStalls' },
                { label: T('开放桩数量', 'Open stalls'), color: colors.open, dashed: false, key: 'openStalls' },
                { label: T('开放率', 'Open rate'), color: colors.rate, dashed: true, key: 'stallOpenPct' }
            ].filter((it) => !state.trendHidden.has(it.key));
            let lx = pad;
            const ly = 98;
            legendItems.forEach((it) => {
                ctx.strokeStyle = it.color;
                ctx.lineWidth = 2;
                ctx.setLineDash(it.dashed ? [5, 4] : []);
                ctx.beginPath();
                ctx.moveTo(lx, ly);
                ctx.lineTo(lx + 22, ly);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = it.color;
                ctx.beginPath();
                ctx.arc(lx + 22, ly, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = isLight() ? '#475467' : '#b8c4dc';
                ctx.font = `12px ${FONT}`;
                ctx.fillText(it.label, lx + 30, ly + 4);
                lx += 30 + ctx.measureText(it.label).width + 18;
            });

            ctx.drawImage(img, pad, headerH, width * scale, height * scale);
        }).then((blob) => {
            downloadBlob(blob, `supercharger-trend-${state.report.period}.png`);
        }).catch((err) => {
            console.error(err);
            alert(T('PNG 导出失败，请稍后重试', 'PNG export failed. Please try again later.'));
        });
    }

    function exportTrendCsv() {
        const rows = [[
            T('月份', 'Month'),
            T('超充桩总数', 'Supercharger stalls'),
            T('开放桩数量', 'Open stalls'),
            T('开放率(%)', 'Open rate (%)')
        ]];
        state.months.forEach((m) => {
            rows.push([monthText(m), m.totalStalls, m.openStalls, m.openRatePct]);
        });
        downloadCsv(rows, `supercharger-global-trend-${state.report.period}.csv`);
    }

    function exportRankPng() {
        const svgEl = $('#rankChart');
        const { rows, total, metric } = getRankRows();
        if (!rows.length) {
            alert(T('当前筛选条件下没有数据', 'No data for the current filters'));
            return;
        }
        const width = Number(svgEl.getAttribute('width'));
        const height = Number(svgEl.getAttribute('height'));
        const scale = 2;
        const pad = 36;
        const headerH = 104;
        const canvas = document.createElement('canvas');
        canvas.width = width * scale + pad * 2;
        canvas.height = headerH + height * scale + pad;
        const ctx = canvas.getContext('2d');
        const bg = isLight() ? '#ffffff' : '#141420';
        const titleColor = isLight() ? '#141420' : '#ffffff';
        const colors = state.colors;
        const marketLabel = state.market === 'all' ? T('全部市场', 'All markets') : marketText(state.market);
        const subtitle = T(
            `${metric.label} · 数据截至 ${reportLabelText()} · ${marketLabel}${state.search ? ` · 搜索“${state.search}”` : ''} · 共 ${total} 个${rows.length < total ? `，显示前 ${rows.length} 个` : ''}`,
            `${metric.label} · data as of ${reportLabelText()} · ${marketLabel}${state.search ? ` · search "${state.search}"` : ''} · ${total} in total${rows.length < total ? `, showing top ${rows.length}` : ''}`
        );

        svgToPng(svgEl, canvas, (img) => {
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = titleColor;
            ctx.font = `700 26px ${FONT}`;
            ctx.fillText(T('国家/地区指标排名', 'Country/region ranking'), pad, 44);
            ctx.fillStyle = colors.axis;
            ctx.font = `13px ${FONT}`;
            ctx.fillText(subtitle, pad, 70);
            ctx.drawImage(img, pad, headerH, width * scale, height * scale);
        }).then((blob) => {
            downloadBlob(blob, `supercharger-rank-${state.report.period}-${state.metric}.png`);
        }).catch((err) => {
            console.error(err);
            alert(T('PNG 导出失败，请稍后重试', 'PNG export failed. Please try again later.'));
        });
    }

    function exportRankCsv() {
        const { rows } = getRankRows();
        const header = [
            T('排名', 'Rank'),
            T('国家/地区', 'Country/Region'),
            T('市场', 'Market'),
            T('超充桩总数', 'Supercharger stalls'),
            T('开放桩数量', 'Open stalls'),
            T('桩开放率(%)', 'Stall open rate (%)'),
            T('开放桩占公共直流桩比例(%)', 'Open stalls / public DC chargers (%)'),
            T('公共直流桩数量', 'Public DC chargers'),
            T('公共直流桩单位', 'Public DC charger unit'),
            T('公共直流桩更新日期', 'Public DC data date'),
            T('数据质量', 'Data quality')
        ];
        const csvRows = [header];
        rows.forEach((r, i) => {
            const quality = qualityLabel(r.publicDcQuality);
            csvRows.push([
                i + 1,
                r.name,
                r.marketLabel,
                r.totalStalls,
                r.openStalls,
                r.stallOpenPct,
                r.publicDcSharePct,
                r.publicDcCount,
                T(r.publicDcUnitLabel, r.publicDcUnitLabelEn || r.publicDcUnitLabel),
                r.publicDcAsOf,
                quality === '—' ? '' : quality
            ]);
        });
        downloadCsv(csvRows, `supercharger-rank-${state.report.period}-${state.metric}.csv`);
    }

    function svgToImage(svgEl) {
        return new Promise((resolve, reject) => {
            const clone = svgEl.cloneNode(true);
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            clone.querySelectorAll('.country-hover, .trend-hover-layer').forEach((n) => n.remove());
            clone.querySelectorAll('rect[fill="transparent"]').forEach((n) => n.remove());
            const width = Number(clone.getAttribute('width'));
            const height = Number(clone.getAttribute('height'));
            clone.setAttribute('width', width);
            clone.setAttribute('height', height);
            const xml = new XMLSerializer().serializeToString(clone);
            const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
            const img = new Image();
            img.onload = () => resolve({ img, width, height, url });
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error(T('SVG 转图片失败', 'Failed to convert SVG to an image')));
            };
            img.src = url;
        });
    }

    function exportCountryPng() {
        if (!state.countrySelected.length) {
            alert(T('请先选择国家/地区', 'Please select a country/region first'));
            return;
        }
        const keys = Object.keys(COUNTRY_METRICS);
        const els = keys.map((k) => $(COUNTRY_METRICS[k].svg));
        const colors = state.colors;
        const bg = isLight() ? '#ffffff' : '#141420';
        const titleColor = isLight() ? '#141420' : '#ffffff';

        Promise.all(els.map(svgToImage)).then((imgs) => {
            const scale = 2;
            const pad = 36;
            const gap = 24;
            const cellTitleH = 26;
            const headerH = 124;
            const colW = Math.max.apply(null, imgs.map((it) => it.width));
            const rowH = Math.max.apply(null, imgs.map((it) => it.height));
            const cellW = colW * scale;
            const cellH = cellTitleH + rowH * scale;
            const canvas = document.createElement('canvas');
            canvas.width = pad * 2 + cellW * 2 + gap;
            canvas.height = headerH + cellH * 2 + gap + pad;
            const ctx = canvas.getContext('2d');

            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = titleColor;
            ctx.font = `700 26px ${FONT}`;
            ctx.fillText(T('国家/地区历史', 'Country/region history'), pad, 46);
            const names = state.countrySelected
                .map((iso) => I18N.name(state.countryHistory.countries[iso]) || iso)
                .join(T('、', ', '));
            ctx.fillStyle = colors.axis;
            ctx.font = `13px ${FONT}`;
            ctx.fillText(T(`数据截至 ${reportLabelText()} · ${names}`, `Data as of ${reportLabelText()} · ${names}`), pad, 72);

            let lx = pad;
            const ly = 100;
            state.countrySelected.forEach((iso) => {
                const c = state.countryHistory.countries[iso] || { name: iso };
                const label = I18N.name(c) || iso;
                const hidden = state.countryHidden.has(iso);
                ctx.globalAlpha = hidden ? 0.4 : 1;
                ctx.fillStyle = countryColor(iso);
                ctx.beginPath();
                ctx.arc(lx + 5, ly - 4, 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = isLight() ? '#475467' : '#b8c4dc';
                ctx.font = `12px ${FONT}`;
                ctx.fillText(label, lx + 16, ly);
                lx += 16 + ctx.measureText(label).width + 18;
                ctx.globalAlpha = 1;
            });

            keys.forEach((key, i) => {
                const col = i % 2;
                const row = Math.floor(i / 2);
                const x0 = pad + col * (cellW + gap);
                const y0 = headerH + row * (cellH + gap);
                ctx.fillStyle = titleColor;
                ctx.font = `600 15px ${FONT}`;
                ctx.fillText(COUNTRY_METRICS[key].label, x0 + 2, y0 + 16);
                const it = imgs[i];
                ctx.drawImage(it.img, x0, y0 + cellTitleH, it.width * scale, it.height * scale);
            });
            imgs.forEach((it) => URL.revokeObjectURL(it.url));
            canvas.toBlob((blob) => {
                if (blob) downloadBlob(blob, `supercharger-country-history-${state.report.period}.png`);
                else alert(T('PNG 导出失败，请稍后重试', 'PNG export failed. Please try again later.'));
            }, 'image/png');
        }).catch((err) => {
            console.error(err);
            alert(T('PNG 导出失败，请稍后重试', 'PNG export failed. Please try again later.'));
        });
    }

    function exportCountryCsv() {
        if (!state.countrySelected.length) {
            alert(T('请先选择国家/地区', 'Please select a country/region first'));
            return;
        }
        const countries = state.countryHistory.countries;
        const cell = (v) => (v === null || v === undefined ? '' : v);
        const rows = [[
            T('月份', 'Month'),
            T('国家/地区', 'Country/Region'),
            T('超充桩总数', 'Supercharger stalls'),
            T('开放桩数量', 'Open stalls'),
            T('桩开放率(%)', 'Stall open rate (%)'),
            T('开放桩占公共直流桩比例(%)', 'Open stalls / public DC chargers (%)')
        ]];
        state.countryMonths.forEach((m) => {
            state.countrySelected.forEach((iso) => {
                const c = countries[iso] || { name: iso };
                const h = (c.history && c.history[m]) || {};
                rows.push([
                    T(m, enMonthLabel(m) || m),
                    I18N.name(c) || iso,
                    cell(toNum(h.totalStalls)),
                    cell(toNum(h.openStalls)),
                    cell(toNum(h.stallOpenPct)),
                    cell(toNum(h.publicDcSharePct))
                ]);
            });
        });
        downloadCsv(rows, `supercharger-country-history-${state.report.period}.csv`);
    }

    async function init() {
        try {
            const [history, data, meta, countryHistory] = await Promise.all([
                fetch(I18N.dataBase + 'global-history.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) throw new Error(`global-history.json ${r.status}`);
                    return r.json();
                }),
                fetch(I18N.dataBase + 'countries_regions.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) throw new Error(`countries_regions.json ${r.status}`);
                    return r.json();
                }),
                fetch(I18N.dataBase + 'country-meta.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) throw new Error(`country-meta.json ${r.status}`);
                    return r.json();
                }),
                fetch(I18N.dataBase + 'country-history.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) return null;
                    return r.json();
                }).catch(() => null)
            ]);
            state.history = history;
            state.report = data.report || { period: 'unknown', label: '—' };
            state.meta = data;
            state.months = (history.months || [])
                .filter((m) => !state.report.period || m.period <= state.report.period)
                .sort((a, b) => a.period.localeCompare(b.period));
            state.rows = buildRows(data, meta);
            state.colors = getColors();

            initMeta(data);
            initTrendLegend();
            initCountryHistory(countryHistory);
            bindEvents();
            renderAll();
            $('#trendLoading').hidden = true;
        } catch (err) {
            console.error(err);
            $('#trendLoading').hidden = true;
            const error = $('#trendError');
            error.textContent = T('图表数据加载失败，请稍后重试', 'Failed to load chart data. Please try again later.');
            error.hidden = false;
            $('#trendChart').style.display = 'none';
        }
    }

    init();
})();
