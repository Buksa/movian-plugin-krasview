var http = require('movian/http');
var io = require('native/io');
var store = require('movian/store');

var BASE = 'https://atoto.ru/api/';
var session = store.create('session');
var waiting = null;
var revision = 0;
var authBusy = false;
var suppressCookie = false;

if (session.kind !== 'user' && session.kind !== 'guest') {
    session.kind = 'guest';
    session.login = '';
}
if (session.kind !== 'user') session.login = '';

function error(text) {
    return new Error(text);
}

function sessionMatches(guard) {
    return guard && guard.revision === revision &&
        guard.kind === session.kind && guard.token === (session.token || '');
}

function cancelWaiting(err) {
    var callbacks = waiting;
    waiting = null;
    if (callbacks) callbacks.forEach(function (fn) { fn(err); });
}

function guard() {
    return {
        revision: revision,
        kind: session.kind,
        token: session.token || ''
    };
}

function sessionChangedError() {
    return error('Сессия изменилась. Повторите запрос.');
}

function clientId() {
    if (!session.clientId) {
        var hex = Duktape.enc('hex', Core.randomBytes(16));
        session.clientId = hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' +
            hex.slice(13, 16) + '-8' + hex.slice(17, 20) + '-' + hex.slice(20);
    }
    return session.clientId;
}

// Only API requests receive credentials; media and posters use separate hosts.
io.httpInspectorCreate('^https://atoto\\.ru/api/', function (req) {
    if (!suppressCookie && session.token) req.setCookie('token', session.token);
    req.proceed();
}, false);

function raw(path, body, callback, requestGuard, noSessionMutation) {
    var options = {
        method: body === null ? 'GET' : 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'App.krasview-TV/1.4.13'
        },
        compression: true,
        caching: false,
        noFail: true,
        noFollow: true
    };
    if (body !== null) options.postdata = JSON.stringify(body);

    http.request(BASE + path, options, function (err, response) {
        if (err) return callback(error(String(err)));
        if (response.statuscode === 401) {
            var matches = sessionMatches(requestGuard);
            if (noSessionMutation) return callback(error('Сервер вернул HTTP 401'));
            if (!matches) return callback(sessionChangedError());
            session.token = '';
            if (session.kind === 'user') {
                return callback(error('Сессия аккаунта истекла. Войдите снова.'));
            }
            return callback(error('Гостевая сессия истекла. Откройте страницу заново.'));
        }
        if (requestGuard && !sessionMatches(requestGuard)) {
            return callback(sessionChangedError());
        }
        if (response.statuscode !== 200) {
            return callback(new Error('Сервер вернул HTTP ' + response.statuscode));
        }
        var data;
        try {
            data = JSON.parse(response.toString());
        } catch (e) {
            return callback(new Error('Сервер вернул не JSON: ' + path));
        }
        if (!data || typeof data !== 'object') {
            return callback(new Error('Сервер вернул некорректный ответ: ' + path));
        }
        if (data.error) return callback(new Error(String(data.error)));
        callback(null, data);
    });
}

function ready(callback) {
    if (authBusy) return callback(error('Аутентификация выполняется.'));
    if (session.token) return callback(null, guard());
    if (session.kind === 'user') return callback(error('Войдите в аккаунт снова.'));
    if (waiting) {
        waiting.push(callback);
        return;
    }
    var callbacks = [callback];
    waiting = callbacks;
    var requestGuard = guard();
    raw('anonymous/' + encodeURIComponent(clientId()), null, function (err, data) {
        // A cancelled bootstrap must never consume a later bootstrap's waiters.
        if (waiting !== callbacks) return;
        if (!sessionMatches(requestGuard)) {
            err = sessionChangedError();
        } else if (!err && (!data.success || typeof data.token !== 'string' || !data.token)) {
            err = error('Не удалось получить гостевую сессию.');
        }
        if (!err) session.token = data.token;
        waiting = null;
        callbacks.forEach(function (fn) { fn(err, err ? null : guard()); });
    }, requestGuard);
}

exports.request = function (path, body, callback) {
    ready(function (err, requestGuard) {
        if (err) return callback(err);
        raw(path, body, callback, requestGuard);
    });
};

exports.login = function (username, password, callback) {
    if (authBusy) return callback(error('Аутентификация уже выполняется.'));
    authBusy = true;
    suppressCookie = true;
    revision++;
    cancelWaiting(sessionChangedError());
    var loginRevision = revision;
    raw('login', { email: username, password: password }, function (err, data) {
        var loginName;
        if (loginRevision !== revision) return callback(sessionChangedError());
        suppressCookie = false;
        authBusy = false;
        if (err) return callback(err);
        loginName = data && data.user && data.user.login;
        if (!data.success || typeof data.token !== 'string' || !data.token ||
                !data.user || typeof loginName !== 'string' || !loginName) {
            return callback(error('Не удалось войти в аккаунт.'));
        }
        session.kind = 'user';
        session.login = loginName;
        session.token = data.token;
        callback(null, exports.getSession());
    }, null, true);
};

exports.logout = function () {
    revision++;
    authBusy = false;
    suppressCookie = false;
    cancelWaiting(sessionChangedError());
    session.kind = 'guest';
    session.login = '';
    session.token = '';
    session.clientId = '';
};

exports.getSession = function () {
    return {
        authenticated: session.kind === 'user' && !!session.token,
        login: session.kind === 'user' ? (session.login || '') : '',
        hasSession: !!session.token,
        busy: authBusy,
        expired: session.kind === 'user' && !session.token && !!session.login
    };
};
