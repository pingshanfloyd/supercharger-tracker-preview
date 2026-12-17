(function () {
    'use strict';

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
            label: '超充桩总数',
            desc: '超充桩总数量',
            type: 'count',
            get: (r) => r.totalStalls
        },
        openStalls: {
            label: '开放桩数量',
            desc: '向其他品牌车型开放的超充桩数量',
            type: 'count',
            get: (r) => r.openStalls
        },
        stallOpenPct: {
            label: '桩开放率',
            desc: '开放桩 ÷ 超充桩总数',
            type: 'pct',
            get: (r) => r.stallOpenPct
        },
        publicDcSharePct: {
            label: '开放桩占公共直流桩比例',
            desc: '开放桩 ÷ 当地公共直流桩数量（含全部品牌）',
            type: 'pct',
            get: (r) => r.publicDcSharePct
        }
    };

    const MAX_COUNTRIES = 6;

    const COUNTRY_METRICS = {
        totalStalls: {
            label: '超充桩总数',
            type: 'count',
            svg: '#countryTotalChart',
            stage: '#countryTotalStage',
            tip: '#countryTotalTooltip'
        },
        openStalls: {
            label: '开放桩数量',
            type: 'count',
            svg: '#countryOpenChart',
            stage: '#countryOpenStage',
            tip: '#countryOpenTooltip'
        },
        stallOpenPct: {
            label: '桩开放率',
            type: 'pct',
            svg: '#countryRateChart',
            stage: '#countryRateStage',
            tip: '#countryRateTooltip'
        },
        publicDcSharePct: {
            label: '开放桩占公共直流桩比例',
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

    function buildRows(data, meta) {
        const nameByIso = new Map();
        Object.values((meta && meta.countries) || {}).forEach((c) => {
            if (c && c.iso2) nameByIso.set(c.iso2, c.name || c.nameEn || c.iso2);
        });
        const marketLabels = {};
        (data.markets || []).forEach((m) => { marketLabels[m.id] = m.label; });
        state.marketLabels = marketLabels;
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
            rows.push({
                iso2: c.iso2,
                name: nameByIso.get(c.iso2) || c.iso2,
                market: c.market,
                marketLabel: marketLabels[c.market] || c.market,
                totalStalls,
                openStalls,
                stallOpenPct,
                publicDcSharePct: toNum(ratios.openStallToPublicDcPct),
                publicDcCount: toNum(publicDc.count),
                publicDcUnitLabel: publicDc.unitLabel || publicDc.unit || '',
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
            return `环比 ${diff >= 0 ? '+' : ''}${diff.toFixed(2)}pp`;
        }
        if (prev === 0) return '';
        const diff = (cur - prev) / prev * 100;
        return `环比 ${diff >= 0 ? '+' : ''}${diff.toFixed(2)}%`;
    }

    function initMeta(data) {
        $('#periodLabel').textContent = (data.report && data.report.label) || '—';
        $('#dcUpdated').textContent = (data.publicDcMeta && data.publicDcMeta.updated) || '—';
        const marketSelect = $('#rankMarket');
        marketSelect.innerHTML = '<option value="all">全部市场</option>' + (data.markets || [])
            .map((m) => `<option value="${m.id}">${m.label}</option>`)
            .join('');
    }

    function initTrendLegend() {
        const items = [
            { key: 'totalStalls', label: '超充桩总数', cls: 'total' },
            { key: 'openStalls', label: '开放桩数量', cls: 'open' },
            { key: 'stallOpenPct', label: '开放率', cls: 'rate' }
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
                .text('暂无月度历史数据');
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

        const xAxis = d3.axisBottom(x).tickSizeOuter(0).tickFormat((p) => `${Number(p.slice(5))}月`);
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
            .text('桩数');
        svg.append('text')
            .attr('x', width - margin.right).attr('y', margin.top - 5)
            .attr('fill', colors.axis).attr('font-size', 10.5)
            .attr('text-anchor', 'end')
            .text('开放率');

        const series = [
            { key: 'totalStalls', label: '超充桩总数', color: colors.total, axis: 'left', dashed: false, get: (d) => d.totalStalls },
            { key: 'openStalls', label: '开放桩数量', color: colors.open, axis: 'left', dashed: false, get: (d) => d.openStalls },
            { key: 'stallOpenPct', label: '开放率', color: colors.rate, axis: 'right', dashed: true, get: (d) => d.openRatePct }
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
        $('#trendFoot').textContent = `数据范围：${first.label} — ${last.label} · 共 ${months.length} 个月 · 纵轴为截断刻度，便于观察变化趋势`;
    }

    function showTrendTooltip(event, d) {
        const stage = $('#trendStage');
        const tip = $('#trendTooltip');
        const colors = state.colors;
        const idx = state.months.findIndex((m) => m.period === d.period);
        const prev = idx > 0 ? state.months[idx - 1] : null;
        const rows = [
            { label: '超充桩总数', color: colors.total, value: fmtInt(d.totalStalls), delta: deltaText(d.totalStalls, prev && prev.totalStalls, 'count') },
            { label: '开放桩数量', color: colors.open, value: fmtInt(d.openStalls), delta: deltaText(d.openStalls, prev && prev.openStalls, 'count') },
            { label: '开放率', color: colors.rate, value: fmtPct(d.openRatePct), delta: deltaText(d.openRatePct, prev && prev.openRatePct, 'pct') }
        ];
        tip.innerHTML =
            `<div class="tt-title"><span>${d.label}</span></div>` +
            rows.map((r) => (
                `<div class="tt-row"><span class="tt-label"><span class="tt-dot" style="background:${r.color}"></span>${r.label}</span>` +
                `<span class="tt-val">${r.value}${r.delta ? `<span class="tt-delta">${r.delta}</span>` : ''}</span></div>`
            )).join('') +
            `<div class="tt-sub">超充桩月度快照</div>`;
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

    function getRankRows() {
        const metric = METRICS[state.metric];
        let rows = state.rows.filter((r) => {
            if (state.market !== 'all' && r.market !== state.market) return false;
            if (state.search) {
                const q = state.search.toLowerCase();
                const hay = `${r.name} ${r.iso2} ${r.marketLabel}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            const v = metric.get(r);
            return v !== null && v !== undefined && Number.isFinite(v);
        });
        rows.sort((a, b) => metric.get(b) - metric.get(a) || a.name.localeCompare(b.name, 'zh-CN'));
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
        const marketLabel = state.market === 'all' ? '全部市场' : (state.marketLabels[state.market] || state.market);

        $('#rankSub').textContent = `${metric.label} · ${marketLabel}` +
            `${state.search ? ` · 搜索“${state.search}”` : ''}` +
            ` · 共 ${total} 个${rows.length < total ? `，显示前 ${rows.length} 个` : ''}`;
        $('#rankLegend').innerHTML = `<span class="legend-note">${metric.desc}${metric.type === 'pct' ? '（单位：%）' : '（单位：桩）'}</span>`;
        $('#rankFoot').textContent = `数据截至 ${state.report.label} · 悬停条形查看四项指标与公共直流桩数量`;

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
                .text('当前筛选条件下没有数据');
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
                return name.length > 8 ? `${name.slice(0, 7)}…` : name;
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
                return d >= 10000 ? `${(d / 10000).toFixed(1).replace('.0', '')}万` : fmtInt(d);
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
        const quality = state.qualityLabels[r.publicDcQuality] || r.publicDcQuality || '—';
        const metricRows = Object.keys(METRICS).map((key) => (
            `<div class="tt-row"><span class="tt-label">${METRICS[key].label}</span>` +
            `<span class="tt-val">${formatMetric(key, METRICS[key].get(r))}</span></div>`
        )).join('');
        const denominator = r.publicDcCount === null || r.publicDcCount === undefined
            ? '—'
            : `${fmtInt(r.publicDcCount)}${r.publicDcUnitLabel ? ` ${r.publicDcUnitLabel}` : ''}`;

        tip.innerHTML =
            `<div class="tt-title"><span>#${r.rank} ${r.name}</span><span class="tt-tag">${r.marketLabel}</span></div>` +
            metricRows +
            `<div class="tt-sep"></div>` +
            `<div class="tt-row"><span class="tt-label">公共直流桩数量</span><span class="tt-val">${denominator}</span></div>` +
            `<div class="tt-row"><span class="tt-label">数量更新</span><span class="tt-val">${r.publicDcAsOf || '—'}</span></div>` +
            `<div class="tt-row"><span class="tt-label">数据质量</span><span class="tt-val">${quality}</span></div>`;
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
        return `${parts[0]}年${Number(parts[1])}月`;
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
            name: c.name || c.nameEn || c.iso2,
            nameEn: c.nameEn || '',
            market: c.market || '',
            marketLabel: state.marketLabels[c.market] || c.market || '其他'
        }));
        list.sort((a, b) => {
            const ia = marketOrder.indexOf(a.market);
            const ib = marketOrder.indexOf(b.market);
            const sa = ia < 0 ? 99 : ia;
            const sb = ib < 0 ? 99 : ib;
            if (sa !== sb) return sa - sb;
            return a.name.localeCompare(b.name, 'zh-CN');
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
                showCountryNotice(`最多同时选择 ${MAX_COUNTRIES} 个国家/地区`);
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
            box.innerHTML = '<span class="country-empty-option" style="padding:0;text-align:left">未选择国家/地区</span>';
            return;
        }
        box.innerHTML = state.countrySelected.map((iso) => {
            const c = countries[iso] || { name: iso };
            const name = c.name || iso;
            return `<span class="country-chip"><span class="chip-dot" style="background:${countryColor(iso)}"></span>${name}` +
                `<button type="button" class="chip-remove" data-iso="${iso}" aria-label="移除 ${name}">×</button></span>`;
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
                `<span class="chip-dot" style="background:${countryColor(iso)}"></span>${c.name || iso}</button>`;
        }).join('');
    }

    function renderCountryDropdown() {
        const dropdown = $('#countryDropdown');
        if (!state.countryList.length) {
            dropdown.innerHTML = '<div class="country-empty-option">暂无国家/地区数据</div>';
            return;
        }
        const q = state.countrySearch.trim().toLowerCase();
        const list = state.countryList.filter((c) => {
            if (!q) return true;
            return c.name.toLowerCase().includes(q) ||
                (c.nameEn || '').toLowerCase().includes(q) ||
                c.iso2.toLowerCase().includes(q);
        });
        if (!list.length) {
            dropdown.innerHTML = '<div class="country-empty-option">没有匹配的国家/地区</div>';
            return;
        }
        const groups = [];
        const map = new Map();
        list.forEach((c) => {
            const key = c.marketLabel || '其他';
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
                const sub = c.nameEn ? `${c.iso2} · ${c.nameEn}` : c.iso2;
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
        }).map((iso) => (countries[iso] && countries[iso].name) || iso);
        let text = `数据截至 ${state.report.label} · 共 ${state.countryMonths.length} 个月 · 缺失月份断线不补值`;
        if (missing.length) text += ` · ${missing.join('、')} 暂无历史数据`;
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
                name: c.name || iso,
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
                .text(selected.length ? '暂无该指标历史数据' : '请选择国家/地区');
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
        const xAxis = d3.axisBottom(x).tickValues(tickValues).tickSizeOuter(0).tickFormat((p) => `${Number(p.slice(5))}月`);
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
            empty.textContent = '暂无国家/地区历史数据';
            $('#countryLegend').innerHTML = '';
            $('#countryFoot').textContent = '';
            renderCountryChips();
            return;
        }
        if (!state.countrySelected.length) {
            grid.hidden = true;
            empty.hidden = false;
            empty.textContent = '请选择至少一个国家/地区';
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
                        else reject(new Error('PNG 生成失败'));
                    }, 'image/png');
                } catch (err) {
                    URL.revokeObjectURL(url);
                    reject(err);
                }
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('SVG 转图片失败'));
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
            ctx.fillText('全球超充桩与开放趋势', pad, 46);
            ctx.fillStyle = colors.axis;
            ctx.font = `13px ${FONT}`;
            ctx.fillText(`数据截至 ${state.report.label} · 超充桩总数 / 开放桩数量 / 开放率`, pad, 72);

            const legendItems = [
                { label: '超充桩总数', color: colors.total, dashed: false, key: 'totalStalls' },
                { label: '开放桩数量', color: colors.open, dashed: false, key: 'openStalls' },
                { label: '开放率', color: colors.rate, dashed: true, key: 'stallOpenPct' }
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
            alert('PNG 导出失败，请稍后重试');
        });
    }

    function exportTrendCsv() {
        const rows = [['月份', '超充桩总数', '开放桩数量', '开放率(%)']];
        state.months.forEach((m) => {
            rows.push([m.label, m.totalStalls, m.openStalls, m.openRatePct]);
        });
        downloadCsv(rows, `supercharger-global-trend-${state.report.period}.csv`);
    }

    function exportRankPng() {
        const svgEl = $('#rankChart');
        const { rows, total, metric } = getRankRows();
        if (!rows.length) {
            alert('当前筛选条件下没有数据');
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
        const marketLabel = state.market === 'all' ? '全部市场' : (state.marketLabels[state.market] || state.market);
        const subtitle = `${metric.label} · 数据截至 ${state.report.label} · ${marketLabel}` +
            `${state.search ? ` · 搜索“${state.search}”` : ''} · 共 ${total} 个${rows.length < total ? `，显示前 ${rows.length} 个` : ''}`;

        svgToPng(svgEl, canvas, (img) => {
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = titleColor;
            ctx.font = `700 26px ${FONT}`;
            ctx.fillText('国家/地区指标排名', pad, 44);
            ctx.fillStyle = colors.axis;
            ctx.font = `13px ${FONT}`;
            ctx.fillText(subtitle, pad, 70);
            ctx.drawImage(img, pad, headerH, width * scale, height * scale);
        }).then((blob) => {
            downloadBlob(blob, `supercharger-rank-${state.report.period}-${state.metric}.png`);
        }).catch((err) => {
            console.error(err);
            alert('PNG 导出失败，请稍后重试');
        });
    }

    function exportRankCsv() {
        const { rows } = getRankRows();
        const header = ['排名', '国家/地区', '市场', '超充桩总数', '开放桩数量', '桩开放率(%)', '开放桩占公共直流桩比例(%)', '公共直流桩数量', '公共直流桩单位', '公共直流桩更新日期', '数据质量'];
        const csvRows = [header];
        rows.forEach((r, i) => {
            csvRows.push([
                i + 1,
                r.name,
                r.marketLabel,
                r.totalStalls,
                r.openStalls,
                r.stallOpenPct,
                r.publicDcSharePct,
                r.publicDcCount,
                r.publicDcUnitLabel,
                r.publicDcAsOf,
                state.qualityLabels[r.publicDcQuality] || r.publicDcQuality || ''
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
                reject(new Error('SVG 转图片失败'));
            };
            img.src = url;
        });
    }

    function exportCountryPng() {
        if (!state.countrySelected.length) {
            alert('请先选择国家/地区');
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
            ctx.fillText('国家/地区历史', pad, 46);
            const names = state.countrySelected
                .map((iso) => (state.countryHistory.countries[iso] || {}).name || iso)
                .join('、');
            ctx.fillStyle = colors.axis;
            ctx.font = `13px ${FONT}`;
            ctx.fillText(`数据截至 ${state.report.label} · ${names}`, pad, 72);

            let lx = pad;
            const ly = 100;
            state.countrySelected.forEach((iso) => {
                const c = state.countryHistory.countries[iso] || { name: iso };
                const label = c.name || iso;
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
                else alert('PNG 导出失败，请稍后重试');
            }, 'image/png');
        }).catch((err) => {
            console.error(err);
            alert('PNG 导出失败，请稍后重试');
        });
    }

    function exportCountryCsv() {
        if (!state.countrySelected.length) {
            alert('请先选择国家/地区');
            return;
        }
        const countries = state.countryHistory.countries;
        const cell = (v) => (v === null || v === undefined ? '' : v);
        const rows = [['月份', '国家/地区', '超充桩总数', '开放桩数量', '桩开放率(%)', '开放桩占公共直流桩比例(%)']];
        state.countryMonths.forEach((m) => {
            state.countrySelected.forEach((iso) => {
                const c = countries[iso] || { name: iso };
                const h = (c.history && c.history[m]) || {};
                rows.push([
                    m,
                    c.name || iso,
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
                fetch('data/global-history.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) throw new Error(`global-history.json ${r.status}`);
                    return r.json();
                }),
                fetch('data/countries_regions.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) throw new Error(`countries_regions.json ${r.status}`);
                    return r.json();
                }),
                fetch('data/country-meta.json', { cache: 'no-store' }).then((r) => {
                    if (!r.ok) throw new Error(`country-meta.json ${r.status}`);
                    return r.json();
                }),
                fetch('data/country-history.json', { cache: 'no-store' }).then((r) => {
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
            error.textContent = '图表数据加载失败，请稍后重试';
            error.hidden = false;
            $('#trendChart').style.display = 'none';
        }
    }

    init();
})();
