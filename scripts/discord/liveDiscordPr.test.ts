// @vitest-environment node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test as baseTest } from 'vitest';

// These tests need bash and jq, which Windows lacks. CI runs them on Linux.
const test = baseTest.skipIf(process.platform === 'win32');

// Run the actual live sync step with local stand-ins for GitHub and Discord.
const workflow = readFileSync(new URL('../../.github/workflows/discord-pr-webhook.yml', import.meta.url), 'utf8');
const step = /run: \|\r?\n((?: {10}.*\r?\n|\r?\n)+)/.exec(workflow)?.[1];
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
