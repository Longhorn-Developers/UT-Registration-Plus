// Scheduled jobs only run this file from the trusted default branch.
import { appendFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

type Pull = {
    number: number;
    user: { login: string } | null;
    state: 'open' | 'closed';
    closed_at: string | null;
    updated_at: string;
};
type Detail = Pull & { merged: boolean; labels: { name: string }[]; html_url: string };
type Comment = { user: { login: string } | null; body: string };
type Request = (url: string, init: RequestInit) => Promise<Response>;

const windowMs = 72 * 60 * 60 * 1000;
class ArchivedThreadError extends Error {}

export function client(
    repo: string,
    token: string,
    webhook: string,
    request: Request = fetch,
    wait: (ms: number) => Promise<void> = sleep
) {
    async function send(url: string, init: RequestInit) {
        for (let attempt = 0; ; attempt++) {
            let response: Response | undefined;
            try {
                response = await request(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
            } catch {
                // Fetch exceptions can contain the secret webhook URL.
                if (attempt >= 3) throw new Error('Network request failed');
            }
            if (response?.ok || response?.status === 404) return response;

            const status = response?.status ?? 0;
            if (response && init.method === 'PATCH' && (status === 400 || status === 403)) {
                const error = await response.json().catch(() => null);
                if (error?.code === 50083) throw new ArchivedThreadError('Discord thread is archived');
            }
            // A timeout or server error may follow a successful POST. Never replay an ambiguous reply.
            if (init.method === 'POST' && status !== 429) throw new Error('Could not reopen Discord thread');
            const retryAfter = response?.headers.get('retry-after');
            const limited = status === 429 || (status === 403 && Boolean(retryAfter));
            if (attempt >= 3 || (status && status < 500 && !limited && status !== 408)) {
                throw new Error(`API request failed (HTTP ${status})`);
            }
            const seconds =
                limited && !retryAfter ? (await response?.json().catch(() => null))?.retry_after : retryAfter;
            const delay = Math.max(1000 * 2 ** attempt, Number(seconds ?? 0) * 1000);
            if (!Number.isFinite(delay) || delay > 60000) throw new Error('Retry deferred to next run');
            await wait(delay);
        }
    }

    async function github<T>(path: string): Promise<T> {
        const response = await send(`https://api.github.com/repos/${repo}/${path}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error('GitHub resource missing');
        return response.json();
    }

    async function* pages<T>(path: string) {
        for (let page = 1; ; page++) {
            const items = await github<T[]>(`${path}per_page=100&page=${page}`);
            yield* items;
            if (items.length < 100) return;
        }
    }

    async function discover(now = Date.now()) {
        const numbers = new Set<number>();
        for (const state of ['open', 'closed']) {
            // Updated order lets us stop early, but only closed_at determines eligibility.
            for await (const pr of pages<Pull>(`pulls?state=${state}&sort=updated&direction=desc&`)) {
                if (state === 'closed' && Date.parse(pr.updated_at) < now - windowMs) break;
                if (eligible(pr, now)) numbers.add(pr.number);
            }
        }
        return [...numbers];
    }

    async function marker(number: number) {
        let pending = false;
        for await (const comment of pages<Comment>(`issues/${number}/comments?`)) {
            if (comment.user?.login !== 'github-actions[bot]') continue;
            if (comment.body.startsWith('<!-- discord-pr-sync:pending -->')) pending = true;
            const match = /^<!-- discord-pr-sync:(\d+):(\d+) -->(?:\r?\n|$)/.exec(comment.body);
            if (match) return { thread: match[1], message: match[2] };
        }
        return pending ? 'pending' : undefined;
    }

    async function reconcile(number: number, now = Date.now()) {
        const pr = await github<Detail>(`pulls/${number}`);
        if (!eligible(pr, now)) return 'skipped';
        const ids = await marker(number);
        if (!ids) return pr.state === 'open' ? 'missing-open' : 'missing-marker';
        if (ids === 'pending') return 'pending';

        const url = `${webhook}/messages/${ids.message}?thread_id=${ids.thread}`;
        const response = await send(url, {});
        if (response.ok) {
            const { content }: { content: string } = await response.json();
            // Keep the original author line and verify the marker points to this PR.
            const lines = content.split('\n');
            if (lines.at(-1) !== pr.html_url || !lines.at(-2)?.startsWith('Status: ')) {
                throw new Error('Unexpected Discord message format or PR link');
            }
            const status = statusLine(pr);
            if (lines.at(-2) === status) return 'skipped';
            lines[lines.length - 2] = status;
            const update = {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: lines.join('\n'), allowed_mentions: { parse: [] } }),
            };
            let edit: Response;
            try {
                edit = await send(url, update);
            } catch (error) {
                if (!(error instanceof ArchivedThreadError)) throw error;
                const reply = await send(`${webhook}?thread_id=${ids.thread}&wait=true`, {
                    method: 'POST',
                    headers: update.headers,
                    body: JSON.stringify({
                        content: 'Refreshing PR status from GitHub.',
                        allowed_mentions: { parse: [] },
                    }),
                });
                if (!reply.ok) throw new Error('Could not reopen Discord thread');
                edit = await send(url, update);
            }
            if (edit.ok) return 'corrected';
        }
        console.warn(`::warning::Discord message missing for PR #${number}`);
        return 'skipped';
    }

    return { discover, reconcile };
}

function eligible(pr: Pull, now: number) {
    return (
        pr.user?.login !== 'dependabot[bot]' &&
        (pr.state === 'open' || (pr.closed_at !== null && Date.parse(pr.closed_at) >= now - windowMs))
    );
}

// Match load_pr in discord-pr-webhook.yml, including label order.
function statusLine(pr: Detail) {
    if (pr.merged) return 'Status: MERGED';
    if (pr.state === 'closed') return 'Status: CLOSED';
    const labels = pr.labels.map(label => label.name.toLowerCase());
    return `Status: OPEN${labels.includes('blocked') ? ' (blocked)' : ''}${labels.includes('stale') ? ' (stale)' : ''}`;
}

if (import.meta.main) {
    const { GITHUB_REPOSITORY, GH_TOKEN, GITHUB_OUTPUT, WEBHOOK_URL, PR_NUMBER } = process.env;
    if (!GITHUB_REPOSITORY || !GH_TOKEN || !GITHUB_OUTPUT) throw new Error('Missing Actions environment');
    const api = client(GITHUB_REPOSITORY, GH_TOKEN, WEBHOOK_URL ?? '');
    if (process.argv[2] === 'discover') {
        const numbers = await api.discover();
        appendFileSync(GITHUB_OUTPUT, `numbers=${JSON.stringify(numbers)}\n`);
    } else if (process.argv[2] === 'reconcile' && PR_NUMBER && /^\d+$/.test(PR_NUMBER) && WEBHOOK_URL) {
        writeFileSync('result.txt', await api.reconcile(Number(PR_NUMBER)));
    } else {
        throw new Error('Missing reconciliation configuration');
    }
}
