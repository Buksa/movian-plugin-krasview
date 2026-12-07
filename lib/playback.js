var api = require('./api');
var fmt = require('./formatters');
var preferences = require('movian/store').create('playback');

function popFormatMenu(page, makeSource, mp4, dash) {
    var choices = [{ id: 'mp4', label: 'MP4', url: mp4 }, { id: 'mpd', label: 'MPD (DASH)', url: dash }];
    var selected;
    function select(index) {
        page.metadata.formatOpen = false;
        if (selected === index) return;
        if (selected !== undefined) page.root.how = 'resume';
        var item = choices[index];
        selected = index;
        page.metadata.formatIndex = index;
        page.metadata.format = item.label;
        page.source = makeSource(item.url);
    }
    choices.forEach(function (item, index) {
        function activate() {
            if (preferences.format !== item.id) preferences.format = item.id;
            select(index);
        }
        page.appendAction(item.label, activate).root.metadata.index = index;
        page.onEvent('KrasviewFormat' + index, activate);
    });
    page.metadata.glwview = Plugin.path + 'views/player.view';
    page.type = 'raw';
    select(preferences.format === 'mpd' ? 1 : 0);
}

exports.present = function (page, id) {
    page.type = 'directory';
    page.metadata.title = 'Krasview — Получение видео';
    page.loading = true;
    function fail(error) {
        page.loading = false;
        page.error(error.message || String(error));
    }
    api.request('video/' + id, null, function (err, info) {
        if (err) return fail(err);
        if (!info.video) return fail(new Error('Видео недоступно в гостевой сессии.'));
        api.request('video/' + id + '/url', null, function (urlError, data) {
            if (urlError) return fail(urlError);
            var candidates = [data.url1, data.url2];
            var regular, mp4, dash;
            for (var i = 0; i < candidates.length; i++) {
                var candidate = candidates[i];
                if (typeof candidate !== 'string' || !/^https?:\/\//i.test(candidate)) continue;
                var path = candidate.split(/[?#]/, 1)[0];
                if (/\.mpd$/i.test(path)) {
                    if (!dash) dash = candidate;
                } else {
                    if (!regular) regular = candidate;
                    if (!mp4 && /\.mp4$/i.test(path)) mp4 = candidate;
                }
            }
            if (!regular && !dash) {
                return fail(new Error('Сервер не выдал доступную видеоссылку.'));
            }
            var title = fmt.text(info.video.v_title);
            var canonicalUrl = fmt.PREFIX + ':play:' + id;
            var icon = info.channel ? fmt.poster(info.channel) : fmt.LOGO;
            function makeSource(url) {
                return 'videoparams:' + JSON.stringify({
                    title: title,
                    canonicalUrl: canonicalUrl,
                    icon: icon,
                    sources: [{ url: /\.m3u8$/i.test(url.split(/[?#]/, 1)[0]) ? 'hls:' + url : url }]
                });
            }
            page.loading = false;
            if (mp4 && dash) {
                page.metadata.title = title;
                popFormatMenu(page, makeSource, mp4, dash);
            } else {
                page.redirect(makeSource(regular || dash));
            }
        });
    });
};
