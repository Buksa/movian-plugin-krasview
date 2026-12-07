// Route composition follows movian-plugin-anilibria; API and content are Krasview.
var page = require('movian/page');
var service = require('movian/service');
var fmt = require('./lib/formatters');
var catalog = require('./lib/catalog-page-operations');
var release = require('./lib/release-route');
var playback = require('./lib/playback');
var account = require('./lib/account');
var manifest = JSON.parse(Plugin.manifest);

service.create(manifest.title, fmt.PREFIX + ':start', 'video', true, fmt.LOGO);
new page.Searcher(manifest.title, fmt.LOGO, catalog.searchGlobal);

new page.Route(fmt.PREFIX + ':start$', function (p) { catalog.catalog(p, 'movie'); });
new page.Route(fmt.PREFIX + ':catalog:(movie|series|anime|mult)$', catalog.catalog);
new page.Route(fmt.PREFIX + ':search:(.*)$', function (p, query) { catalog.search(p, fmt.decode(query)); });
new page.Route(fmt.PREFIX + ':channel:(.+)$', function (p, address) { release.present(p, address); });
new page.Route(fmt.PREFIX + ':season:([0-9]+):(.+)$', function (p, id, address) { release.present(p, address, id); });
new page.Route(fmt.PREFIX + ':play:([0-9]+)$', playback.present);
new page.Route(fmt.PREFIX + ':account$', account.present);
new page.Route(fmt.PREFIX + ':login$', account.login);
new page.Route(fmt.PREFIX + ':logout$', account.logout);

console.log(manifest.id + ' v' + manifest.version + ' loaded');
