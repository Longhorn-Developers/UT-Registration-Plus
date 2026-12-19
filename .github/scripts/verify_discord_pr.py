"""Verify Discord PR hints on a read-only runner before granting webhook access."""

import io
import json
import os
import re
import subprocess
import zipfile
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

ACTIONS = {"opened", "closed", "reopened", "labeled", "unlabeled"}
LABEL_ACTIONS = {"labeled", "unlabeled"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def api(path, *, paginate=False):
    args = ["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}"]
    if paginate:
        args.extend(["--paginate", "--slurp"])
    result = json.loads(subprocess.check_output(args))
    return [item for page in result for item in page] if paginate else result


def read_hint(data):
    # Never extract an untrusted ZIP into the workspace or runner directories.
    require(len(data) <= 65536, "Oversized artifact")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        require(archive.namelist() == ["event.json"], "Unexpected artifact entries")
        info = archive.getinfo("event.json")
        require(info.file_size <= 4096 and info.compress_type in
                (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED), "Invalid event file")
        hint = json.loads(archive.read(info))
    require(isinstance(hint, dict) and set(hint) == {"number", "action", "label"},
            "Unexpected event schema")
    number, action, label = hint["number"], hint["action"], hint["label"]
    require(type(number) is int and 0 < number < 2**53, "Invalid PR number")
    require(action in ACTIONS, "Invalid action")
    if action in LABEL_ACTIONS:
        require(isinstance(label, str) and 0 < len(label) <= 50, "Invalid label")
    else:
        require(label is None, "Unexpected label")
    return number, action, label


def download(run):
    name = f"discord-pr-{run['run_attempt']}"
    result = api(f"actions/runs/{run['id']}/artifacts?name={name}")
    if result["total_count"] == 0:
        # A skipped capture job (Dependabot) can still conclude successfully.
        print("No event artifact. Skipping synchronization.")
        return None
    require(result["total_count"] == 1, "Ambiguous artifact")
    artifact = result["artifacts"][0]
    require(artifact["name"] == name and not artifact["expired"]
            and artifact["size_in_bytes"] <= 65536, "Invalid artifact")
    path = f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/artifacts/{artifact['id']}/zip"
    return read_hint(subprocess.check_output(["gh", "api", path]))


def verify_source(run, pr):
    head = pr["head"]
    require(head["repo"]["id"] == run["head_repository"]["id"]
            and head["ref"] == run["head_branch"] and head["sha"] == run["head_sha"],
            "Unrelated or outdated PR head")
    if run["pull_requests"]:
        require(any(item["id"] == pr["id"] and item["number"] == pr["number"]
                    and item["base"]["ref"] == pr["base"]["ref"]
                    for item in run["pull_requests"]), "PR not associated with run")
        return

    # Fork runs can omit pull_requests. Never guess between multiple PRs
    # from the same fork branch and commit, including already closed PRs.
    source = quote(f"{head['repo']['owner']['login']}:{head['ref']}", safe="")
    candidates = api(f"pulls?state=all&head={source}&per_page=100", paginate=True)
    matches = [p["id"] for p in candidates if p["head"]["repo"]
               and p["head"]["repo"]["id"] == head["repo"]["id"]
               and p["head"]["ref"] == head["ref"] and p["head"]["sha"] == head["sha"]]
    require(matches == [pr["id"]], "Missing or ambiguous fork association")


def verify_activity(run, pr, action, label):
    # workflow_run lacks the original activity type. Require a corresponding
    # GitHub event near run creation, independent of approval and queue delays.
    created = datetime.fromisoformat(run["created_at"])
    actor = run["actor"]["id"]

    def recent(timestamp):
        return 0 <= (created - datetime.fromisoformat(timestamp)).total_seconds() <= 120

    if action == "opened":
        require(pr["user"]["id"] == actor and recent(pr["created_at"]), "Unverified open")
        return

    events = api(f"issues/{pr['number']}/events?per_page=100", paginate=True)
    allowed = {action}
    if action == "closed" and pr["merged"]:
        allowed.add("merged")
    for event in events:
        if event["event"] not in allowed or (event.get("actor") or {}).get("id") != actor:
            continue
        if recent(event["created_at"]):
            if action not in LABEL_ACTIONS or event["label"]["name"] == label:
                return
    raise ValueError("No matching GitHub activity")


def main():
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    repo = event["repository"]
    run = event.get("workflow_run")
    if os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch":
        inputs = event["inputs"]
        require(re.fullmatch(r"[1-9][0-9]{0,14}", inputs["pr_number"]), "Invalid PR number")
        number, action, label = int(inputs["pr_number"]), inputs["action"], inputs.get("label_name")
        require(action in ACTIONS, "Invalid action")
    else:
        require(run["repository"]["id"] == repo["id"], "Wrong run repository")
        hint = download(run)
        if hint is None:
            return
        number, action, label = hint

    pr = api(f"pulls/{number}")
    require(pr["number"] == number and pr["base"]["repo"]["id"] == repo["id"], "Wrong PR")
    if pr["user"]["login"] == "dependabot[bot]":
        return
    if run:
        verify_source(run, pr)
        verify_activity(run, pr, action, label)

    # Only canonical values cross into the job with write access.
    label = (label or "").lower()
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"number={number}", file=output)
        print(f"action={action}", file=output)
        print(f"label={label if label in ('blocked', 'stale') else ''}", file=output)


if __name__ == "__main__":
    main()
