var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var vm = require('node:vm');

var source = fs.readFileSync(__dirname + '/../lib/playback.js', 'utf8');
var prefix = 'videoparams:';

function play(urls, preferences, id) {
    id = id || '42';
    var result = { actions: {}, events: {} };
    var page = {
        metadata: {},
        root: {},
        appendAction: function (label, callback) {
            result.actions[label] = callback;
            return { root: { metadata: {} } };
        },
        onEvent: function (name, callback) { result.events[name] = callback; },
        redirect: function (uri) { result.uri = uri; },
        error: function (message) { result.error = message; }
    };
    var playback = {};
    vm.runInNewContext(source, {
        Plugin: { path: '/plugin/' },
        exports: playback,
        require: function (name) {
            if (name === 'movian/store') return {
                create: function () { return preferences || {}; }
            };
            if (name === './api') return {
                request: function (path, body, cb) {
                    if (path === 'video/' + id) return cb(null, { video: { v_title: 'Episode' } });
                    assert.equal(path, 'video/' + id + '/url');
                    cb(null, urls);
                }
            };
            if (name === './formatters') return {
                text: function (value) { return value; },
                PREFIX: 'krasview',
                LOGO: 'logo.png'
            };
            throw new Error('Unexpected module: ' + name);
        }
    });
    playback.present(page, id);
    result.page = page;
    return result;
}

var mp4 = 'https://example.test/episode.mp4';
var dash = 'https://example.test/episode.MPD?signature=test';

for (var [name, urls, expected] of [
    ['MP4 alone', { url1: mp4 }, mp4],
    ['MPD alone', { url1: dash, url2: '' }, dash],
    ['DASH first, HLS second', { url1: dash, url2: 'https://example.test/master.m3u8#playlist' },
        'hls:https://example.test/master.m3u8#playlist'],
    ['invalid first field', { url1: {}, url2: mp4 }, mp4]
]) {
    test(name + ': opens the playable source at the episode canonical URL', function (urls, expected) {
        var result = play(urls);
        assert.equal(result.error, undefined);
        assert.ok(result.uri.startsWith(prefix));
        var params = JSON.parse(result.uri.slice(prefix.length));
        assert.deepEqual(params.sources, [{ url: expected }]);
        assert.equal(params.canonicalUrl, 'krasview:play:42');
    }.bind(null, urls, expected));
}

test('MPD and MP4: opens MP4 and switches formats without changing the episode URL', function () {
    var result = play({ url1: dash, url2: mp4 });
    var page = result.page;
    function checkSource(url) {
        var params = JSON.parse(page.source.slice(prefix.length));
        assert.deepEqual(params.sources, [{ url: url }]);
        assert.equal(params.canonicalUrl, 'krasview:play:42');
    }
    assert.equal(result.error, undefined);
    assert.equal(result.uri, undefined);
    checkSource(mp4);
    result.events.KrasviewFormat1();
    checkSource(dash);
    assert.equal(page.metadata.format, 'MPD (DASH)');
    assert.equal(page.root.how, 'resume');
    result.actions.MP4();
    checkSource(mp4);
});

test('remembers the last explicit format across episodes without saving an automatic fallback', function () {
    var preferences = {};
    var both = { url1: dash, url2: mp4 };
    play(both, preferences).events.KrasviewFormat1();

    var onlyMp4 = play({ url1: mp4 }, preferences, '43');
    assert.deepEqual(JSON.parse(onlyMp4.uri.slice(prefix.length)).sources, [{ url: mp4 }]);

    var next = play(both, preferences, '44');
    var params = JSON.parse(next.page.source.slice(prefix.length));
    assert.deepEqual(params.sources, [{ url: dash }]);
    assert.equal(params.canonicalUrl, 'krasview:play:44');
    assert.equal(next.page.metadata.format, 'MPD (DASH)');
    assert.equal(next.page.metadata.formatIndex, 1);

    next.actions.MP4();
    var last = play(both, preferences, '45');
    assert.deepEqual(JSON.parse(last.page.source.slice(prefix.length)).sources, [{ url: mp4 }]);
});
