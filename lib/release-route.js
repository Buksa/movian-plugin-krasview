var api = require('./api');
var fmt = require('./formatters');
var effects = require('./page-effects');
var VIEW = Plugin.path + 'views/release.view';

function present(page, address, seasonId) {
    address = fmt.decode(address);
    var retryUrl = seasonId ? fmt.PREFIX + ':season:' + seasonId + ':' + encodeURIComponent(address) :
        fmt.PREFIX + ':channel:' + encodeURIComponent(address);
    effects.setup(page, 'Krasview — Загрузка карточки', VIEW);
    page.metadata.retryUrl = retryUrl;
    page.metadata.accountUrl = fmt.PREFIX + ':account';
    page.metadata.showOverview = false;
    api.request('channel/item/' + encodeURIComponent(address) + '?isTV=1', null, function (err, data) {
        if (err) return effects.error(page, err);
        if (!data.channel) return effects.error(page, new Error('Карточка не найдена.'));
        function publish(videos) {
            var model = fmt.release(data, seasonId, videos, retryUrl);
            effects.metadata(page, model.metadata);
            page.model.seasons = model.seasons;
            effects.items(page, model.episodes);
            page.haveMore(false);
            page.loading = false;
        }
        if (!seasonId) return publish(null);
        api.request('channel/season/' + seasonId, null, function (seasonError, result) {
            if (seasonError) return effects.error(page, seasonError);
            if (!Array.isArray(result.video)) return effects.error(page, new Error('Нет списка серий.'));
            publish(result.video);
        });
    });
}

exports.present = present;
