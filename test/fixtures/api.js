/* Offline API replacement copied into a scratch plugin by test/glw-smoke.sh. */
var catalog = [
    { address: 'fixture-film', title_rus: 'Fixture Film', genre: 'Тест', country: 'XX', quality: 'HD', year: 2026, photo: false },
    { address: 'fixture-series', title_rus: 'Fixture Series', genre: 'Тест', country: 'XX', quality: 'HD', year: 2025, photo: false },
    { address: 'fixture-anime', title_rus: 'Fixture Anime', genre: 'Тест', country: 'XX', quality: 'HD', year: 2024, photo: false }
];
var search = [
    { address: 'fixture-film', title_rus: 'Fixture Film', genre: 'Тест', country: 'XX', quality: 'HD', year: 2026, photo: false },
    { address: 'fixture-series', title_rus: 'Fixture Series', genre: 'Тест', country: 'XX', quality: 'HD', year: 2025, photo: false },
    { address: 'fixture-anime', title_rus: 'Fixture Anime', genre: 'Тест', country: 'XX', quality: 'HD', year: 2024, photo: false },
    { address: 'fixture-mult', title_rus: 'Fixture Mult', genre: 'Тест', country: 'XX', quality: 'HD', year: 2023, photo: false },
    { address: 'fixture-extra-1', title_rus: 'Fixture Extra 1', genre: 'Тест', country: 'XX', quality: 'HD', year: 2022, photo: false },
    { address: 'fixture-extra-2', title_rus: 'Fixture Extra 2', genre: 'Тест', country: 'XX', quality: 'HD', year: 2021, photo: false }
];
function later(callback, error, value) {
    setTimeout(function () { callback(error || null, value); }, 0);
}
exports.request = function (path, body, callback) {
    var section = body && body.section && body.section[0];
    if (path === 'channel/list' && body && body.query) {
        return later(callback, null, { data: search, meta: { total: search.length, hasMore: false } });
    }
    if (path === 'channel/list') {
        return later(callback, null, { data: catalog, meta: { total: catalog.length, hasMore: false, section: section } });
    }
    if (/^channel\/item\//.test(path)) {
        return later(callback, null, {
            channel: {
                address: 'fixture-film', title: 'Fixture Film', title_rus: 'Fixture Film', genre: 'Тест',
                country: 'XX', quality: 'HD', year: 2026, photo: false,
                movie: { country: ['XX'], quality: 'HD', year: 2026, genres: 'Тест' },
                description: 'Deterministic offline fixture card.'
            },
            video: []
        });
    }
    if (/^channel\/season\//.test(path)) return later(callback, null, { video: [] });
    return later(callback, new Error('Unexpected offline fixture request: ' + path));
};
exports.login = function (username, password, callback) { later(callback, new Error('offline fixture')); };
exports.logout = function () {};
exports.getSession = function () { return { kind: 'guest', login: '' }; };
