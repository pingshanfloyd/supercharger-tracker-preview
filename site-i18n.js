/* 全站语言核心：语言判定、中英双语取词、国名显示、搜索别名。
   约定：T(中文, English) 直接内联双语，不维护 key 表。 */
(function () {
    var html = document.documentElement;
    var lang = html.getAttribute('data-lang');
    if (lang !== 'en' && lang !== 'cn') {
        var l = (html.getAttribute('lang') || '').toLowerCase();
        lang = l.indexOf('en') === 0 ? 'en' : 'cn';
    }
    html.setAttribute('data-lang', lang);

    // 英文显示名：少数国家/地区用简短常用名（country-meta.json 里是 ISO 官方长名）
    var EN_NAME = {
        CN: 'Mainland China',
        TW: 'Taiwan, China',
        HK: 'Hong Kong, China',
        MO: 'Macao, China',
        US: 'United States',
        CZ: 'Czechia',
        TR: 'Türkiye'
    };

    // 搜索别名（归一化后 → ISO2）
    var ALIASES = {
        'uk': 'GB', 'u.k': 'GB', 'britain': 'GB', 'england': 'GB', 'great britain': 'GB',
        'usa': 'US', 'u.s': 'US', 'u.s.a': 'US', 'america': 'US', 'united states': 'US',
        'uae': 'AE', 'emirates': 'AE', 'united arab emirates': 'AE',
        'holland': 'NL', 'netherlands': 'NL', 'the netherlands': 'NL',
        'korea': 'KR', 'south korea': 'KR', 'republic of korea': 'KR',
        'czechia': 'CZ', 'czech republic': 'CZ',
        'turkey': 'TR', 'turkiye': 'TR',
        'macau': 'MO', 'macao': 'MO',
        'hong kong': 'HK', 'hongkong': 'HK',
        'mainland china': 'CN', 'china': 'CN', 'prc': 'CN', 'mainland': 'CN',
        'taiwan': 'TW',
        'saudi': 'SA', 'saudi arabia': 'SA',
        'russia': 'RU', 'vietnam': 'VN', 'viet nam': 'VN',
        'singapore': 'SG', 'switzerland': 'CH', 'sweden': 'SE',
        'new zealand': 'NZ', 'south africa': 'ZA'
    };

    function normQ(s) {
        return String(s == null ? '' : s).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
    }

    var SITE_I18N = {
        lang: lang,
        T: function (cn, en) { return lang === 'en' ? en : cn; },
        // 数据文件目录：英文页在 /en/ 下，用 ../data/
        dataBase: window.SITE_DATA_BASE || (lang === 'en' ? '../data/' : 'data/'),
        // 国名显示：meta 为 country-meta.json 的条目（含 iso2/name/nameEn）
        name: function (meta) {
            if (!meta) return '';
            if (lang === 'en') {
                return EN_NAME[meta.iso2] || meta.nameEn || meta.worldName || meta.name || meta.iso2 || '';
            }
            return meta.name || meta.iso2 || '';
        },
        // 仅按 iso2 查英文显示名
        nameByIso: function (iso2, meta) {
            if (lang === 'en') return EN_NAME[iso2] || (meta && (meta.nameEn || meta.worldName)) || iso2;
            return (meta && meta.name) || iso2;
        },
        // 搜索匹配：中文名 / 英文名 / iso2 / 别名
        match: function (meta, query) {
            var q = normQ(query);
            if (!q) return true;
            var iso = ALIASES[q];
            if (iso) return (meta.iso2 || '').toUpperCase() === iso;
            if ((meta.iso2 || '').toLowerCase() === q) return true;
            // 两位纯字母按 iso2 精确匹配，避免 us 命中 Austria / Australia
            if (/^[a-z]{2}$/.test(q)) return false;
            if ((meta.name || '').toLowerCase().indexOf(q) >= 0) return true;
            var en = ((meta.nameEn || '') + ' ' + (meta.worldName || '')).toLowerCase();
            if (en.indexOf(q) >= 0) return true;
            return false;
        },
        // 归一化（给调用方复用）
        norm: normQ
    };

    window.SITE_I18N = SITE_I18N;
    window.T = SITE_I18N.T;
})();
