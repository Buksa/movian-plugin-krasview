var api = require('./api');
var fmt = require('./formatters');
var popup = require('native/popup');

function setup(page, title) {
    page.type = 'directory';
    page.model.contents = 'items';
    page.metadata.title = title;
    page.metadata.icon = fmt.LOGO;
    page.metadata.error = '';
    page.loading = false;
}

function message(page, text) {
    page.appendItem('', 'separator', { title: text });
}

function link(page, route, title, type) {
    page.appendItem(fmt.PREFIX + route, type || 'directory', { title: title });
}

function catalogLinks(page) {
    link(page, ':start', 'Вернуться в каталог');
    link(page, ':search:', 'Поиск по названию');
}

function present(page) {
    var session = api.getSession();
    setup(page, 'Krasview — Аккаунт');
    if (session.authenticated) {
        message(page, 'Вы вошли как ' + session.login);
        link(page, ':login', 'Сменить аккаунт');
        link(page, ':logout', 'Выйти на этом устройстве');
    } else if (session.expired) {
        message(page, 'Сессия аккаунта ' + session.login + ' истекла. Войдите снова.');
        link(page, ':login', 'Войти снова');
        link(page, ':logout', 'Перейти в гостевой режим');
    } else {
        message(page, 'Гостевой режим');
        link(page, ':login', 'Войти в аккаунт');
    }
    catalogLinks(page);
}

function loginError(page, text) {
    setup(page, 'Krasview — Ошибка входа');
    message(page, text);
    link(page, ':login', 'Повторить вход');
    link(page, ':account', 'Вернуться к аккаунту');
    catalogLinks(page);
}

function login(page) {
    setup(page, 'Krasview — Вход');
    if (api.getSession().busy) {
        message(page, 'Вход уже выполняется. Дождитесь его завершения.');
        link(page, ':account', 'Вернуться к аккаунту');
        return;
    }
    page.loading = true;
    var credentials;
    try {
        credentials = popup.getAuthCredentials(
            'Krasview / Atoto', 'Введите логин или email и пароль', true, 'account', true
        );
    } catch (e) {
        return loginError(page, 'Не удалось открыть форму входа.');
    }
    if (!credentials || credentials.rejected) {
        page.loading = false;
        page.redirect(fmt.PREFIX + ':account');
        return;
    }
    if (!credentials.username || !credentials.password) {
        credentials.password = '';
        return loginError(page, 'Введите логин и пароль.');
    }
    api.login(credentials.username, credentials.password, function (err) {
        if (err) return loginError(page, 'Не удалось войти. Проверьте данные и попробуйте ещё раз.');
        page.loading = false;
        page.redirect(fmt.PREFIX + ':account');
    });
    // The native dialog uses only its temporary in-memory keyring; persist the API token, not this password.
    credentials.password = '';
}

function logout(page) {
    api.logout();
    page.loading = false;
    page.redirect(fmt.PREFIX + ':account');
}

exports.present = present;
exports.login = login;
exports.logout = logout;
