// Route-owned page mutations, following AniLibria's page-effects adapter.
function setup(page, title, view) {
    page.type = 'raw';
    page.metadata.title = title;
    page.metadata.glwview = view;
    page.metadata.error = '';
    page.metadata.notice = '';
    page.model.error = '';
    page.entries = 0;
    page.loading = true;
}

function metadata(page, values) {
    Object.keys(values).forEach(function (key) { page.metadata[key] = values[key]; });
}

function items(page, entries) {
    entries.forEach(function (entry) {
        var item = page.appendItem(entry.url, entry.type, entry.metadata);
        if (entry.playback) {
            item.root.playback = entry.playback;
            item.root.canonicalUrl = entry.canonicalUrl;
            item.root.episode = entry.playback.episode;
            item.root.duration = entry.playback.duration;
        }
        page.entries++;
    });
}

function error(page, err) {
    var message = err.message || String(err);
    page.metadata.title = 'Krasview — Ошибка';
    page.metadata.error = message;
    page.model.error = message;
    page.haveMore(false);
    page.loading = false;
}

exports.setup = setup;
exports.metadata = metadata;
exports.items = items;
exports.error = error;
