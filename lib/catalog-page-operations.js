var api = require('./api');
var fmt = require('./formatters');
var effects = require('./page-effects');
var popup = require('native/popup');
var VIEW = Plugin.path + 'views/grid_video_switcher.view';

function promptSearch(page) {
    var result = popup.textDialog('Введите название', true, true);
    if (result.rejected) return;
    var query = String(result.input || '').trim();
    if (query) page.redirect(fmt.PREFIX + ':search:' + encodeURIComponent(query));
}

function setup(page, title, selected) {
    effects.setup(page, title, VIEW);
    page.metadata.icon = fmt.LOGO;
    page.metadata.accountUrl = fmt.PREFIX + ':account';
    page.model.contents = 'grid';
    page.model.navigation = fmt.navigation(selected);
    page.onEvent('KrasviewSearch', function () { promptSearch(page); });
}

function catalog(page, section) {
    setup(page, 'Krasview — ' + fmt.sections[section], section);
    var nextPage = 1;
    var busy = false;
    var more = true;
    function load() {
        if (busy || !more) return;
        busy = true;
        if (Number(page.entries) === 0) page.loading = true;
        api.request('channel/list', { page: String(nextPage), section: [section] }, function (err, data) {
            busy = false;
            if (err) return effects.error(page, err);
            if (!Array.isArray(data.data)) return effects.error(page, new Error('Нет списка каталога.'));
            effects.items(page, data.data.map(fmt.channel));
            nextPage++;
            more = !!(data.meta && data.meta.hasMore) && data.data.length > 0;
            if (Number(page.entries) === 0) page.metadata.notice = 'В этом разделе пока нет материалов.';
            page.loading = false;
            page.haveMore(more);
        });
    }
    page.asyncPaginator = load;
    load();
}

function search(page, query, global) {
    query = query.replace(/^\s+|\s+$/g, '');
    if (global) {
        page.type = 'directory';
        page.model.contents = 'grid';
        page.loading = !!query;
        if (!query) return;
    } else if (!query) {
        setup(page, 'Krasview — Поиск', 'search');
        page.metadata.notice = 'Выберите «Поиск», чтобы ввести название.';
        page.loading = false;
        promptSearch(page);
        return;
    } else {
        setup(page, 'Krasview — Поиск: ' + query, 'search');
    }
    api.request('channel/list', { page: '1', query: query }, function (err, data) {
        if (err) return effects.error(page, err);
        if (!Array.isArray(data.data)) return effects.error(page, new Error('Нет результатов поиска.'));
        var entries = data.data.map(fmt.channel);
        if (global) {
            entries.forEach(function (entry) {
                // Flat's stock directory tile uses the aspect-constrained backdrop for card art.
                entry.metadata.backdrop = entry.metadata.icon;
            });
        }
        effects.items(page, entries);
        var total = data.meta && data.meta.total;
        if (Number(page.entries) === 0) page.metadata.notice = 'Ничего не найдено.';
        else if (total > page.entries) {
            page.metadata.notice = 'Показано ' + page.entries + ' из ' + total + '. Уточните запрос.';
        }
        // Unlike catalog pagination, the API repeats the same results for search page 2.
        page.haveMore(false);
        page.loading = false;
    });
}

exports.catalog = catalog;
exports.search = search;
exports.searchGlobal = function (page, query) { search(page, query, true); };
