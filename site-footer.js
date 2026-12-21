(function () {
    const mount = document.getElementById('siteFooterMount');
    if (!mount) return;

    const root = document.body.getAttribute('data-root') || './';
    const page = document.body.getAttribute('data-page') || '';
    const items = [
        { key: 'home', label: '主页', href: root },
        { key: 'reports', label: '报告', href: root + 'reports/' },
        { key: 'map', label: '地图', href: root + 'map.html' },
        { key: 'charts', label: '图表', href: root + 'charts.html' },
        { key: 'data', label: '数据', href: root + 'data.html' },
        { key: 'about', label: '关于本站', href: root + 'about.html' }
    ];
    const nav = items.map(item =>
        `<a class="${page === item.key ? 'active' : ''}" href="${item.href}"${page === item.key ? ' aria-current="page"' : ''}>${item.label}</a>`
    ).join('');

    mount.innerHTML = `
    <footer class="site-footer">
        <div class="site-footer-inner">
            <div class="site-footer-brand">
                <a class="site-footer-logo" href="${root}" aria-label="超充开放追踪">
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M13.2 1.8 4.6 13h6.1l-1 9.2L18.9 10h-6.3l.6-8.2Z"/>
                    </svg>
                    <span>超充<span class="grad">开放</span>追踪</span>
                </a>
                <p class="site-footer-tagline">每月追踪超充站开放情况</p>
            </div>
            <nav class="site-footer-nav" aria-label="页脚导航">${nav}</nav>
        </div>
        <div class="site-footer-bottom">
            <span>© 2026 tesla.gann.ing</span>
            <span>每月更新</span>
        </div>
    </footer>`;
})();
