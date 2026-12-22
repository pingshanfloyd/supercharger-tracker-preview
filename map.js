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

    const $ = (id) => document.getElementById(id);

    const stage = $('mapStage');
    const svgSelection = d3.select('#worldMap');
    const tooltip = $('mapTooltip');
    const listEl = $('countryList');
    const detailEl = $('detailBlock');
    const searchEl = $('mapCountrySearch');

    const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';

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

    const state = {
        data: null,
        meta: null,
        features: [],
        rows: [],
        rowByIso: new Map(),
        featureByIso: new Map(),
        marketLabels: {},
        marketLabelsEn: {},
        metric: 'stallOpenPct',
        region: 'all',
        search: '',
        selected: null,
        max: {},
        width: 960,
        height: 540,
        zoomTransform: d3.zoomIdentity
    };

    let projection;
    let path;
    let zoomBehavior;
    let mapLayer;
    let countryPaths;
    let colorScale;

    function isLight() {
        return document.documentElement.getAttribute('data-theme') === 'light';
    }

    function palette() {
        return isLight()
            ? ['#edf4ff', '#d6e7ff', '#a9c9f7', '#6fa2ee', '#3c7bd8', '#1a4fa8', '#0d3273']
            : ['#12203a', '#17345f', '#22519b', '#2e6cdb', '#4b8df0', '#7fb7ff', '#bfe0ff'];
    }

    function noDataColor() {
        return isLight() ? '#dfe4ec' : '#252b3a';
    }

    function strokeColor() {
        return isLight() ? '#f7f8fa' : '#0b0e17';
    }

    function refreshColorScale() {
        colorScale = d3.interpolateRgbBasis(palette());
    }

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[ch]));
    }

    function toNum(value) {
        if (value == null || value === '') return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    function fmtInt(value) {
        return d3.format(',.0f')(value);
    }

    function fmtPct(value) {
        return Number(value).toFixed(1) + '%';
    }

    function formatValue(metric, value) {
        if (value == null || !Number.isFinite(Number(value))) return '—';
        return METRICS[metric].type === 'count' ? fmtInt(value) : fmtPct(value);
    }

    function getValue(row, metric) {
        if (!row) return null;
        const value = METRICS[metric || state.metric].get(row);
        return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
    }

    function tFor(value, metric) {
        if (value == null || !Number.isFinite(Number(value))) return null;
        const def = METRICS[metric];
        const max = state.max[metric] || 1;
        if (def.type === 'count') {
            const v = Math.max(1, Number(value));
            return Math.min(1, Math.log10(v) / Math.log10(Math.max(2, max)));
        }
        return Math.max(0, Math.min(1, Number(value) / Math.max(0.0001, max)));
    }

    function fillFor(row, metric) {
        const value = getValue(row, metric);
        if (value == null) return noDataColor();
        return colorScale(tFor(value, metric));
    }

    function marketLabel(id) {
        const cn = state.marketLabels[id] || id || '';
        if (I18N.lang !== 'en') return cn;
        return state.marketLabelsEn[id] || MARKET_EN[id] || cn;
    }

    function qualityLabel(quality) {
        if (!quality) return '—';
        const legend = state.data && state.data.publicDcMeta && state.data.publicDcMeta.qualityLegend;
        if (I18N.lang === 'en') return QUALITY_LABELS[quality] || quality;
        return (legend && legend[quality]) || QUALITY_LABELS[quality] || quality;
    }

    function reportLabelText() {
        const report = (state.data && state.data.report) || {};
        const cn = report.label || report.period || '—';
        return T(cn, report.labelEn || enMonthLabel(report.period) || cn);
    }

    function periodKey() {
        const period = state.data && state.data.report && state.data.report.period;
        return period ? String(period).replace('-', '') : 'latest';
    }

    function buildData(data, meta) {
        state.data = data;
        state.meta = meta;

        const metaByIso = new Map();
        Object.values(meta.countries || {}).forEach((entry) => {
            if (entry.iso2) metaByIso.set(entry.iso2, entry);
        });

        state.marketLabels = {};
        state.marketLabelsEn = {};
        (data.markets || []).forEach((market) => {
            state.marketLabels[market.id] = market.label;
            state.marketLabelsEn[market.id] = market.labelEn || MARKET_EN[market.id] || '';
        });

        state.rows = Object.entries(data.countries_regions || {}).map(([iso2, country]) => {
            const metaEntry = metaByIso.get(iso2);
            const teslaStalls = country.tesla && country.tesla.stalls ? country.tesla.stalls : {};
            const ratios = country.ratios || {};
            const publicDc = country.publicDc || {};
            const totalStalls = toNum(teslaStalls.total);
            const openStalls = toNum(teslaStalls.open);
            const publicDcCount = toNum(publicDc.count);

            let stallOpenPct = toNum(ratios.openStallPct);
            if (stallOpenPct == null && totalStalls && openStalls != null) {
                stallOpenPct = openStalls / totalStalls * 100;
            }

            let publicDcSharePct = toNum(ratios.openStallToPublicDcPct);
            if (publicDcSharePct == null && publicDcCount && openStalls != null) {
                publicDcSharePct = openStalls / publicDcCount * 100;
            }

            return {
                iso2: iso2,
                name: I18N.name(metaEntry) || iso2,
                cnName: (metaEntry && metaEntry.name) || iso2,
                meta: metaEntry || { iso2: iso2, name: (metaEntry && metaEntry.name) || iso2 },
                market: country.market || (metaEntry && metaEntry.market) || '',
                totalStalls: totalStalls,
                openStalls: openStalls,
                stallOpenPct: stallOpenPct,
                publicDc: publicDcCount,
                publicDcUnit: publicDc.unitLabel || '',
                publicDcUnitEn: publicDc.unitLabelEn || UNIT_EN[publicDc.unit] || '',
                publicDcAsOf: publicDc.asOf || '',
                publicDcQuality: publicDc.quality || '',
                publicDcSharePct: publicDcSharePct
            };
        });

        state.rowByIso = new Map(state.rows.map((row) => [row.iso2, row]));

        state.max = {
            totalStalls: d3.max(state.rows, (d) => d.totalStalls) || 1,
            openStalls: d3.max(state.rows, (d) => d.openStalls) || 1,
            stallOpenPct: 100,
            publicDcSharePct: Math.max(
                10,
                Math.ceil((d3.max(state.rows, (d) => d.publicDcSharePct) || 1) * 1.05 / 10) * 10
            )
        };
    }

    function buildFeatures(world) {
        const collection = topojson.feature(world, world.objects.countries);
        const metaCountries = (state.meta && state.meta.countries) || {};

        state.features = collection.features.map((feature) => {
            const rawId = feature.id;
            const key = rawId !== undefined && rawId !== null
                ? String(rawId)
                : String((feature.properties && feature.properties.name) || '');
            const metaEntry = metaCountries[key] || null;
            const iso2 = metaEntry && metaEntry.iso2 ? metaEntry.iso2 : null;
            const row = iso2 ? state.rowByIso.get(iso2) : null;
            const name = I18N.name(metaEntry) ||
                (row && row.name) ||
                (feature.properties && feature.properties.name) ||
                iso2 ||
                T('未知', 'Unknown');

            const item = Object.assign({}, feature, {
                iso2: iso2,
                name: name,
                market: row ? row.market : '',
                row: row || null,
                metaEntry: metaEntry
            });

            if (row && iso2) state.featureByIso.set(iso2, item);
            return item;
        });
    }

    function updateHeader() {
        const def = METRICS[state.metric];
        const report = state.data.report || {};
        const publicDcMeta = state.data.publicDcMeta || {};

        $('periodLabel').textContent = reportLabelText();
        $('dcUpdated').textContent = publicDcMeta.updated || '—';
        $('mapTitle').textContent = def.label;
        $('mapDesc').textContent = def.desc;
        $('mapFoot').textContent = def.type === 'count'
            ? T('颜色越深数量越多 · 对数色阶 · 无数据国家/地区显示为灰色', 'Darker = more stalls · log scale · grey means no data')
            : T('颜色越深比例越高 · 无数据国家/地区显示为灰色', 'Darker = higher share · grey means no data');

        document.querySelectorAll('.metric-tab').forEach((button) => {
            const selected = button.dataset.metric === state.metric;
            button.setAttribute('aria-selected', selected ? 'true' : 'false');
        });

        renderLegend();
    }

    function renderLegend() {
        const def = METRICS[state.metric];
        const max = state.max[state.metric] || 1;
        const colors = palette();
        const stops = colors.map((color, index) => {
            const pct = colors.length > 1 ? index / (colors.length - 1) * 100 : 100;
            return color + ' ' + pct.toFixed(0) + '%';
        }).join(', ');

        const left = def.type === 'count' ? '1' : '0%';
        const right = def.type === 'count' ? fmtInt(max) : fmtPct(max);
        const scaleLabel = def.type === 'count' ? T('对数色阶', 'Log scale') : T('线性色阶', 'Linear scale');

        $('mapLegend').innerHTML =
            '<div class="legend-title">' + esc(scaleLabel) + ' · ' + esc(def.label) + '</div>' +
            '<div class="legend-bar" style="background:linear-gradient(90deg, ' + stops + ')"></div>' +
            '<div class="legend-labels"><span>' + esc(left) + '</span><span>' + esc(right) + '</span></div>' +
            '<div class="legend-note">' + esc(T('灰色 = 无数据', 'Grey = no data')) + '</div>';
    }

    function renderMap(preserveZoom) {
        if (!state.features.length) return;

        const rect = stage.getBoundingClientRect();
        const width = Math.max(320, Math.round(rect.width || 960));
        const height = Math.max(240, Math.round(rect.height || 540));
        state.width = width;
        state.height = height;

        svgSelection
            .attr('viewBox', '0 0 ' + width + ' ' + height)
            .attr('preserveAspectRatio', 'xMidYMid meet');

        projection = d3.geoNaturalEarth1().fitExtent(
            [[10, 10], [width - 10, height - 10]],
            { type: 'FeatureCollection', features: state.features }
        );
        path = d3.geoPath(projection);

        svgSelection.selectAll('*').remove();
        svgSelection.append('rect')
            .attr('class', 'map-bg')
            .attr('x', 0)
            .attr('y', 0)
            .attr('width', width)
            .attr('height', height)
            .attr('fill', 'transparent');

        mapLayer = svgSelection.append('g').attr('class', 'map-layer');

        const initialTransform = preserveZoom && state.zoomTransform
            ? state.zoomTransform
            : d3.zoomIdentity;
        mapLayer.attr('transform', initialTransform.toString());

        countryPaths = mapLayer.selectAll('path.country')
            .data(state.features)
            .join('path')
            .attr('class', (d) => 'country' + (d.row ? '' : ' no-data'))
            .attr('d', path)
            .attr('fill', (d) => d.row ? fillFor(d.row, state.metric) : noDataColor())
            .attr('stroke', (d) => d.iso2 && d.iso2 === state.selected ? '#ff7a59' : strokeColor())
            .attr('stroke-width', (d) => d.iso2 && d.iso2 === state.selected ? 1.8 : 0.5)
            .on('pointermove', function (event, d) {
                if (d.row) showTooltip(event, d);
            })
            .on('pointerleave', hideTooltip)
            .on('click', function (event, d) {
                event.stopPropagation();
                selectCountry(d.row ? d.iso2 : null);
            });

        zoomBehavior = d3.zoom()
            .scaleExtent([1, 8])
            .on('zoom', function (event) {
                mapLayer.attr('transform', event.transform);
                state.zoomTransform = event.transform;
            });

        svgSelection.call(zoomBehavior);
        svgSelection.on('dblclick.zoom', null);
        svgSelection.on('click', function (event) {
            if (event.target === svgSelection.node() || event.target.classList.contains('map-bg')) {
                selectCountry(null);
            }
        });

        if (preserveZoom && state.zoomTransform && state.zoomTransform.toString() !== d3.zoomIdentity.toString()) {
            svgSelection.call(zoomBehavior.transform, state.zoomTransform);
        }

        applyStyles();
    }

    function applyStyles() {
        if (!countryPaths) return;
        countryPaths
            .attr('fill', (d) => d.row ? fillFor(d.row, state.metric) : noDataColor())
            .attr('stroke', (d) => d.iso2 && d.iso2 === state.selected ? '#ff7a59' : strokeColor())
            .attr('stroke-width', (d) => d.iso2 && d.iso2 === state.selected ? 1.8 : 0.5)
            .attr('opacity', (d) => {
                if (!d.row) return 1;
                return state.region !== 'all' && d.market !== state.region ? 0.14 : 1;
            })
            .classed('selected', (d) => !!d.iso2 && d.iso2 === state.selected)
            .classed('dimmed', (d) => state.region !== 'all' && !!d.row && d.market !== state.region)
            .classed('no-data', (d) => !d.row);
    }

    function showTooltip(event, d) {
        const row = d.row;
        if (!row) return;

        const ttItem = (metric, label) => {
            const current = metric === state.metric;
            return '<div class="tt-item' + (current ? ' current' : '') + '">' +
                '<span>' + esc(label) + '</span>' +
                '<b>' + esc(formatValue(metric, getValue(row, metric))) + '</b>' +
                '</div>';
        };

        const dcUnit = T(row.publicDcUnit || '', row.publicDcUnitEn || row.publicDcUnit || '');
        const dcLine = row.publicDc != null
            ? T('公共直流桩：', 'Public DC chargers: ') + fmtInt(row.publicDc) + ' ' + esc(dcUnit)
            : T('公共直流桩：暂无数据', 'Public DC chargers: no data');

        tooltip.innerHTML =
            '<div class="tt-head"><strong>' + esc(row.name) + '</strong><em>' + esc(marketLabel(row.market)) + '</em></div>' +
            '<div class="tt-grid">' +
                ttItem('totalStalls', T('超充桩总数', 'Supercharger stalls')) +
                ttItem('openStalls', T('开放桩数量', 'Open stalls')) +
                ttItem('stallOpenPct', T('桩开放率', 'Stall open rate')) +
                ttItem('publicDcSharePct', T('占公共直流桩', 'Of public DC')) +
            '</div>' +
            '<div class="tt-note">' + dcLine + '<br>' + esc(T('更新 ', 'Updated ')) + esc(row.publicDcAsOf || '—') + ' · ' + esc(qualityLabel(row.publicDcQuality)) + '</div>';

        tooltip.hidden = false;
        positionTooltip(event);
    }

    function positionTooltip(event) {
        const rect = stage.getBoundingClientRect();
        const tooltipRect = tooltip.getBoundingClientRect();
        let x = event.clientX - rect.left + 14;
        let y = event.clientY - rect.top + 14;

        if (x + tooltipRect.width > rect.width - 8) {
            x = event.clientX - rect.left - tooltipRect.width - 14;
        }
        if (y + tooltipRect.height > rect.height - 8) {
            y = event.clientY - rect.top - tooltipRect.height - 14;
        }

        tooltip.style.left = Math.max(8, x) + 'px';
        tooltip.style.top = Math.max(8, y) + 'px';
    }

    function hideTooltip() {
        tooltip.hidden = true;
    }

    function selectCountry(iso) {
        if (iso && !state.rowByIso.has(iso)) iso = null;
        state.selected = iso || null;
        applyStyles();
        updateListActive();
        renderDetail();
    }

    function updateListActive() {
        listEl.querySelectorAll('.country-row').forEach((button) => {
            const active = button.dataset.iso === state.selected;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    function renderDetail() {
        const row = state.selected ? state.rowByIso.get(state.selected) : null;
        if (!row) {
            detailEl.hidden = true;
            detailEl.innerHTML = '';
            return;
        }

        detailEl.hidden = false;

        const detailItem = (metric, label) => {
            const current = metric === state.metric;
            return '<div class="detail-item' + (current ? ' current' : '') + '">' +
                '<span>' + esc(label) + '</span>' +
                '<b>' + esc(formatValue(metric, getValue(row, metric))) + '</b>' +
                '</div>';
        };

        const dcUnit = T(row.publicDcUnit || '', row.publicDcUnitEn || row.publicDcUnit || '');
        const dcText = row.publicDc != null
            ? fmtInt(row.publicDc) + ' ' + esc(dcUnit)
            : T('暂无数据', 'No data');

        detailEl.innerHTML =
            '<div class="detail-head">' +
                '<div><span class="detail-eyebrow">' + esc(marketLabel(row.market)) + '</span><h3>' + esc(row.name) + '</h3></div>' +
                '<button type="button" class="detail-close" data-close-detail aria-label="' + esc(T('关闭详情', 'Close details')) + '">×</button>' +
            '</div>' +
            '<div class="detail-grid">' +
                detailItem('totalStalls', T('超充桩总数', 'Supercharger stalls')) +
                detailItem('openStalls', T('开放桩数量', 'Open stalls')) +
                detailItem('stallOpenPct', T('桩开放率', 'Stall open rate')) +
                detailItem('publicDcSharePct', T('占公共直流桩', 'Of public DC')) +
            '</div>' +
            '<div class="detail-note">' + esc(T('公共直流桩：', 'Public DC chargers: ')) + dcText + '<br>' + esc(T('更新 ', 'Updated ')) + esc(row.publicDcAsOf || '—') + ' · ' + esc(qualityLabel(row.publicDcQuality)) + '</div>' +
            '<a class="detail-link" href="./?q=' + encodeURIComponent(row.iso2) + '">' + esc(T('在主页查看该国站点 →', 'View this country on the home page →')) + '</a>';
    }

    // 搜索命中：先判精确 iso2 / 别名（US、UK、UAE…），两位字母代码不再参与名称子串匹配，
    // 否则英文名里带 "us" 的国家（Belarus、Cyprus…）会被 "US" 一起搜出来
    function searchHit(row, q) {
        if (!q) return true;
        if (I18N.match({ iso2: row.iso2, name: '', nameEn: '' }, q)) return true;
        if (/^[a-z]{2}$/.test(q)) return false;
        return row.name.toLowerCase().includes(q) ||
            (row.cnName || '').toLowerCase().includes(q) ||
            I18N.match(row.meta, q);
    }

    function filteredRows() {
        const q = state.search;
        return state.rows.filter((row) => {
            const regionOk = state.region === 'all' || row.market === state.region;
            return regionOk && searchHit(row, q);
        });
    }

    function renderList() {
        const rows = filteredRows();
        const metric = state.metric;

        rows.sort((a, b) => {
            const va = getValue(a, metric);
            const vb = getValue(b, metric);
            if (va == null && vb == null) return a.name.localeCompare(b.name, I18N.lang === 'en' ? 'en' : 'zh');
            if (va == null) return 1;
            if (vb == null) return -1;
            return vb - va;
        });

        $('listCount').textContent = rows.length === state.rows.length
            ? T(state.rows.length + ' 个', state.rows.length + ' countries')
            : rows.length + ' / ' + state.rows.length;

        if (!rows.length) {
            listEl.innerHTML = '<div class="empty">' + esc(T('没有匹配的国家/地区', 'No matching country/region')) + '</div>';
            return;
        }

        listEl.innerHTML = rows.map((row) => {
            const value = getValue(row, metric);
            const t = value == null ? 0 : tFor(value, metric);
            const active = row.iso2 === state.selected;
            return '<button type="button" class="country-row' + (active ? ' active' : '') + '" data-iso="' + esc(row.iso2) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
                '<span class="cr-name">' + esc(row.name) + '</span>' +
                '<span class="cr-val">' + esc(formatValue(metric, value)) + '</span>' +
                '<span class="cr-bar"><i style="width:' + ((t || 0) * 100).toFixed(1) + '%"></i></span>' +
                '</button>';
        }).join('');
    }

    function zoomToIso(iso) {
        const feature = state.featureByIso.get(iso);
        if (!feature || !path || !zoomBehavior) return;

        const bounds = path.bounds(feature);
        const x0 = bounds[0][0];
        const y0 = bounds[0][1];
        const x1 = bounds[1][0];
        const y1 = bounds[1][1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        if (!Number.isFinite(dx) || !Number.isFinite(dy) || dx <= 0 || dy <= 0) return;

        const k = Math.max(1, Math.min(8, 0.55 / Math.max(dx / state.width, dy / state.height)));
        const tx = state.width / 2 - k * (x0 + x1) / 2;
        const ty = state.height / 2 - k * (y0 + y1) / 2;

        svgSelection.transition()
            .duration(450)
            .call(zoomBehavior.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
    }

    function resetView() {
        if (!zoomBehavior) return;
        svgSelection.transition()
            .duration(350)
            .call(zoomBehavior.transform, d3.zoomIdentity);
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function csvCell(value) {
        const text = value == null ? '' : String(value);
        return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }

    function exportCsv() {
        if (!state.data) return;

        const rows = state.rows.slice().sort((a, b) => a.name.localeCompare(b.name, I18N.lang === 'en' ? 'en' : 'zh'));
        const headers = [
            'ISO2',
            T('国家/地区', 'Country/Region'),
            T('市场', 'Market'),
            T('超充桩总数', 'Supercharger stalls'),
            T('开放桩数量', 'Open stalls'),
            T('桩开放率(%)', 'Stall open rate (%)'),
            T('公共直流桩数量', 'Public DC chargers'),
            T('公共直流桩单位', 'Public DC charger unit'),
            T('开放桩占公共直流桩比例(%)', 'Open stalls / public DC chargers (%)'),
            T('公共直流桩日期', 'Public DC data date'),
            T('公共直流桩数据质量', 'Public DC data quality')
        ];

        const lines = [headers.map(csvCell).join(',')];
        rows.forEach((row) => {
            lines.push([
                row.iso2,
                row.name,
                marketLabel(row.market),
                row.totalStalls,
                row.openStalls,
                row.stallOpenPct == null ? '' : row.stallOpenPct.toFixed(2),
                row.publicDc,
                T(row.publicDcUnit, row.publicDcUnitEn || row.publicDcUnit),
                row.publicDcSharePct == null ? '' : row.publicDcSharePct.toFixed(2),
                row.publicDcAsOf,
                qualityLabel(row.publicDcQuality)
            ].map(csvCell).join(','));
        });

        const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        downloadBlob(blob, 'supercharger-map-' + periodKey() + '.csv');
    }

    function loadImage(src) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error(T('地图图片生成失败', 'Failed to render the map image')));
            image.src = src;
        });
    }

    async function exportPng() {
        if (!state.data || !state.features.length) return;

        const button = $('exportPng');
        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = T('导出中…', 'Exporting…');

        try {
            const W = 1600;
            const H = 1000;
            const canvas = document.createElement('canvas');
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext('2d');
            const light = isLight();
            const bg = light ? '#f7f8fa' : '#0a0a0f';
            const text = light ? '#141420' : '#ffffff';
            const muted = light ? '#5f6673' : '#8a8aa8';
            const faint = light ? '#8a94a6' : '#6a6a8a';
            const def = METRICS[state.metric];
            const reportLabel = reportLabelText();
            const dcUpdated = (state.data.publicDcMeta && state.data.publicDcMeta.updated) || '—';

            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);

            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.fillStyle = text;
            ctx.font = '700 34px ' + FONT;
            ctx.fillText(T('超充站开放地图 · ', 'Open supercharger map · ') + reportLabel, 64, 82);

            ctx.fillStyle = muted;
            ctx.font = '500 20px ' + FONT;
            ctx.fillText(def.label + ' · ' + def.desc, 64, 122);

            const mapX = 64;
            const mapY = 150;
            const mapW = W - 128;
            const mapH = 690;
            const svgEl = svgSelection.node();
            const clone = svgEl.cloneNode(true);
            clone.querySelectorAll('path.country').forEach((pathEl) => {
                pathEl.classList.remove('selected');
                pathEl.setAttribute('stroke', strokeColor());
                pathEl.setAttribute('stroke-width', '0.5');
            });
            clone.setAttribute('width', state.width);
            clone.setAttribute('height', state.height);
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            const svgString = new XMLSerializer().serializeToString(clone);
            const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString));

            const ratio = Math.min(mapW / state.width, mapH / state.height);
            const drawW = state.width * ratio;
            const drawH = state.height * ratio;
            const drawX = mapX + (mapW - drawW) / 2;
            const drawY = mapY + (mapH - drawH) / 2;
            ctx.drawImage(image, drawX, drawY, drawW, drawH);

            const legendY = 900;
            const colors = palette();
            const gradient = ctx.createLinearGradient(64, 0, 64 + 380, 0);
            colors.forEach((color, index) => {
                gradient.addColorStop(colors.length > 1 ? index / (colors.length - 1) : 1, color);
            });
            ctx.fillStyle = gradient;
            ctx.fillRect(64, legendY, 380, 10);
            ctx.strokeStyle = light ? 'rgba(20,20,32,.14)' : 'rgba(255,255,255,.14)';
            ctx.lineWidth = 1;
            ctx.strokeRect(64, legendY, 380, 10);

            ctx.fillStyle = muted;
            ctx.font = '500 16px ' + FONT;
            ctx.textAlign = 'left';
            ctx.fillText(T('低', 'Low'), 64, legendY + 34);
            ctx.textAlign = 'right';
            ctx.fillText(T('高', 'High'), 444, legendY + 34);

            ctx.fillStyle = noDataColor();
            ctx.fillRect(500, legendY - 2, 14, 14);
            ctx.strokeStyle = light ? 'rgba(20,20,32,.14)' : 'rgba(255,255,255,.14)';
            ctx.strokeRect(500, legendY - 2, 14, 14);
            ctx.fillStyle = muted;
            ctx.textAlign = 'left';
            ctx.fillText(T('无数据', 'No data'), 522, legendY + 10);

            ctx.fillStyle = faint;
            ctx.font = '500 16px ' + FONT;
            ctx.textAlign = 'right';
            ctx.fillText(T('数据截至 ', 'Data as of ') + reportLabel + T(' · 公共直流桩数量更新 ', ' · public DC chargers updated ') + dcUpdated, W - 64, legendY + 10);

            ctx.textAlign = 'left';
            ctx.fillText(def.type === 'count' ? T('对数色阶', 'Log scale') : T('线性色阶', 'Linear scale'), 64, H - 40);

            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error(T('PNG 生成失败', 'Failed to generate PNG'));
            downloadBlob(blob, 'supercharger-map-' + periodKey() + '-' + state.metric + '.png');
        } catch (error) {
            console.error(error);
            alert(T('导出 PNG 失败，请重试。', 'PNG export failed. Please try again.'));
        } finally {
            button.disabled = false;
            button.textContent = originalText;
        }
    }

    function bindEvents() {
        document.querySelectorAll('.metric-tab').forEach((button) => {
            button.addEventListener('click', () => {
                state.metric = button.dataset.metric;
                hideTooltip();
                updateHeader();
                applyStyles();
                renderList();
                renderDetail();
            });
        });

        $('regionFilters').addEventListener('click', (event) => {
            const button = event.target.closest('.region-btn');
            if (!button) return;
            state.region = button.dataset.region;
            document.querySelectorAll('.region-btn').forEach((item) => {
                item.classList.toggle('active', item === button);
            });
            applyStyles();
            renderList();
        });

        searchEl.addEventListener('input', () => {
            state.search = searchEl.value.trim().toLowerCase();
            renderList();
        });

        listEl.addEventListener('click', (event) => {
            const row = event.target.closest('.country-row');
            if (!row) return;
            const iso = row.dataset.iso;
            selectCountry(iso);
            zoomToIso(iso);
        });

        detailEl.addEventListener('click', (event) => {
            if (event.target.closest('[data-close-detail]')) {
                selectCountry(null);
            }
        });

        $('resetView').addEventListener('click', resetView);
        $('exportCsv').addEventListener('click', exportCsv);
        $('exportPng').addEventListener('click', exportPng);

        let resizeTimer;
        if (window.ResizeObserver) {
            new ResizeObserver(() => {
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(() => {
                    if (!state.features.length) return;
                    refreshColorScale();
                    renderMap(true);
                }, 120);
            }).observe(stage);
        }

        new MutationObserver(() => {
            if (!state.features.length) return;
            refreshColorScale();
            applyStyles();
            renderLegend();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    async function init() {
        $('exportPng').disabled = true;
        $('exportCsv').disabled = true;

        try {
            const responses = await Promise.all([
                fetch(I18N.dataBase + 'countries_regions.json', { cache: 'no-store' }),
                fetch(I18N.dataBase + 'world-50m.json', { cache: 'no-store' }),
                fetch(I18N.dataBase + 'country-meta.json', { cache: 'no-store' })
            ]);

            responses.forEach((response) => {
                if (!response.ok) throw new Error(T('数据加载失败：', 'Failed to load data: ') + response.status);
            });

            const data = await responses[0].json();
            const world = await responses[1].json();
            const meta = await responses[2].json();

            buildData(data, meta);
            buildFeatures(world);
            refreshColorScale();

            bindEvents();

            $('mapLoading').hidden = true;
            $('mapError').hidden = true;
            $('exportPng').disabled = false;
            $('exportCsv').disabled = false;

            updateHeader();
            renderMap(false);
            renderList();
            renderDetail();
            applyStyles();
        } catch (error) {
            console.error(error);
            $('mapLoading').hidden = true;
            const errorEl = $('mapError');
            errorEl.hidden = false;
            errorEl.textContent = T('地图数据加载失败，请刷新页面重试。', 'Failed to load map data. Please refresh the page and try again.');
        }
    }

    init();
})();
