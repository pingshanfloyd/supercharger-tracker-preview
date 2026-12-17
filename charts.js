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
            desc: '特斯拉超充桩总数量',
            type: 'count',
            get: (r) => r.totalStalls
        },
        openStalls: {
            label: '开放桩数量',
            desc: '向非特斯拉车型开放的超充桩数量',
            type: 'count',
            get: (r) => r.openStalls
        },
        stallOpenPct: {
            label: '桩开放率',
            desc: '开放桩 ÷ 特斯拉桩总数',
            type: 'pct',
            get: (r) => r.stallOpenPct
        },
        publicDcSharePct: {
            label: '开放桩占公共直流桩比例',
            desc: '开放桩 ÷ 当地公共直流桩数量（含特斯拉）',
            type: 'pct',
            get: (r) => r.publicDcSharePct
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
        colors: null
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
            text: cssVar('--chart-text', '#c8d4ea')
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
            `<div class="tt-sub">特斯拉超充桩月度快照</div>`;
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
        $('#rankFoot').textContent = `数据截至 ${state.report.label} · 悬停条形查看四项指标与公共直流桩分母`;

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
            `<div class="tt-row"><span class="tt-label">公共直流桩分母</span><span class="tt-val">${denominator}</span></div>` +
            `<div class="tt-row"><span class="tt-label">分母更新</span><span class="tt-val">${r.publicDcAsOf || '—'}</span></div>` +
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
            downloadBlob(blob, `tesla-supercharger-trend-${state.report.period}.png`);
        }).catch((err) => {
            console.error(err);
            alert('PNG 导出失败，请稍后重试');
        });
    }

    function exportTrendCsv() {
        const rows = [['月份', '特斯拉超充桩总数', '开放桩数量', '开放率(%)']];
        state.months.forEach((m) => {
            rows.push([m.label, m.totalStalls, m.openStalls, m.openRatePct]);
        });
        downloadCsv(rows, `tesla-supercharger-global-trend-${state.report.period}.csv`);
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
            downloadBlob(blob, `tesla-supercharger-rank-${state.report.period}-${state.metric}.png`);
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
        downloadCsv(csvRows, `tesla-supercharger-rank-${state.report.period}-${state.metric}.csv`);
    }

    async function init() {
        try {
            const [history, data, meta] = await Promise.all([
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
                })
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
