var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var vm = require('node:vm');

function setup(initial) {
    var session = Object.assign({}, initial || {});
    var pending = [];
    var api = {};
    var context = {
        exports: api,
        require: function (name) {
            if (name === 'movian/http') return {
                request: function (url, options, callback) { pending.push(callback); }
            };
            if (name === 'native/io') return { httpInspectorCreate: function () {} };
            if (name === 'movian/store') return { create: function () { return session; } };
            throw new Error('Unexpected module: ' + name);
        },
        Duktape: { enc: function () { return '0123456789abcdef0123456789abcdef'; } },
        Core: { randomBytes: function () { return {}; } }
    };
    vm.runInNewContext(fs.readFileSync(__dirname + '/../lib/api.js', 'utf8'), context);
    return {
        api: api,
        session: session,
        pending: pending,
        respond: function (index, status, data) {
            var callback = pending.splice(index, 1)[0];
            assert.ok(callback, 'No pending HTTP operation at index ' + index);
            callback(null, { statuscode: status, toString: function () { return JSON.stringify(data); } });
        }
    };
}

function login(h, name, callback) {
    h.api.login(name, 'test-password', callback);
}

function success(name, token) {
    return { success: true, token: token, user: { login: name, type: -1 } };
}

test('rejected account switch preserves the current account and session', function () {
    var h = setup({ kind: 'user', login: 'current', token: 'current-token' });
    var rejection;
    login(h, 'other', function (err) { rejection = err; });
    h.respond(0, 401, { message: 'Unauthorized' });
    assert.ok(rejection);
    assert.equal(h.api.getSession().authenticated, true);
    assert.equal(h.api.getSession().login, 'current');
    assert.equal(h.session.token, 'current-token');
});

test('account success replaces guest identity even when the server user type equals the guest type', function () {
    var h = setup({ token: 'guest-token', clientId: 'visitor' });
    var result;
    login(h, 'member', function (err, value) { assert.ifError(err); result = value; });
    h.respond(0, 200, success('member', 'member-token'));
    assert.equal(result.authenticated, true);
    assert.equal(result.login, 'member');
    assert.equal(h.session.token, 'member-token');
    assert.equal(Object.hasOwn(result, 'token'), false);
    assert.equal(Object.hasOwn(result, 'password'), false);
});

test('a late guest bootstrap cannot overwrite a successful account login', function () {
    var h = setup();
    var guestCalls = 0;
    h.api.request('home', null, function (err) { assert.ok(err); guestCalls++; });
    login(h, 'member', function (err) { assert.ifError(err); });
    h.respond(1, 200, success('member', 'member-token'));
    h.respond(0, 200, { success: true, token: 'old-guest-token' });
    assert.equal(guestCalls, 1);
    assert.equal(h.api.getSession().authenticated, true);
    assert.equal(h.session.token, 'member-token');
});

test('a stale 401 from the previous identity cannot expire a newly logged-in account', function () {
    var h = setup({ token: 'guest-token' });
    var staleError;
    h.api.request('home', null, function (err) { staleError = err; });
    login(h, 'member', function (err) { assert.ifError(err); });
    h.respond(1, 200, success('member', 'member-token'));
    h.respond(0, 401, {});
    assert.ok(staleError);
    assert.equal(h.api.getSession().authenticated, true);
    assert.equal(h.api.getSession().expired, false);
    assert.equal(h.session.token, 'member-token');
});

test('expired user session requires explicit login and never silently becomes a guest', function () {
    var h = setup({ kind: 'user', login: 'member', token: 'member-token' });
    h.api.request('home', null, function (err) { assert.ok(err); });
    h.respond(0, 401, {});
    assert.equal(h.api.getSession().expired, true);
    assert.equal(h.api.getSession().login, 'member');
    assert.equal(h.api.getSession().hasSession, false);
    var needsLogin;
    h.api.request('home', null, function (err) { needsLogin = err; });
    assert.ok(needsLogin);
    assert.equal(h.pending.length, 0);
});

test('a cancelled old bootstrap cannot cancel the replacement guest request after logout', function () {
    var h = setup();
    var oldCalls = 0;
    h.api.request('home', null, function (err) { assert.ok(err); oldCalls++; });
    login(h, 'member', function (err) { assert.ok(err); });
    h.api.logout();
    var freshCalls = 0;
    h.api.request('home', null, function (err, result) {
        assert.ifError(err);
        assert.equal(result.home, true);
        freshCalls++;
    });
    h.respond(0, 200, { success: true, token: 'stale-guest-token' });
    assert.equal(freshCalls, 0);
    h.respond(1, 200, { success: true, token: 'fresh-guest-token' });
    h.respond(1, 200, { home: true });
    h.respond(0, 200, success('member', 'cancelled-token'));
    assert.equal(oldCalls, 1);
    assert.equal(freshCalls, 1);
    assert.equal(h.api.getSession().authenticated, false);
    assert.equal(h.session.token, 'fresh-guest-token');
});

test('a cancelled login completion cannot unlock or replace a newer login', function () {
    var h = setup();
    login(h, 'cancelled', function (err) { assert.ok(err); });
    h.api.logout();
    login(h, 'member', function (err) { assert.ifError(err); });
    h.respond(0, 200, success('cancelled', 'cancelled-token'));
    assert.equal(h.api.getSession().busy, true);
    var busyError;
    h.api.request('home', null, function (err) { busyError = err; });
    assert.ok(busyError);
    assert.equal(h.pending.length, 1);
    h.respond(0, 200, success('member', 'member-token'));
    assert.equal(h.api.getSession().authenticated, true);
    assert.equal(h.api.getSession().busy, false);
    assert.equal(h.session.token, 'member-token');
});
