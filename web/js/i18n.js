const instagramI18n = (() => {
    const lang = document.documentElement.lang || 'tr';
    const locale = lang === 'en' ? 'en-US' : 'tr-TR';
    const dictionaryUrl = new URL('../i18n/' + lang + '.json', document.currentScript.src);
    const numberFormatter = new Intl.NumberFormat(locale);
    const pluralRules = new Intl.PluralRules(locale);
    let messages;

    async function loadI18n() {
        const response = await fetch(dictionaryUrl);
        if (!response.ok) {
            throw new Error('Translation request failed: ' + response.status);
        }
        messages = await response.json();
    }

    function t(key, vars = {}) {
        if (!Object.prototype.hasOwnProperty.call(messages, key)) {
            throw new Error('Missing translation: ' + key);
        }
        return messages[key].replace(/\{(\w+)\}/g, (placeholder, name) => (
            Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : placeholder
        ));
    }

    function formatNumber(value) {
        return numberFormatter.format(value);
    }

    function formatCount(key, count, vars = {}) {
        return t(key + '.' + pluralRules.select(count), { ...vars, count: formatNumber(count) });
    }

    function applyI18n(root) {
        const selector = '[data-i18n], [data-i18n-html], [data-i18n-attr]';
        const elements = [...root.querySelectorAll(selector)];
        if (root.matches?.(selector)) {
            elements.unshift(root);
        }

        for (const element of elements) {
            const { i18n, i18nHtml, i18nAttr } = element.dataset;
            if (i18n) {
                element.textContent = t(i18n);
            }
            if (i18nHtml) {
                const markup = t(i18nHtml);
                // Fixed dictionary markup only. Allow emphasis tags without attributes.
                if (/<(?!\/?(?:b|strong)>)/i.test(markup)) {
                    throw new Error('Unsupported translation markup: ' + i18nHtml);
                }
                element.innerHTML = markup;
            }
            if (i18nAttr) {
                for (const binding of i18nAttr.split(';')) {
                    const [attribute, key] = binding.split(':');
                    element.setAttribute(attribute, t(key));
                }
            }
        }
    }

    return { lang, t, formatNumber, formatCount, loadI18n, applyI18n };
})();
