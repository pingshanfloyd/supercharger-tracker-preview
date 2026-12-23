(function () {
    const mount = document.getElementById('siteHeaderMount');
    let docBound = false;

    const root = document.body.getAttribute('data-root') || './';
    const page = document.body.getAttribute('data-page') || '';
    const I18N = window.SITE_I18N || { lang: 'cn', T: (cn, en) => cn };
    const L = I18N.lang === 'en' ? 'en' : 'cn';
    const T = (cn, en) => (L === 'en' ? en : cn);
    const EN = L === 'en';
    const enBase = EN ? 'en/' : '';
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const enMonth = s => {
        const m = /(\d{4})\D+(\d{1,2})\D*/.exec(String(s || ''));
        return m ? MONTHS[Number(m[2]) - 1] + ' ' + m[1] : String(s || '');
    };
    const dateText = (cn, en) => (EN ? (en || enMonth(cn)) : cn);
    const D = window.SITE_HEADER_DATA || {
        reportDate: '2026年12月',
        reportDateEn: 'December 2026',
        totalCountries: 58,
        totalSites: 10968,
        totalStalls: 101249,
        openSites: 7230,
        openStalls: 74459
    };
    const fmt = n => Number(n).toLocaleString('en-US');
    const chipHtml = d => `<span class="dot"></span><span class="live-label">LIVE DATA</span><span class="chip-sep" aria-hidden="true"></span>${dateText(d.reportDate, d.reportDateEn)}`;
    const stripHtml = d => {
        const rate = d.totalStalls > 0 ? (d.openStalls / d.totalStalls * 100) : 0;
        const tt = T('统计口径说明', 'How the numbers are counted');
        return `
            <span><b>${d.totalCountries}</b> ${T('国/地区', 'countries/regions')}</span>
            <span class="sep">·</span>
            <span>${T('全部', 'All')} <b>${fmt(d.totalSites)}</b> ${T('站', 'sites')} / <b>${fmt(d.totalStalls)}</b> ${T('桩', 'stalls')}</span>
            <span class="sep">·</span>
            <span>${T('开放', 'Open')} <b>${fmt(d.openSites)}</b> ${T('站', 'sites')} / <b>${fmt(d.openStalls)}</b> ${T('桩', 'stalls')}</span>
            <span class="sep">·</span>
            <span>${T('桩开放率', 'Stall open rate')} <b>${rate.toFixed(1)}%</b></span>
            <span class="sub-wrapper" tabindex="0" role="button" aria-label="${T('查看统计口径', 'How the numbers are counted')}">
                <span class="info-btn" aria-hidden="true">ⓘ</span>
                <span class="sub-tooltip" role="tooltip">
                    <span class="sub-tooltip-title">${tt}</span>
                    <ul>
                        <li>${T('全部站点 = Status（Open / Expanding / Construction / Permit / Plan）的所有站点', 'All sites = every site whose Status is Open, Expanding, Construction, Permit or Plan')}</li>
                        <li>${T('开放站点 = 上述站点中 otherEVs=True 的站点', 'Open sites = those sites with otherEVs=True')}</li>
                        <li>${T('站点开放率 = 开放站点 / 全部站点', 'Site open rate = open sites ÷ all sites')}</li>
                        <li>${T('桩开放率 = 开放充电桩 / 全部超充桩', 'Stall open rate = open stalls ÷ total Supercharger stalls')}</li>
                    </ul>
                </span>
            </span>`;
    };

    const themeSaved = localStorage.getItem('tesla-tracker-theme');
    if (themeSaved === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
    } else if (themeSaved === 'dark') {
        document.documentElement.removeAttribute('data-theme');
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
        document.documentElement.setAttribute('data-theme', 'light');
    }
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';

    document.documentElement.lang = EN ? 'en' : 'zh-CN';
    document.documentElement.setAttribute('data-lang', L);

    const active = key => page === key ? ' active' : '';
    const navItems = [
        { key: 'reports', label: T('报告', 'Reports'), href: root + enBase + 'reports/' },
        { key: 'map', label: T('地图', 'Map'), href: root + enBase + 'map.html' },
        { key: 'charts', label: T('图表', 'Charts'), href: root + enBase + 'charts.html' },
        { key: 'ai', label: 'AI', href: root + enBase + 'ai.html' },
        { key: 'about', label: T('关于本站', 'About'), href: root + enBase + 'about.html' }
    ];
    const navHtml = navItems.map(item =>
        `<a class="nav-link${active(item.key)}" href="${item.href}"${page === item.key ? ' aria-current="page"' : ''}>${item.label}</a>`
    ).join('');
    const mobileNavHtml = navItems.map(item =>
        `<a class="mobile-link${active(item.key)}" href="${item.href}"${page === item.key ? ' aria-current="page"' : ''}>${item.label}</a>`
    ).join('');

    // 语言切换：同一页面的另一语言版本
    const altUrl = target => {
        const p = location.pathname;
        if (target === L) return p + location.search + location.hash;
        let out;
        if (target === 'en') {
            if (/\/reports\//.test(p)) {
                out = p.replace('/reports/', '/en/reports/');
            } else {
                out = p.slice(-1) === '/' ? p + 'en/' : p.replace(/([^/]*)$/, 'en/$1');
            }
        } else {
            out = p.replace('/en/', '/');
        }
        return out + location.search + location.hash;
    };
    const brandHtml = EN
        ? 'Supercharger <span class="grad">Openness</span> Tracker'
        : '超充<span class="grad">开放</span>追踪';

    function buildHeader(D, opts) {
        opts = opts || {};
        const liveSearch = opts.liveSearch ? ' oninput="handleSearch(this.value)"' : '';
            return `
    <div class="site-header" id="siteHeader">
        <header class="topbar" id="topbar">
            <div class="topbar-inner">
                <h1 class="brand">
                    <a href="${root + enBase}" aria-label="${T('超充开放追踪', 'Supercharger Openness Tracker')}">
                        <svg class="bolt" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M13.2 1.8 4.6 13h6.1l-1 9.2L18.9 10h-6.3l.6-8.2Z"/>
                        </svg>
                        <span>${brandHtml}</span>
                    </a>
                </h1>
                <span class="date-chip">${chipHtml(D)}</span>
                <nav class="nav" aria-label="${T('主导航', 'Main navigation')}">${navHtml}</nav>
                <div class="search-wrap">
                    <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="11" cy="11" r="7"></circle>
                        <path d="m20 20-3.6-3.6"></path>
                    </svg>
                    <input class="search-input" id="countrySearch" type="search" placeholder="${T('搜索国家/地区…', 'Search countries…')}" aria-label="${T('搜索国家或地区', 'Search countries or regions')}"${liveSearch}>
                </div>
                <button class="icon-btn mobile-search-btn" id="mobileSearchBtn" type="button" aria-label="${T('打开搜索', 'Open search')}" aria-expanded="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="11" cy="11" r="7"></circle>
                        <path d="m20 20-3.6-3.6"></path>
                    </svg>
                </button>
                <div class="lang-wrap">
                    <button class="icon-btn lang-btn" id="langToggle" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="langMenu" aria-label="${T('切换语言', 'Switch language')}" title="${T('切换语言', 'Switch language')}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"></circle>
                            <path d="M3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9Z"></path>
                        </svg>
                    </button>
                    <div class="lang-menu" id="langMenu" hidden>
                        <a class="lang-item${EN ? '' : ' current'}" href="${altUrl('cn')}" hreflang="zh-CN" lang="zh-CN"${EN ? '' : ' aria-current="true"'}>中文</a>
                        <a class="lang-item${EN ? ' current' : ''}" href="${altUrl('en')}" hreflang="en" lang="en"${EN ? ' aria-current="true"' : ''}>English</a>
                    </div>
                </div>
                <button class="icon-btn theme-toggle" id="themeToggle" type="button" aria-label="${isLight ? T('切换到暗色模式', 'Switch to dark mode') : T('切换到亮色模式', 'Switch to light mode')}">
                    <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="12" cy="12" r="4"></circle>
                        <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"></path>
                    </svg>
                    <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"></path>
                    </svg>
                </button>
                <button class="icon-btn menu-btn" id="menuBtn" type="button" aria-label="${T('打开菜单', 'Open menu')}" aria-expanded="false" aria-controls="mobileMenu">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M4 7h16M4 12h16M4 17h16"></path>
                    </svg>
                </button>
            </div>
            <div class="mobile-menu" id="mobileMenu" hidden>
                <div class="mobile-menu-head" id="mobileMenuHead">${dateText(D.reportDate, D.reportDateEn)} · ${D.totalCountries} ${T('个国家/地区', 'countries and regions')}</div>
                ${mobileNavHtml}
                <div class="mobile-lang-row">
                    <a class="mobile-lang${EN ? '' : ' current'}" href="${altUrl('cn')}" hreflang="zh-CN" lang="zh-CN">中文</a>
                    <a class="mobile-lang${EN ? ' current' : ''}" href="${altUrl('en')}" hreflang="en" lang="en">English</a>
                </div>
            </div>
        </header>
        <div class="summary-strip" aria-label="${T('数据摘要', 'Data summary')}">${stripHtml(D)}</div>
    </div>`
    }

    // 挂载模式：子页面自带 #siteHeaderMount
    if (mount) {
        mount.innerHTML = buildHeader(D, {});
        wireHeader();
        refreshHeaderData();
    }

    function wireHeader() {
    const topbar = document.getElementById('topbar');
    const mobileMenu = document.getElementById('mobileMenu');
    const menuBtn = document.getElementById('menuBtn');
    const mobileSearchBtn = document.getElementById('mobileSearchBtn');
    const searchInput = document.getElementById('countrySearch');
    const langBtn = document.getElementById('langToggle');
    const langMenu = document.getElementById('langMenu');
    const themeBtn = document.getElementById('themeToggle');

    // 主题色同步浏览器界面颜色（theme-color）
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    function syncThemeColor() {
        if (!themeColorMeta) return;
        themeColorMeta.setAttribute('content', document.documentElement.getAttribute('data-theme') === 'light' ? '#f7f8fa' : '#0a0a0f');
    }
    syncThemeColor();

    function closeMobileMenu() {
        if (mobileMenu) mobileMenu.hidden = true;
        if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    }
    function closeMobileSearch() {
        if (topbar) topbar.classList.remove('search-open');
        if (mobileSearchBtn) mobileSearchBtn.setAttribute('aria-expanded', 'false');
    }
    function closeLangMenu() {
        if (langMenu) langMenu.hidden = true;
        if (langBtn) langBtn.setAttribute('aria-expanded', 'false');
    }

    if (menuBtn) {
        menuBtn.addEventListener('click', function () {
            if (!mobileMenu) return;
            const willOpen = mobileMenu.hidden;
            closeMobileSearch();
            closeLangMenu();
            mobileMenu.hidden = !willOpen;
            menuBtn.setAttribute('aria-expanded', String(willOpen));
        });
    }
    if (mobileSearchBtn) {
        mobileSearchBtn.addEventListener('click', function () {
            if (!topbar) return;
            const willOpen = !topbar.classList.contains('search-open');
            closeMobileMenu();
            closeLangMenu();
            topbar.classList.toggle('search-open', willOpen);
            mobileSearchBtn.setAttribute('aria-expanded', String(willOpen));
            if (willOpen && searchInput) window.setTimeout(function () { searchInput.focus(); }, 0);
        });
    }
    if (searchInput) {
        searchInput.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter') return;
            const q = searchInput.value.trim();
            if (q) window.location.href = root + enBase + '?q=' + encodeURIComponent(q);
        });
    }
    if (themeBtn) {
        themeBtn.addEventListener('click', function () {
            const current = document.documentElement.getAttribute('data-theme');
            const next = current === 'light' ? 'dark' : 'light';
            if (next === 'dark') document.documentElement.removeAttribute('data-theme');
            else document.documentElement.setAttribute('data-theme', 'light');
            localStorage.setItem('tesla-tracker-theme', next);
            syncThemeColor();
            themeBtn.setAttribute('aria-label', next === 'light' ? T('切换到暗色模式', 'Switch to dark mode') : T('切换到亮色模式', 'Switch to light mode'));
        });
    }
    if (langBtn && langMenu) {
        langBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            const willOpen = langMenu.hidden;
            closeMobileMenu();
            closeMobileSearch();
            langMenu.hidden = !willOpen;
            langBtn.setAttribute('aria-expanded', String(willOpen));
        });
        langMenu.addEventListener('click', function (e) { e.stopPropagation(); });
    }
    if (!docBound) {
        docBound = true;
        document.addEventListener('click', function () {
            var m = document.getElementById('langMenu');
            var b = document.getElementById('langToggle');
            if (m) m.hidden = true;
            if (b) b.setAttribute('aria-expanded', 'false');
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            var mm = document.getElementById('mobileMenu');
            var mb = document.getElementById('menuBtn');
            if (mm) mm.hidden = true;
            if (mb) mb.setAttribute('aria-expanded', 'false');
            var tb = document.getElementById('topbar');
            var sb = document.getElementById('mobileSearchBtn');
            if (tb) tb.classList.remove('search-open');
            if (sb) sb.setAttribute('aria-expanded', 'false');
            var lm = document.getElementById('langMenu');
            var lb = document.getElementById('langToggle');
            if (lm) lm.hidden = true;
            if (lb) lb.setAttribute('aria-expanded', 'false');
        });
    }
    }

    function refreshHeaderData() {
    // 数据摘要随月度数据自动刷新（避免写死上月数字）
    if (!window.SITE_HEADER_DATA && window.fetch) {
        fetch(root + 'data/countries_regions.json', { cache: 'no-cache' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) {
                if (!j || !j.report || !j.report.totals) return;
                var t = j.report.totals;
                var d2 = {
                    reportDate: j.report.label,
                    reportDateEn: j.report.labelEn,
                    totalCountries: t.countries_regions,
                    totalSites: t.sites,
                    totalStalls: t.stalls,
                    openSites: t.openSites,
                    openStalls: t.openStalls
                };
                var chip = mount.querySelector('.date-chip');
                if (chip) chip.innerHTML = chipHtml(d2);
                var strip = mount.querySelector('.summary-strip');
                if (strip) strip.outerHTML = '<div class="summary-strip" aria-label="' + T('数据摘要', 'Data summary') + '">' + stripHtml(d2) + '</div>';
                var mh = document.getElementById('mobileMenuHead');
                if (mh) mh.textContent = dateText(d2.reportDate, d2.reportDateEn) + ' · ' + d2.totalCountries + ' ' + T('个国家/地区', 'countries and regions');
            })
            .catch(function () {});
    }
    }

    window.SITE_HEADER = { build: buildHeader, wire: wireHeader };
})();
