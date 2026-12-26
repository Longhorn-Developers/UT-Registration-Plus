// This runs on a read-only runner using only the trusted default-branch checkout.
// Keep imports to Node built-ins so verification never needs a package install.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const actions = ['opened', 'reopened', 'closed', 'labeled', 'unlabeled'];
const maxArchiveBytes = 64 * 1024;
const maxEventBytes = 4096;

type Hint = { number: number; action: string; label: string | null };
type Repository = { id: number };
type Association = { id: number; number: number; base: { ref: string } };
type PullRequest = Association & {
    base: { repo: Repository };
    head: { repo: (Repository & { owner: { login: string } }) | null; ref: string; sha: string };
    user: { id: number; login: string };
    created_at: string;
    merged: boolean;
};
type Run = {
    id: number;
    run_attempt: number;
    repository: Repository;
    head_repository: Repository | null;
    head_branch: string;
    head_sha: string;
    pull_requests: Association[];
    actor: { id: number };
    created_at: string;
};
type Activity = {
    event: string;
    actor: { id: number } | null;
    created_at: string;
    label?: { name: string };
};
type Artifacts = {
    total_count: number;
    artifacts: { id: number; name: string; expired: boolean; size_in_bytes: number }[];
};
type Event = {
    repository: Repository;
    workflow_run?: Run;
    inputs?: { pr_number: string; action: string; label_name?: string };
};

class VerificationError extends Error {}

function check(condition: unknown, message: string): asserts condition {
    if (!condition) throw new VerificationError(message);
}

// Use argument arrays throughout. Never interpolate a branch or label into a shell.
function github(path: string, paginate = false, maxBuffer = 16 * 1024 * 1024) {
    const args = ['api', `repos/${process.env.GITHUB_REPOSITORY}/${path}`];
    if (paginate) args.push('--paginate', '--slurp');
    return execFileSync('gh', args, { maxBuffer });
}

type Request = (path: string, paginate?: boolean, maxBuffer?: number) => Buffer;

function list<T>(request: Request, path: string): T[] {
    const pages: T[][] = JSON.parse(request(path, true).toString());
    return pages.flat();
}

function parseHint(data: Buffer): Hint {
    check(data.length <= maxEventBytes, 'Oversized event');
    const hint: Partial<Hint> = JSON.parse(data.toString());
    check(hint && typeof hint === 'object' && Object.keys(hint).length === 3, 'Unexpected event schema');
    const { number, action, label } = hint;
    check(typeof number === 'number' && Number.isSafeInteger(number) && number > 0, 'Invalid PR number');
    check(typeof action === 'string' && actions.includes(action), 'Invalid action');
    if (action === 'labeled' || action === 'unlabeled') {
        check(typeof label === 'string' && label.length > 0 && [...label].length <= 50, 'Invalid label');
    } else {
        check(label === null, 'Unexpected label');
    }
    return { number, action, label };
}

export function readArtifact(data: Buffer): Hint {
    check(data.length <= maxArchiveBytes, 'Oversized artifact');
    const dir = mkdtempSync(join(tmpdir(), 'discord-pr-'));
    try {
        // Only the ZIP is written to disk. Stream the single entry to bounded stdout.
        const file = join(dir, 'event.zip');
        writeFileSync(file, data);
        const options = { maxBuffer: maxEventBytes, stdio: 'pipe' as const };
        const names = execFileSync('unzip', ['-Z1', file], options);
        check(names.toString() === 'event.json\n', 'Unexpected artifact entries');
        return parseHint(execFileSync('unzip', ['-p', file, 'event.json'], options));
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

function download(run: Run, request: Request): Hint | undefined {
    const name = `discord-pr-${run.run_attempt}`;
    const path = `actions/runs/${run.id}/artifacts?name=${name}`;
    const { total_count: count, artifacts }: Artifacts = JSON.parse(request(path).toString());
    // Skipped Dependabot jobs can still produce a successful workflow run.
    if (count === 0) return;
    const [artifact] = artifacts;
    check(count === 1 && artifacts.length === 1 && artifact?.name === name, 'Missing or ambiguous artifact');
    check(!artifact.expired && artifact.size_in_bytes <= maxArchiveBytes, 'Invalid artifact');
    return readArtifact(request(`actions/artifacts/${artifact.id}/zip`, false, maxArchiveBytes));
}

function verifySource(run: Run, pr: PullRequest, request: Request): boolean {
    const { head } = pr;
    const sourceRepo = run.head_repository;
    if (head.repo === null || sourceRepo === null) {
        console.log('::notice::PR source repository is unavailable. Skipping Discord sync.');
        return false;
    }
    check(head.repo.id === sourceRepo.id, 'Wrong head repository');
    check(head.ref === run.head_branch, 'Wrong head branch');

    const moved = head.sha !== run.head_sha;
    if (run.pull_requests.length) {
        const linked = run.pull_requests.some(
            item => item.id === pr.id && item.number === pr.number && item.base.ref === pr.base.ref
        );
        check(linked, 'PR not associated with run');
    } else {
        // Fork runs may omit pull_requests. After a push, the old SHA cannot
        // distinguish PRs sharing a branch, so require a unique branch match.
        const source = encodeURIComponent(`${head.repo.owner.login}:${head.ref}`);
        const candidates = list<PullRequest>(request, `pulls?state=all&head=${source}&per_page=100`);
        const matches = candidates.filter(
            p => p.head.repo?.id === sourceRepo.id && p.head.ref === head.ref && (moved || p.head.sha === head.sha)
        );
        check(matches.length === 1 && matches[0]?.id === pr.id, 'Missing or ambiguous fork association');
    }

    if (!moved) return true;

    // A push can land while verification is queued. Only accept the original
    // commit if GitHub still lists it on this PR. Never trust branch identity alone.
    const commits = list<{ sha: string }>(request, `pulls/${pr.number}/commits?per_page=100`);
    if (commits.some(commit => commit.sha === run.head_sha)) return true;

    // Without a GitHub link, a missing commit could indicate a spoofed PR number.
    check(run.pull_requests.length > 0, 'Run commit not associated with fork PR');
    console.log('::notice::Cannot verify the previous commit on this PR. Use manual backfill to sync it.');
    return false;
}

function verifyActivity(run: Run, pr: PullRequest, hint: Hint, request: Request) {
    // Compare with run creation, since approval and queue delays can be much longer.
    const recent = (timestamp: string) => {
        const age = Date.parse(run.created_at) - Date.parse(timestamp);
        return age >= 0 && age <= 120_000;
    };
    if (hint.action === 'opened') {
        check(pr.user.id === run.actor.id && recent(pr.created_at), 'Unverified open');
        return;
    }

    const events = list<Activity>(request, `issues/${pr.number}/events?per_page=100`);
    const matched = events.some(item => {
        if (item.actor?.id !== run.actor.id || !recent(item.created_at)) return false;
        if (hint.action === 'closed' && pr.merged && item.event === 'merged') return true;
        return item.event === hint.action && (hint.label === null || item.label?.name === hint.label);
    });
    check(matched, 'No matching GitHub activity');
}

export function verifyEvent(trigger: string, event: Event, request: Request = github): string | undefined {
    let hint: Hint | undefined;
    const { workflow_run: run, inputs, repository } = event;
    if (trigger === 'workflow_dispatch') {
        check(inputs && !run && /^[1-9][0-9]{0,14}$/.test(inputs.pr_number), 'Invalid PR number');
        check(actions.includes(inputs.action), 'Invalid action');
        hint = { number: Number(inputs.pr_number), action: inputs.action, label: inputs.label_name ?? null };
    } else {
        check(trigger === 'workflow_run' && run && run.repository.id === repository.id, 'Wrong run repository');
        hint = download(run, request);
        if (!hint) return;
    }

    const pr: PullRequest = JSON.parse(request(`pulls/${hint.number}`).toString());
    check(pr.number === hint.number && pr.base.repo.id === repository.id, 'Wrong PR');
    if (pr.user.login === 'dependabot[bot]') return;
    if (run) {
        if (!verifySource(run, pr, request)) return;
        verifyActivity(run, pr, hint, request);
    }

    // Only canonical values cross into the job with write access.
    const label = hint.label?.toLowerCase();
    const safeLabel = label === 'blocked' || label === 'stale' ? label : '';
    if ((hint.action === 'labeled' || hint.action === 'unlabeled') && !safeLabel) return;
    return `number=${pr.number}\naction=${hint.action}\nlabel=${safeLabel}\n`;
}

if (import.meta.main) {
    const { GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, GITHUB_OUTPUT } = process.env;
    try {
        check(GITHUB_EVENT_NAME && GITHUB_EVENT_PATH && GITHUB_OUTPUT, 'Missing GitHub Actions environment');
        const output = verifyEvent(GITHUB_EVENT_NAME, JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8')));
        if (output) appendFileSync(GITHUB_OUTPUT, output);
    } catch (error) {
        // Never echo untrusted JSON, ZIP contents or subprocess output into Actions logs.
        if (error instanceof VerificationError) {
            console.error(error.message);
        } else {
            console.error('Could not read the Discord event or GitHub API response.');
        }
        process.exitCode = 1;
    }
}
