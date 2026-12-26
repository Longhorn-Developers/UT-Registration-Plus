// @vitest-environment node
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as baseTest } from 'vitest';
import { readArtifact, verifyEvent } from './verifyDiscordPr';

// These tests need zip and unzip, which Windows lacks. CI runs them on Linux.
const test = baseTest.skipIf(process.platform === 'win32');

const repository = { id: 1 };
const author = { id: 5, login: 'dev' };
const pr = {
    id: 44,
    number: 12,
    base: { ref: 'main', repo: repository },
    head: { repo: { ...repository, owner: author }, ref: 'feature/test', sha: 'abc' },
    user: author,
    created_at: '2026-12-01T12:00:00Z',
    merged: false,
};
const run = {
    id: 99,
    run_attempt: 2,
    repository,
    head_branch: pr.head.ref,
    head_sha: pr.head.sha,
    head_repository: repository,
    pull_requests: [pr],
    actor: author,
    created_at: '2026-12-01T12:00:05Z',
};
const opened = { number: 12, action: 'opened', label: null };
const artifact = { id: 7, name: 'discord-pr-2', expired: false, size_in_bytes: 160 };

function archive(hint: unknown, files = ['event.json']) {
    const cwd = mkdtempSync(join(tmpdir(), 'discord-test-'));
    try {
        for (const file of files) writeFileSync(join(cwd, file), JSON.stringify(hint));
        return execFileSync('zip', ['-q', '-', ...files], { cwd });
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}

// Match exact paths so a request for another run, attempt or PR fails the test.
function mockApi(hint: unknown = opened, overrides: Record<string, unknown> = {}) {
    const responses: Record<string, unknown> = {
        'actions/runs/99/artifacts?name=discord-pr-2': { total_count: 1, artifacts: [artifact] },
        'actions/artifacts/7/zip': archive(hint),
        'pulls/12': pr,
        ...overrides,
    };
    return (path: string, paginate = false) => {
        assert.ok(Object.hasOwn(responses, path), `Unexpected request: ${path}`);
        const value = responses[path];
        if (Buffer.isBuffer(value)) return value;
        return Buffer.from(JSON.stringify(paginate ? [value] : value));
    };
}

const event = { repository, workflow_run: run };
const expected = 'number=12\naction=opened\nlabel=\n';

test('rejects unexpected ZIP entries, oversized data and malformed metadata', () => {
    assert.deepEqual(readArtifact(archive(opened)), opened);
    assert.throws(() => readArtifact(archive(opened, ['event.json', 'extra'])));
    assert.throws(() => readArtifact(archive(opened, ['other.json'])));
    assert.throws(() => readArtifact(Buffer.alloc(65537)));
    for (const hint of [
        {},
        'x'.repeat(5000),
        { ...opened, number: true },
        { ...opened, number: '12\naction=closed' },
        { ...opened, action: 'push' },
        { ...opened, actor: 'admin' },
        { ...opened, label: 'blocked' },
        { ...opened, action: 'labeled', label: '' },
    ]) {
        assert.throws(() => readArtifact(archive(hint)));
    }
});

test('binds downloads to the triggering run and attempt and rejects expired artifacts', () => {
    assert.equal(verifyEvent('workflow_run', event, mockApi()), expected);
    const list = 'actions/runs/99/artifacts?name=discord-pr-2';
    const missing = mockApi(opened, { [list]: { total_count: 0, artifacts: [] } });
    assert.equal(verifyEvent('workflow_run', event, missing), undefined);
    const expired = mockApi(opened, { [list]: { total_count: 1, artifacts: [{ ...artifact, expired: true }] } });
    assert.throws(() => verifyEvent('workflow_run', event, expired), /Invalid artifact/);
});

test('rejects unrelated repositories, branches and PRs', () => {
    const request = mockApi();
    for (const change of [
        { repository: { id: 99 } },
        { head_branch: 'other' },
        { head_repository: { id: 7 } },
        { pull_requests: [{ ...pr, id: 8 }] },
        { pull_requests: [{ ...pr, base: { ref: 'other' } }] },
        { actor: { id: 9 } },
    ]) {
        assert.throws(() => verifyEvent('workflow_run', { repository, workflow_run: { ...run, ...change } }, request));
    }
});

test('requires a unique fork match when the run omits pull requests', () => {
    const fork = { ...pr.head.repo, id: 3 };
    const forkPr = { ...pr, head: { ...pr.head, repo: fork } };
    const forkEvent = { repository, workflow_run: { ...run, head_repository: fork, pull_requests: [] } };
    const path = 'pulls?state=all&head=dev%3Afeature%2Ftest&per_page=100';
    const request = (matches: unknown[]) => mockApi(opened, { 'pulls/12': forkPr, [path]: matches });
    assert.equal(verifyEvent('workflow_run', forkEvent, request([forkPr])), expected);
    for (const matches of [[], [pr], [forkPr, { ...forkPr, id: 99 }]]) {
        assert.throws(() => verifyEvent('workflow_run', forkEvent, request(matches)), /ambiguous fork/);
    }
});

test('checks label, actor, action and timestamp against GitHub activity', () => {
    const hint = { ...opened, action: 'labeled', label: 'Blocked' };
    const activity = { event: 'labeled', actor: author, label: { name: 'Blocked' }, created_at: pr.created_at };
    const request = (change: object) =>
        mockApi(hint, { 'issues/12/events?per_page=100': [{ ...activity, ...change }] });
    assert.equal(verifyEvent('workflow_run', event, request({})), 'number=12\naction=labeled\nlabel=blocked\n');
    for (const change of [
        { actor: { id: 9 } },
        { event: 'unlabeled' },
        { label: { name: 'stale' } },
        { created_at: '2026-12-01T10:00:00Z' },
        { created_at: '2026-12-01T12:00:06Z' },
    ]) {
        assert.throws(() => verifyEvent('workflow_run', event, request(change)), /No matching GitHub activity/);
    }
});

test.each(['labeled', 'unlabeled'])('only forwards blocked and stale for %s events', action => {
    for (const [label, canonical] of [
        ['bug', null],
        ['feature', null],
        ['stale-docs', null],
        ['Blocked', 'blocked'],
        ['STALE', 'stale'],
    ] as const) {
        const activity = { event: action, actor: author, label: { name: label }, created_at: pr.created_at };
        const request = mockApi({ ...opened, action, label }, { 'issues/12/events?per_page=100': [activity] });
        const inputs = { pr_number: '12', action, label_name: label };
        const output = canonical ? `number=12\naction=${action}\nlabel=${canonical}\n` : undefined;
        assert.equal(verifyEvent('workflow_run', event, request), output, label);
        assert.equal(verifyEvent('workflow_dispatch', { repository, inputs }, request), output, label);
    }
});

test('accepts a merge event for a verified merged PR', () => {
    const request = mockApi(
        { ...opened, action: 'closed' },
        {
            'pulls/12': { ...pr, merged: true },
            'issues/12/events?per_page=100': [{ event: 'merged', actor: author, created_at: pr.created_at }],
        }
    );
    assert.equal(verifyEvent('workflow_run', event, request), 'number=12\naction=closed\nlabel=\n');
});

test('validates manual input, filters output and skips Dependabot on both paths', () => {
    const inputs = { pr_number: '12', action: 'opened', label_name: 'x\nnumber=42' };
    const dispatch = { repository, inputs };
    const request = mockApi(opened, { 'pulls/12': { ...pr, user: { ...author, login: 'dependabot[bot]' } } });
    assert.equal(verifyEvent('workflow_dispatch', dispatch, request), undefined);
    assert.equal(verifyEvent('workflow_run', event, request), undefined);
    assert.equal(verifyEvent('workflow_dispatch', dispatch, mockApi()), expected);
    const invalid = { repository, inputs: { ...inputs, pr_number: '12; echo bad' } };
    assert.throws(() => verifyEvent('workflow_dispatch', invalid, request), /Invalid PR number/);
});

test('preserves a delayed open only when the original commit still belongs to the linked PR', () => {
    const moved = { ...pr, head: { ...pr.head, sha: 'new' } };
    const request = (commits: { sha: string }[]) =>
        mockApi(opened, { 'pulls/12': moved, 'pulls/12/commits?per_page=100': commits });
    const history = request([{ sha: run.head_sha }, { sha: 'new' }]);
    assert.equal(verifyEvent('workflow_run', event, history), expected);
    assert.equal(verifyEvent('workflow_run', event, request([{ sha: 'new' }])), undefined);

    const wrongActor = { ...run, actor: { id: 9 } };
    assert.throws(() => verifyEvent('workflow_run', { repository, workflow_run: wrongActor }, history), /Unverified/);
    const wrongPr = { ...run, pull_requests: [{ ...pr, id: 99 }] };
    assert.throws(() => verifyEvent('workflow_run', { repository, workflow_run: wrongPr }, history), /not associated/);
});

test('requires unique fork and commit evidence after a push', () => {
    const fork = { ...pr.head.repo, id: 3 };
    const moved = { ...pr, head: { ...pr.head, repo: fork, sha: 'new' } };
    const forkEvent = { repository, workflow_run: { ...run, head_repository: fork, pull_requests: [] } };
    const request = (sha: string, candidates = [moved]) =>
        mockApi(opened, {
            'pulls/12': moved,
            'pulls?state=all&head=dev%3Afeature%2Ftest&per_page=100': candidates,
            'pulls/12/commits?per_page=100': [{ sha }],
        });
    assert.equal(verifyEvent('workflow_run', forkEvent, request(run.head_sha)), expected);
    assert.throws(() => verifyEvent('workflow_run', forkEvent, request('unrelated')), /Run commit/);
    const ambiguous = request(run.head_sha, [moved, { ...moved, id: 99 }]);
    assert.throws(() => verifyEvent('workflow_run', forkEvent, ambiguous), /ambiguous fork/);
});

test('skips a close without emitting write-job outputs when the source repository is gone', () => {
    const closed = { ...opened, action: 'closed' };
    const deleted = { ...pr, head: { ...pr.head, repo: null } };
    const request = mockApi(closed, { 'pulls/12': deleted });
    assert.equal(verifyEvent('workflow_run', event, request), undefined);
    const missingSource = { repository, workflow_run: { ...run, head_repository: null } };
    assert.equal(verifyEvent('workflow_run', missingSource, mockApi(closed)), undefined);
});

test('reports a missing Actions environment without a stack trace', () => {
    const script = fileURLToPath(new URL('./verifyDiscordPr.ts', import.meta.url));
    const result = spawnSync(process.execPath, [script], { env: { NODE_ENV: 'test' }, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), 'Missing GitHub Actions environment');
});
