// @vitest-environment node
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { client } from './reconcileDiscordPr';

const now = Date.parse('2026-12-20T12:17:00Z');
const cutoff = now - 72 * 60 * 60 * 1000;
const pull = {
    number: 12,
    user: { login: 'author' },
    html_url: 'https://github.com/org/repo/pull/12',
    state: 'open',
    mergeable: false,
    merged: false,
    labels: [],
    updated_at: new Date(now).toISOString(),
};
const closed = { state: 'closed', closed_at: new Date(cutoff).toISOString() };
const marker = { user: { login: 'github-actions[bot]' }, body: '<!-- discord-pr-sync:123:456 -->\nThread' };
const dependabot = { user: { login: 'dependabot[bot]' } };
const webhook = 'https://discord.test/webhook';
const message = (status: string) => `Author: @everyone\nStatus: ${status}\n${pull.html_url}`;

function fixture(changes = {}, initial = 'OPEN', comments = [marker], responses: Response[] = []) {
    let content = message(initial);
    const edits: string[] = [];
    const delays: number[] = [];
    const calls: string[] = [];
    const methods: string[] = [];
    const replies: string[] = [];
    const api = client(
        'org/repo',
        'secret',
        webhook,
        async (url, init) => {
            calls.push(url);
            if (url.endsWith('/pulls/12')) return Response.json({ ...pull, ...changes });
            if (url.includes('/issues/12/comments?')) return Response.json(comments);
            methods.push(init.method ?? 'GET');
            assert.equal(new Headers(init.headers).has('Authorization'), false);
            if (init.method === 'POST') {
                assert.equal(url, `${webhook}?thread_id=123&wait=true`);
                const body = JSON.parse(String(init.body));
                assert.deepEqual(body.allowed_mentions, { parse: [] });
                replies.push(body.content);
                return responses.shift() ?? Response.json({ id: '789' });
            }
            assert.equal(url, `${webhook}/messages/456?thread_id=123`);
            const response = responses.shift();
            if (response) return response;
            if (init.method === 'PATCH') {
                const body = JSON.parse(String(init.body));
                assert.deepEqual(body.allowed_mentions, { parse: [] });
                content = body.content;
                edits.push(content);
            } else {
                assert.equal(init.method, undefined);
            }
            return Response.json({ content });
        },
        async ms => {
            delays.push(ms);
        }
    );
    return { run: () => api.reconcile(12, now), edits, calls, delays, methods, replies };
}

test('conflicting PRs get one silent status edit, including removal and reopening', async () => {
    const stale = { name: 'Stale' };
    const blocked = { name: 'BLOCKED' };
    const cases: [object, string, string][] = [
        [{ labels: [stale] }, 'OPEN', 'OPEN (stale)'],
        [{ labels: [stale, blocked] }, 'OPEN', 'OPEN (blocked) (stale)'],
        [{ labels: [blocked] }, 'OPEN (blocked) (stale)', 'OPEN (blocked)'],
        [{}, 'OPEN (blocked)', 'OPEN'],
        [{}, 'CLOSED', 'OPEN'],
        [{ ...closed, labels: [stale] }, 'OPEN', 'CLOSED'],
        [{ ...closed, merged: true }, 'OPEN', 'MERGED'],
    ];
    for (const [changes, initial, expected] of cases) {
        const { run, edits, methods } = fixture(changes, initial);
        assert.equal(await run(), 'corrected');
        assert.equal(await run(), 'skipped');
        assert.deepEqual(edits, [message(expected)]);
        assert.deepEqual(methods, ['GET', 'PATCH', 'GET']);
    }
});

const original = () => Response.json({ content: message('OPEN') });
const archived = () => Response.json({ code: 50083 }, { status: 400 });

test('reopens an archived thread once, corrects the status and stays silent on the next run', async () => {
    const scenario = fixture(closed, 'OPEN', [marker], [original(), archived()]);
    assert.equal(await scenario.run(), 'corrected');
    assert.equal(await scenario.run(), 'skipped');
    assert.deepEqual(scenario.methods, ['GET', 'PATCH', 'POST', 'PATCH', 'GET']);
    assert.deepEqual(scenario.replies, ['Refreshing PR status from GitHub.']);
    assert.deepEqual(scenario.edits, [message('CLOSED')]);
});

test('does not post for unrelated edit errors or an archived-thread error on read', async () => {
    for (const responses of [
        [original(), Response.json({ code: 50013 }, { status: 403 })],
        [original(), new Response('Bad Request', { status: 400 })],
        [archived()],
    ]) {
        const scenario = fixture(closed, 'OPEN', [marker], responses);
        await assert.rejects(scenario.run(), /HTTP 40[03]/);
        assert.deepEqual(scenario.replies, []);
    }
});

test('never repeats an ambiguous or rejected reply, or loops when the thread remains archived', async () => {
    for (const status of [403, 404, 503]) {
        const scenario = fixture(closed, 'OPEN', [marker], [original(), archived(), new Response(null, { status })]);
        await assert.rejects(scenario.run(), /Could not reopen/);
        assert.deepEqual(scenario.methods, ['GET', 'PATCH', 'POST']);
    }
    const scenario = fixture(closed, 'OPEN', [marker], [original(), archived(), Response.json({}), archived()]);
    await assert.rejects(scenario.run(), /archived/);
    assert.deepEqual(scenario.methods, ['GET', 'PATCH', 'POST', 'PATCH']);
});

test('only open PRs without a trusted marker qualify for automatic thread creation', async () => {
    const forged = { ...marker, user: pull.user };
    const pending = { ...marker, body: '<!-- discord-pr-sync:pending -->\nCreating thread' };
    for (const [scenario, expected] of [
        [fixture({}, 'OPEN', []), 'missing-open'],
        [fixture({}, 'OPEN', [forged]), 'missing-open'],
        [fixture(closed, 'OPEN', []), 'missing-marker'],
        [fixture({ ...closed, merged: true }, 'OPEN', []), 'missing-marker'],
        [fixture({}, 'OPEN', [pending]), 'pending'],
    ] as const) {
        assert.equal(await scenario.run(), expected);
        assert.ok(scenario.calls.every(url => url.startsWith('https://api.github.com/')));
    }
    assert.equal(await fixture({}, 'OPEN', [pending, marker]).run(), 'skipped');
});

test('current, deleted and Dependabot messages are skipped without writes', async () => {
    for (const scenario of [
        fixture(),
        fixture(closed, 'OPEN', [marker], [new Response(null, { status: 404 })]),
        fixture({ ...closed, ...dependabot }),
    ]) {
        assert.equal(await scenario.run(), 'skipped');
        assert.deepEqual(scenario.edits, []);
        assert.ok(scenario.calls.length <= 3);
    }
});

test('pages open and closed PRs, excludes bots and filters by closure even after recent activity', async () => {
    const old = new Date(cutoff - 1).toISOString();
    const api = client('org/repo', 'token', webhook, async url => {
        const query = new URL(url).searchParams;
        const open = query.get('state') === 'open';
        if (query.get('page') === '1') {
            return Response.json(Array(100).fill(open ? pull : { ...pull, ...closed, closed_at: old }));
        }
        assert.equal(query.get('page'), '2');
        return Response.json(
            open
                ? [
                      { ...pull, number: 13 },
                      { ...pull, number: 14, ...dependabot },
                  ]
                : [
                      { ...pull, ...closed, number: 15 },
                      { ...pull, ...closed, closed_at: old, updated_at: old },
                  ]
        );
    });
    assert.deepEqual(await api.discover(now), [12, 13, 15]);
});

test('retries transient failures and honors both Discord retry hints', async () => {
    const { run, edits, delays } = fixture(
        closed,
        'OPEN',
        [marker],
        [
            new Response(null, { status: 503 }),
            new Response(null, { status: 429, headers: { 'Retry-After': '3' } }),
            Response.json({ retry_after: 4.5 }, { status: 429 }),
        ]
    );
    assert.equal(await run(), 'corrected');
    assert.deepEqual(delays, [1000, 3000, 4500]);
    assert.equal(edits.length, 1);
});

test('bounds retries and fails immediately on permanent errors or excessive delays', async () => {
    const unavailable = fixture(closed, 'OPEN', [marker], Array(4).fill(new Response(null, { status: 502 })));
    await assert.rejects(unavailable.run(), /502/);
    assert.deepEqual(unavailable.delays, [1000, 2000, 4000]);
    for (const response of [
        new Response(null, { status: 401 }),
        Response.json({ retry_after: 120 }, { status: 429 }),
    ]) {
        const scenario = fixture(closed, 'OPEN', [marker], [response]);
        await assert.rejects(scenario.run(), /401|deferred/);
        assert.deepEqual(scenario.delays, []);
    }
});

test('looks past a page of forged markers and refuses a mismatched PR link', async () => {
    const api = client('org/repo', 'token', webhook, async (url, init) => {
        assert.equal(init.method, undefined);
        if (url.endsWith('/pulls/12')) return Response.json(pull);
        if (url.endsWith('page=1')) return Response.json(Array(100).fill({ ...marker, user: pull.user }));
        if (url.endsWith('page=2')) return Response.json([marker]);
        return Response.json({ content: message('CLOSED').replace('/12', '/13') });
    });
    await assert.rejects(api.reconcile(12, now), /PR link/);
});
