# Discord PR synchronization

The PR workflow uploads only the PR number, action and optional label for one day.
The receiver reads the triggering attempt's ZIP in memory. Its read-only job runs
the verifier from the default branch. Only the final job can comment or use the
Discord webhook. It serializes updates by PR number and reads current state again.

## Recovery

Use **Actions → Sync PR to Discord Forum (Webhook) → Run workflow** on the
default branch. Choose `opened` and enter the PR number. This creates a missing
thread or refreshes the existing post. Other actions simulate a status reply
attributed to the dispatcher. Replaying a status event can repeat its reply.

- [Merge conflicts can suppress PR runs and forks may need approval](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request).
  Resolve conflicts or review and approve the fork run. Backfill missed updates.
- The verifier rejects changed heads, ambiguous fork matches and activity without
  matching GitHub evidence in the 120 seconds before run creation. GitHub does
  not supply the original action in workflow_run. The time check correlates
  activity, so it cannot distinguish identical events within that window.
  Check the PR history before backfilling. Expired artifacts require a fresh run.
- If Discord accepted a post but the bot comment failed, check Discord before
  retrying. A missing marker can lead to another thread. Recover the original
  IDs from the run or remove the orphaned thread before backfilling.

## Post-merge checks

- [ ] Open a same-repository PR. Confirm both runs succeed, one tagged forum
      thread appears and the bot's GitHub comment links to that thread.
- [ ] Open a fork PR and approve if required. Confirm the same result even
      with an empty run PR list. Check that Dependabot PRs produce no posts.
- [ ] Rerun the capture job and dispatch `opened` for the same PR concurrently.
      Expect one thread and one marker comment. A user-authored marker is ignored.
- [ ] Add and remove blocked and stale. Check the original message and replies.
      Close, reopen and merge. Verify CLOSED, OPEN and MERGED and the actor.
- [ ] Run `python3 -B -m unittest discover -s .github/scripts` on the merged
      revision. Confirm malformed ZIP entries, forged hints and ambiguous forks
      fail verification. For a controlled invalid artifact test, confirm that
      the write job is skipped and neither service receives a write.
- [ ] Dispatch `opened` on an unsynced PR, then repeat. Check one working link,
      current status and no duplicate. Invalid PR numbers must fail before sync.
