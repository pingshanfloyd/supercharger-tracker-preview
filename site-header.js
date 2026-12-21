(function () {
    const mount = document.getElementById('siteHeaderMount');
    if (!mount) return;

    const root = document.body.getAttribute('data-root') || './';
    const page = document.body.getAttribute('data-page') || '';
    const D = window.SITE_HEADER_DATA || {
        reportDate: '2026年11月',
        totalCountries: 58,
        totalSites: 10879,
        totalStalls: 100700,
        openSites: 7131,
        openStalls: 73828
    };
    const fmt = n => Number(n).toLocaleString('en-US');
    const stallOpenRate = D.totalStalls > 0 ? (D.openStalls / D.totalStalls * 100) : 0;
    const langKey = 'tesla-tracker-lang';
    let lang = 'CN'; // 英文版尚未上线：语言固定中文，语言按钮保留占位
    if (lang !== 'EN' && lang !== 'CN') lang = 'CN';

    const themeSaved = localStorage.getItem('tesla-tracker-theme');
    if (themeSaved === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
    } else if (themeSaved === 'dark') {
        document.documentElement.removeAttribute('data-theme');
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
        document.documentElement.setAttribute('data-theme', 'light');
    }
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';

    document.documentElement.lang = lang === 'EN' ? 'en' : 'zh-CN';
    document.documentElement.setAttribute('data-lang', lang);

    const active = key => page === key ? ' active' : '';
    const navItems = [
        { key: 'reports', label: '报告', href: root + 'reports/' },
        { key: 'map', label: '地图', href: root + 'map.html' },
        { key: 'charts', label: '图表', href: root + 'charts.html' },
        { key: 'data', label: '数据', href: root + 'data.html' },
        { key: 'about', label: '关于本站', href: root + 'about.html' }
    ];
    const navHtml = navItems.map(item =>
        `<a class="nav-link${active(item.key)}" href="${item.href}"${page === item.key ? ' aria-current="page"' : ''}>${item.label}</a>`
    ).join('');
    const mobileNavHtml = navItems.map(item =>
        `<a class="mobile-link${active(item.key)}" href="${item.href}"${page === item.key ? ' aria-current="page"' : ''}>${item.label}</a>`
    ).join('');

    mount.innerHTML = `
    <div class="site-header" id="siteHeader">
        <header class="topbar" id="topbar">
            <div class="topbar-inner">
                <h1 class="brand">
                    <a href="${root}" aria-label="超充开放追踪">
                        <svg class="bolt" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M13.2 1.8 4.6 13h6.1l-1 9.2L18.9 10h-6.3l.6-8.2Z"/>
                        </svg>
                        <span>超充<span class="grad">开放</span>追踪</span>
                    </a>
                </h1>
                <span class="date-chip"><span class="dot"></span><span class="live-label">LIVE DATA</span><span class="chip-sep" aria-hidden="true"></span>${D.reportDate}</span>
                <nav class="nav" aria-label="主导航">${navHtml}</nav>
                <div class="search-wrap">
                    <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="11" cy="11" r="7"></circle>
                        <path d="m20 20-3.6-3.6"></path>
                    </svg>
                    <input class="search-input" id="countrySearch" type="search" placeholder="搜索国家/地区…" aria-label="搜索国家或地区">
                </div>
                <button class="icon-btn mobile-search-btn" id="mobileSearchBtn" type="button" aria-label="打开搜索" aria-expanded="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="11" cy="11" r="7"></circle>
                        <path d="m20 20-3.6-3.6"></path>
                    </svg>
                </button>
                <button class="icon-btn lang-btn" id="langToggle" type="button" aria-label="切换语言，当前中文">${lang}</button>
                <button class="icon-btn theme-toggle" id="themeToggle" type="button" aria-label="${isLight ? '切换到暗色模式' : '切换到亮色模式'}">
                    <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <circle cx="12" cy="12" r="4"></circle>
                        <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42"></path>
                    </svg>
                    <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"></path>
                    </svg>
                </button>
                <button class="icon-btn menu-btn" id="menuBtn" type="button" aria-label="打开菜单" aria-expanded="false" aria-controls="mobileMenu">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M4 7h16M4 12h16M4 17h16"></path>
                    </svg>
                </button>
            </div>
            <div class="mobile-menu" id="mobileMenu" hidden>
                <div class="mobile-menu-head">${D.reportDate} · ${D.totalCountries} 个国家/地区</div>
                ${mobileNavHtml}
            </div>
        </header>
        <div class="summary-strip" aria-label="数据摘要">
            <span><b>${D.totalCountries}</b> 国/地区</span>
            <span class="sep">·</span>
            <span>全部 <b>${fmt(D.totalSites)}</b> 站 / <b>${fmt(D.totalStalls)}</b> 桩</span>
            <span class="sep">·</span>
            <span>开放 <b>${fmt(D.openSites)}</b> 站 / <b>${fmt(D.openStalls)}</b> 桩</span>
            <span class="sep">·</span>
            <span>桩开放率 <b>${stallOpenRate.toFixed(1)}%</b></span>
            <span class="sub-wrapper" tabindex="0" role="button" aria-label="查看统计口径">
                <span class="info-btn" aria-hidden="true">ⓘ</span>
                <span class="sub-tooltip" role="tooltip">
                    <span class="sub-tooltip-title">统计口径说明</span>
                    <ul>
                        <li>全部站点 = Status（Open / Expanding / Construction / Permit / Plan）的所有站点</li>
                        <li>开放站点 = 上述站点中 otherEVs=True 的站点</li>
                        <li>站点开放率 = 开放站点 / 全部站点</li>
                        <li>桩开放率 = 开放充电桩 / 全部超充桩</li>
                    </ul>
                </span>
            </span>
        </div>
    </div>`;

    const topbar = document.getElementById('topbar');
    const mobileMenu = document.getElementById('mobileMenu');
    const menuBtn = document.getElementById('menuBtn');
    const mobileSearchBtn = document.getElementById('mobileSearchBtn');
    const searchInput = document.getElementById('countrySearch');
    const langBtn = document.getElementById('langToggle');
    const themeBtn = document.getElementById('themeToggle');

    // 主题色同步浏览器界面颜色（theme-color）
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    function syncThemeColor() {
        if (!themeColorMeta) return;
        themeColorMeta.setAttribute('content', document.documentElement.getAttribute('data-theme') === 'light' ? '#f7f8fa' : '#0a0a0f');
    }
    syncThemeColor();

    // 英文版尚未上线：语言固定中文，语言按钮保留占位不切换（英文版上线后把下面 aria-disabled 与点击处的 return 去掉即可）
    document.documentElement.lang = 'zh-CN';
    if (langBtn) {
        langBtn.setAttribute('aria-disabled', 'true');
        langBtn.setAttribute('title', '英文版筹备中');
    }

    function closeMobileMenu() {
        if (mobileMenu) mobileMenu.hidden = true;
        if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    }
    function closeMobileSearch() {
        if (topbar) topbar.classList.remove('search-open');
        if (mobileSearchBtn) mobileSearchBtn.setAttribute('aria-expanded', 'false');
    }

    if (menuBtn) {
        menuBtn.addEventListener('click', function () {
            if (!mobileMenu) return;
            const willOpen = mobileMenu.hidden;
            closeMobileSearch();
            mobileMenu.hidden = !willOpen;
            menuBtn.setAttribute('aria-expanded', String(willOpen));
        });
    }
    if (mobileSearchBtn) {
        mobileSearchBtn.addEventListener('click', function () {
            if (!topbar) return;
            const willOpen = !topbar.classList.contains('search-open');
            closeMobileMenu();
            topbar.classList.toggle('search-open', willOpen);
            mobileSearchBtn.setAttribute('aria-expanded', String(willOpen));
            if (willOpen && searchInput) window.setTimeout(function () { searchInput.focus(); }, 0);
        });
    }
    if (searchInput) {
        searchInput.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter') return;
            const q = searchInput.value.trim();
            if (q) window.location.href = root + '?q=' + encodeURIComponent(q);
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
            themeBtn.setAttribute('aria-label', next === 'light' ? '切换到暗色模式' : '切换到亮色模式');
        });
    }
    if (langBtn) {
        langBtn.addEventListener('click', function () {
            if (langBtn.getAttribute('aria-disabled') === 'true') return; // 英文版尚未上线
            lang = lang === 'CN' ? 'EN' : 'CN';
            localStorage.setItem(langKey, lang);
            document.documentElement.lang = lang === 'EN' ? 'en' : 'zh-CN';
            document.documentElement.setAttribute('data-lang', lang);
            langBtn.textContent = lang;
            langBtn.setAttribute('aria-label', lang === 'EN' ? 'Switch language, current English' : '切换语言，当前中文');
        });
    }
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            closeMobileMenu();
            closeMobileSearch();
        }
    });
})();
