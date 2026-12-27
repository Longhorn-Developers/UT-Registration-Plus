// @vitest-environment node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as baseTest, onTestFinished } from 'vitest';

// These tests need bash and jq, which Windows lacks. CI runs them on Linux.
const test = baseTest.skipIf(process.platform === 'win32');

// Run the actual live sync step with local stand-ins for GitHub and Discord.
const workflow = readFileSync(new URL('../../.github/workflows/discord-pr-webhook.yml', import.meta.url), 'utf8');
const step = /run: &sync_discord \|\r?\n((?: {10}.*\r?\n|\r?\n)+)/.exec(workflow)?.[1];
assert.ok(step);
const mocks = `
gh() {
    case "$*" in
        *--paginate*) echo '<!-- discord-pr-sync:123:456 -->' ;;
        *pulls/12) echo '{"title":"Test","html_url":"https://github.com/org/repo/pull/12","user":{"login":"dev"},"state":"open","merged":false,"labels":[{"name":"stale"}]}' ;;
        *users/dev*) echo Dev ;;
        *) exit 99 ;;
    esac
}
curl() {
    # Record method, URL and JSON payload even when stdout is redirected.
    jq -cn --arg method "$4" --arg url "$9" --argjson body "$8" '{method:$method,url:$url,body:$body}' >&2
    if [[ "$4" == POST && "$FAIL_REPLY" == yes ]]; then return 22; fi
}
`;

function sync(action: string, failReply = false) {
    const result = spawnSync('bash', ['-c', mocks + step], {
        encoding: 'utf8',
        env: {
            PATH: process.env.PATH,
            NODE_ENV: 'test',
            WEBHOOK_URL: 'https://discord.test/webhook',
            GH_REPO: 'org/repo',
            PR_NUMBER: '12',
            ACTION: action,
            LABEL_NAME: 'stale',
            FAIL_REPLY: failReply ? 'yes' : 'no',
        },
    });
    assert.equal(result.status, failReply ? 22 : 0, result.stderr);
    return result.stderr
        .trim()
        .split('\n')
        .map(line => JSON.parse(line));
}

test('live stale reply reopens the thread before editing the original post', () => {
    const calls = sync('labeled');
    assert.deepEqual(
        calls.map(call => call.method),
        ['POST', 'PATCH']
    );
    assert.equal(calls[0].url, 'https://discord.test/webhook?thread_id=123&wait=true');
    assert.equal(calls[0].body.content, 'Marked as stale');
    assert.equal(calls[1].url, 'https://discord.test/webhook/messages/456?thread_id=123');
    assert.match(calls[1].body.content, /Status: OPEN \(stale\)/);
    for (const call of calls) assert.deepEqual(call.body.allowed_mentions, { parse: [] });
});

test('live sync stops on reply failure and keeps duplicate opened events silent', () => {
    assert.deepEqual(
        sync('labeled', true).map(call => call.method),
        ['POST']
    );
    assert.deepEqual(
        sync('opened').map(call => call.method),
        ['PATCH']
    );
});

// Keep the PR's bot comment, Discord message and thread count on disk so they persist between runs.
const statefulMocks = `
sleep() { :; }
gh() {
    case "$*" in
        *--paginate*) cat comment 2>/dev/null || true ;;
        *pulls/12) echo "$PR" ;;
        *users/dev*) echo Dev ;;
        *DELETE*) rm comment ;;
        *PATCH*) [[ "$FAIL" != comment ]] || return 1; printf '%s' "\${6#body=}" > comment ;;
        *) [[ "$FAIL" != reserve ]] || return 1; printf '%s' "\${4#body=}" > comment; echo 7 ;;
    esac
}
curl() {
    [[ " $* " == *" --max-time 15 "* ]] || exit 98
    echo "$4" >> calls
    if [[ "$FAIL" == limited ]]; then printf '\\n429 1'; return 22; fi
    if [[ "$FAIL" == offline ]]; then printf '\\n000 '; return 7; fi
    if [[ "$FAIL" == flaky && $(wc -l < calls) == 1 ]]; then printf '\\n503 '; return 22; fi
    if [[ "$FAIL" == deleted ]]; then printf '{"code":10008}\\n404 '; return 22; fi
    if [[ "$FAIL" =~ ^[0-9]+$ ]]; then printf '{}\\n%s ' "$FAIL"; return 22; fi
    if [[ "$4 $FAIL" == "PATCH archived" ]] && ! grep -q POST calls; then printf '{"code":50083}\\n400 '; return 22; fi
    case "$4" in
        GET) jq -c . message ;;
        PATCH) jq -c '{content}' <<<"$8" > message; echo '{}' ;;
        POST)
            if [[ "$9" != *thread_id=* ]]; then echo thread >> threads; jq -c '{content}' <<<"$8" > message; fi
            if [[ "$FAIL" == timeout ]]; then printf '\\n000 '; return 28; fi
            echo '{"channel_id":"123","id":"456"}' ;;
    esac
    printf '200 '
}
`;
const url = 'https://github.com/org/repo/pull/12';
const message = (status: string, link = url) => `Author: Dev (dev)\nStatus: ${status}\n${link}`;
const marker = '<!-- discord-pr-sync:123:456 -->\nThread';

// Run the sync step in a temporary folder, starting from the given files.
function workspace(files: Record<string, string> = {}) {
    const cwd = mkdtempSync(join(tmpdir(), 'discord-live-'));
    onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
    for (const [name, content] of Object.entries(files)) writeFileSync(join(cwd, name), content);
    const read = (name: string) => (existsSync(join(cwd, name)) ? readFileSync(join(cwd, name), 'utf8') : '');
    const run = (action: string, failure = 'none', change = {}) => {
        const pr = { title: 'Test', html_url: url, user: { login: 'dev' }, state: 'open', merged: false, labels: [] };
        return spawnSync('bash', ['-ec', statefulMocks + step], {
            cwd,
            encoding: 'utf8',
            env: {
                PATH: process.env.PATH,
                NODE_ENV: 'test',
                WEBHOOK_URL: 'https://discord.test/webhook',
                GH_REPO: 'org/repo',
                PR_NUMBER: '12',
                PR: JSON.stringify({ ...pr, ...change }),
                ACTION: action,
                TAG_REPO: '1',
                TAG_OPEN: '2',
                GITHUB_SERVER_URL: 'https://github.com',
                GITHUB_REPOSITORY: 'org/repo',
                GITHUB_RUN_ID: '1',
                GITHUB_STEP_SUMMARY: join(cwd, 'summary'),
                FAIL: failure,
            },
        });
    };
    return { cwd, run, read };
}

test.each([
    { fail: 'none', status: 0 },
    { fail: 'reserve', status: 1 },
    { fail: 'limited', status: 29 },
    { fail: '400', status: 29 },
    { fail: '401', status: 29 },
    { fail: '403', status: 29 },
    { fail: '404', status: 29 },
    { fail: 'offline', status: 29 },
    { fail: 'timeout', status: 22, stuck: true },
    { fail: 'comment', status: 1, stuck: true },
    { fail: '500', status: 22, stuck: true, threads: 0 },
])('opened then reconcile never duplicates a thread when the first run hits: $fail', scenario => {
    const { fail, status, stuck = false, threads = 1 } = scenario;
    const { run, read } = workspace();
    const first = run('opened', fail);
    assert.equal(first.status, status, first.stderr);
    // A stuck PR fails the scheduled run, because only a person can resolve it.
    const second = run('reconcile');
    assert.equal(second.status, stuck ? 1 : 0, second.stderr);
    assert.equal(second.stdout.includes('::warning::'), stuck);
    assert.equal(read('threads').split('\n').length - 1, threads);
    assert.match(read('comment'), stuck ? /sync:pending / : /sync:123:456 /);
});

test('reconcile corrects an outdated status once, then stays silent', () => {
    const closed = { state: 'closed' };
    const [stale, blocked] = [{ name: 'Stale' }, { name: 'BLOCKED' }];
    for (const [change, initial, expected] of [
        [{ labels: [stale, blocked] }, 'OPEN', 'OPEN (blocked) (stale)'],
        [{}, 'OPEN (blocked)', 'OPEN'],
        [{}, 'CLOSED', 'OPEN'],
        [{ ...closed, labels: [stale] }, 'OPEN', 'CLOSED'],
        [{ ...closed, merged: true }, 'OPEN', 'MERGED'],
    ] as const) {
        const { run, read } = workspace({ comment: marker, message: JSON.stringify({ content: message(initial) }) });
        for (let i = 0; i < 2; i++) assert.equal(run('reconcile', 'none', change).status, 0);
        assert.equal(JSON.parse(read('message')).content, message(expected));
        assert.equal(read('calls'), 'GET\nPATCH\nGET\n');
    }
});

test.each([
    { fail: 'archived', status: 0, calls: 'GET PATCH POST PATCH', now: 'MERGED' },
    { fail: 'flaky', status: 0, calls: 'GET GET PATCH', now: 'MERGED' },
    { fail: 'deleted', status: 0, calls: 'GET', now: 'OPEN' },
    { fail: '403', status: 1, calls: 'GET', now: 'OPEN' },
])('reconcile handles an existing message when Discord returns: $fail', ({ fail, status, calls, now }) => {
    const { run, read } = workspace({ comment: marker, message: JSON.stringify({ content: message('OPEN') }) });
    const result = run('reconcile', fail, { state: 'closed', merged: true });
    assert.equal(result.status, status, result.stderr);
    assert.equal(read('calls').trim().replaceAll('\n', ' '), calls);
    assert.equal(JSON.parse(read('message')).content, message(now));
});

test('reconcile never creates threads for closed PRs or edits a message for another PR', () => {
    const closed = workspace();
    assert.equal(closed.run('reconcile', 'none', { state: 'closed' }).status, 0);
    assert.equal(closed.read('calls') + closed.read('comment'), '');

    const content = message('CLOSED', `${url}3`);
    const mismatched = workspace({ comment: marker, message: JSON.stringify({ content }) });
    assert.equal(mismatched.run('reconcile').status, 1);
    assert.equal(mismatched.read('calls'), 'GET\n');
});

test('discovers open PRs and PRs closed within 72 hours, except from Dependabot', () => {
    const discover = /name: Find open[\s\S]*?run: \|\r?\n((?: {10}.*\r?\n|\r?\n)+)/.exec(workflow)?.[1];
    assert.ok(discover);
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString().replace(/\.\d+/, '');
    const [user, bot] = [{ login: 'dev' }, { login: 'dependabot[bot]' }];
    const pulls = [
        { number: 1, user, state: 'open', closed_at: null },
        { number: 2, user: bot, state: 'open', closed_at: null },
        { number: 3, user, state: 'closed', closed_at: hoursAgo(71) },
        { number: 4, user, state: 'closed', closed_at: hoursAgo(73) },
    ];
    const { cwd, read } = workspace();
    const find = (list: object[]) =>
        spawnSync('bash', ['-ec', `gh() { jq -r "$5" <<<"$PULLS"; }\n${discover}`], {
            cwd,
            encoding: 'utf8',
            env: {
                PATH: process.env.PATH,
                NODE_ENV: 'test',
                GH_REPO: 'org/repo',
                GITHUB_OUTPUT: join(cwd, 'output'),
                PULLS: JSON.stringify(list),
            },
        });
    for (const list of [pulls, []]) assert.equal(find(list).status, 0);
    assert.equal(read('output'), 'numbers=[1,3]\nnumbers=[]\n');
});
