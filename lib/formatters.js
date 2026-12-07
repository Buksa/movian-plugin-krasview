var html = require('movian/html');

var manifest = JSON.parse(Plugin.manifest);
var PREFIX = manifest.id;
var LOGO = Plugin.path + manifest.icon;
var sections = { movie: 'Фильмы', series: 'Сериалы', anime: 'Аниме', mult: 'Мультфильмы' };

function text(value) {
    var str = value === null || value === undefined ? '' : String(value);
    if (!/[<&]/.test(str)) return str;
    return html.parse(str.replace(/<br\s*\/?\s*>/gi, '\n')).root
        .getElementByTagName('body')[0].textContent;
}

function decode(value) {
    try { return decodeURIComponent(value); } catch (e) { return value; }
}

function poster(channel) {
    return channel.photo ? 'https://cdn1.atoto.ru/channel/' + channel.id + '/' +
        encodeURIComponent(channel.photo) + '.jpg' : LOGO;
}

function duration(seconds) {
    var minutes = Math.floor(seconds / 60);
    return minutes + ':' + ('0' + Math.floor(seconds % 60)).slice(-2);
}

function navigation(selected) {
    var entries = Object.keys(sections).map(function (key) {
        return { key: key, title: sections[key], url: PREFIX + ':catalog:' + key, active: selected === key };
    });
    entries.push({ key: 'search', title: 'Поиск', active: selected === 'search' });
    entries.push({ key: 'account', title: 'Аккаунт', url: PREFIX + ':account', active: selected === 'account' });
    entries.push({ key: 'exit', title: 'Выход', url: 'page:home' });
    return entries;
}

function channel(item) {
    return {
        url: PREFIX + ':channel:' + encodeURIComponent(item.address),
        type: 'directory',
        metadata: {
            title: text(item.title_rus || item.title),
            icon: poster(item),
            description: text([item.genre, item.country, item.quality].filter(Boolean).join(' · ')),
            genre: text(item.genre),
            year: item.year,
            rating: item.kinopoisk ? Number(item.kinopoisk) * 10 : undefined
        }
    };
}

function videos(items, image, hasSeasons) {
    return items.map(function (video, index) {
        var url = PREFIX + ':play:' + video.v_id;
        var number = Number(video.episod) > 0 ? Number(video.episod) : index + 1;
        return {
            url: url,
            type: 'video',
            canonicalUrl: url,
            metadata: { title: text(video.v_title), icon: image, duration: video.duration },
            playback: {
                title: text(video.v_title),
                episode: number,
                first: index === 0,
                hasSeasons: hasSeasons,
                preview: image,
                subtitle: video.section === 'series' ? 'Серия ' + number : 'Видео ' + (index + 1),
                duration: video.duration || 0,
                durationText: video.duration ? duration(video.duration) : ''
            }
        };
    });
}

// Mirrors AniLibria's release-page projection: metadata + page videos + extra sections.
function release(data, selectedSeason, seasonVideos, retryUrl) {
    var item = data.channel;
    var movie = item.movie || {};
    var image = poster(item);
    var seasonItems = Array.isArray(data.seasons) ? data.seasons : [];
    var selected = null;
    var seasons = seasonItems.map(function (season, index) {
        if (String(season.id) === String(selectedSeason)) selected = season;
        return {
            url: PREFIX + ':season:' + season.id + ':' + encodeURIComponent(item.address),
            first: index === 0,
            count: season.count_video,
            metadata: { title: text(season.title), icon: image, description: 'Видео: ' + season.count_video }
        };
    });
    var sourceVideos = selectedSeason ? seasonVideos : data.video;
    var episodes = videos(Array.isArray(sourceVideos) ? sourceVideos : [], image, seasons.length > 0);
    var country = Array.isArray(movie.country) ? movie.country.join(', ') : text(movie.country);
    return {
        metadata: {
            title: text(item.title),
            subtitle: [selected ? text(selected.title) : '', country, text(movie.quality)].filter(Boolean).join(' · '),
            poster: image,
            icon: image,
            year: movie.year ? String(movie.year) : '',
            genres: text(movie.genres),
            description: text(item.description),
            ageRating: text(movie.rated_age),
            status: sections[item.section] || '',
            retryUrl: retryUrl,
            showOverview: false,
            activeTab: !selectedSeason && seasons.length ? 'seasons' : 'episodes',
            sections: {
                episodes: { id: 'episodes', focusId: 'release-tab-episodes', panelId: 'release-panel-episodes', available: true, count: episodes.length },
                seasons: { id: 'seasons', focusId: 'release-tab-seasons', panelId: 'release-panel-seasons', available: seasons.length > 0, count: seasons.length }
            }
        },
        episodes: episodes,
        seasons: seasons
    };
}

exports.PREFIX = PREFIX;
exports.LOGO = LOGO;
exports.sections = sections;
exports.text = text;
exports.decode = decode;
exports.poster = poster;
exports.navigation = navigation;
exports.channel = channel;
exports.release = release;
