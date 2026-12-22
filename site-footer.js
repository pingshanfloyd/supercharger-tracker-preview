(function () {
    const mount = document.getElementById('siteFooterMount');
    if (!mount) return;

    const root = document.body.getAttribute('data-root') || './';
    const page = document.body.getAttribute('data-page') || '';
    const I18N = window.SITE_I18N || { lang: 'cn', T: (cn, en) => cn };
    const EN = I18N.lang === 'en';
    const T = (cn, en) => (EN ? en : cn);
    const enBase = EN ? 'en/' : '';
    const items = [
        { key: 'home', label: T('主页', 'Home'), href: root + enBase },
        { key: 'reports', label: T('报告', 'Reports'), href: root + enBase + 'reports/' },
        { key: 'map', label: T('地图', 'Map'), href: root + enBase + 'map.html' },
        { key: 'charts', label: T('图表', 'Charts'), href: root + enBase + 'charts.html' },
        { key: 'ai', label: 'AI', href: root + enBase + 'ai.html' },
        { key: 'about', label: T('关于本站', 'About'), href: root + enBase + 'about.html' }
    ];
    const nav = items.map(item =>
        `<a class="${page === item.key ? 'active' : ''}" href="${item.href}"${page === item.key ? ' aria-current="page"' : ''}>${item.label}</a>`
    ).join('');
    const brand = EN
        ? 'Supercharger <span class="grad">Openness</span> Tracker'
        : '超充<span class="grad">开放</span>追踪';

    mount.innerHTML = `
    <footer class="site-footer">
        <div class="site-footer-inner">
            <div class="site-footer-brand">
                <a class="site-footer-logo" href="${root + enBase}" aria-label="${T('超充开放追踪', 'Supercharger Openness Tracker')}">
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M13.2 1.8 4.6 13h6.1l-1 9.2L18.9 10h-6.3l.6-8.2Z"/>
                    </svg>
                    <span>${brand}</span>
                </a>
                <p class="site-footer-tagline">${T('每月追踪超充站开放情况', 'Tracking how open the Supercharger network is, month by month')}</p>
            </div>
            <nav class="site-footer-nav" aria-label="${T('页脚导航', 'Footer navigation')}">${nav}</nav>
        </div>
        <div class="site-footer-bottom">
            <span>© 2026 tesla.gann.ing</span>
            <span>${T('每月更新', 'Updated monthly')}</span>
        </div>
    </footer>`;
})();
