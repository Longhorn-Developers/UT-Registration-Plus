// @vitest-environment node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as baseTest } from 'vitest';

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

// Keep the PR's bot comment and Discord threads on disk so they persist between runs.
const statefulMocks = `
sleep() { :; }
gh() {
    case "$*" in
        *--paginate*) cat comment 2>/dev/null || true ;;
        *pulls/12) echo '{"title":"Test","html_url":"https://github.com/org/repo/pull/12","user":{"login":"dev"},"state":"open","merged":false,"labels":[]}' ;;
        *users/dev*) echo Dev ;;
        *DELETE*) rm comment ;;
        *PATCH*) [[ "$FAIL" != comment ]] || return 1; printf '%s' "\${6#body=}" > comment ;;
        *) [[ "$FAIL" != reserve ]] || return 1; printf '%s' "\${4#body=}" > comment; echo 7 ;;
    esac
}
curl() {
    [[ " $* " == *" --max-time 15 "* ]] || exit 98
    if [[ "$FAIL" == limited ]]; then printf '\\n429 1'; return 22; fi
    if [[ "$FAIL" =~ ^[0-9]+$ ]]; then printf '\\n%s ' "$FAIL"; return 22; fi
    if [[ "$4" == POST ]]; then echo thread >> threads; fi
    if [[ "$FAIL" == timeout ]]; then printf '\\n000 '; return 28; fi
    printf '{"channel_id":"123","id":"456"}\\n200 '
}
`;

test.each([
    { fail: 'none', status: 0, comment: /sync:123:456 / },
    { fail: 'reserve', status: 1, comment: /sync:123:456 / },
    { fail: 'limited', status: 29, comment: /sync:123:456 / },
    { fail: '400', status: 29, comment: /sync:123:456 / },
    { fail: '401', status: 29, comment: /sync:123:456 / },
    { fail: '403', status: 29, comment: /sync:123:456 / },
    { fail: '404', status: 29, comment: /sync:123:456 / },
    { fail: 'timeout', status: 22, comment: /sync:pending / },
    { fail: 'comment', status: 1, comment: /sync:pending / },
    { fail: '500', status: 22, comment: /sync:pending /, threads: 0 },
])('opened then backfill never duplicates a thread when the first run hits: $fail', scenario => {
    const { fail, status, comment, threads = 1 } = scenario;
    const cwd = mkdtempSync(join(tmpdir(), 'discord-live-'));
    const attempt = (action: string, failure: string) =>
        spawnSync('bash', ['-ec', statefulMocks + step], {
            cwd,
            encoding: 'utf8',
            env: {
                PATH: process.env.PATH,
                NODE_ENV: 'test',
                WEBHOOK_URL: 'https://discord.test/webhook',
                GH_REPO: 'org/repo',
                PR_NUMBER: '12',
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
    try {
        const first = attempt('opened', fail);
        assert.equal(first.status, status, first.stderr);
        const second = attempt('backfill', 'none');
        assert.equal(second.status, 0, second.stderr);
        const created = existsSync(join(cwd, 'threads')) ? readFileSync(join(cwd, 'threads'), 'utf8') : '';
        assert.equal(created.split('\n').length - 1, threads);
        assert.match(readFileSync(join(cwd, 'comment'), 'utf8'), comment);
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
});

const summarize = /name: Count completed checks[\s\S]*?run: \|\r?\n((?: {10}.*\r?\n|\r?\n)+)/.exec(workflow)?.[1];
assert.ok(summarize);

test.each([
    { result: 'pending', status: 1, warning: true },
    { result: 'skipped', status: 0, warning: false },
])('scheduled summary exits $status for a $result PR and still requests other threads', scenario => {
    const cwd = mkdtempSync(join(tmpdir(), 'discord-summary-'));
    try {
        for (const [number, content] of [
            [12, scenario.result],
            [13, 'missing-open'],
        ]) {
            mkdirSync(join(cwd, `result-1-${number}`));
            writeFileSync(join(cwd, `result-1-${number}`, 'result.txt'), String(content));
        }
        const result = spawnSync('bash', ['-ec', `gh() { :; }\n${summarize}`], {
            cwd,
            encoding: 'utf8',
            env: {
                PATH: process.env.PATH,
                NODE_ENV: 'test',
                NUMBERS: '[12,13]',
                FIRST_ATTEMPT: '1',
                GITHUB_RUN_ATTEMPT: '1',
                GITHUB_RUN_ID: '1',
                GITHUB_SERVER_URL: 'https://github.com',
                GITHUB_REPOSITORY: 'org/repo',
                GITHUB_OUTPUT: join(cwd, 'output'),
                GITHUB_STEP_SUMMARY: join(cwd, 'summary'),
            },
        });
        assert.equal(result.status, scenario.status, result.stderr);
        assert.equal(result.stdout.includes('::warning::PR #12 '), scenario.warning);
        assert.equal(readFileSync(join(cwd, 'output'), 'utf8'), 'backfill=[13]\n');
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
});
