"""Run with python3 -m unittest discover -s .github/scripts."""

import io
import json
import os
import tempfile
from pathlib import Path
import unittest
import zipfile
from unittest.mock import patch

import verify_discord_pr as verify


def archive(hint, name="event.json"):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as output:
        output.writestr(name, json.dumps(hint))
    return data.getvalue()


class DiscordVerification(unittest.TestCase):
    def setUp(self):
        self.pr = {
            "id": 44, "number": 12, "base": {"ref": "main"},
            "head": {"repo": {"id": 3, "owner": {"login": "dev"}},
                     "ref": "feature/test", "sha": "abc"},
            "user": {"id": 5}, "created_at": "2026-12-01T12:00:00Z", "merged": False,
        }
        self.run = {
            "head_branch": "feature/test", "head_sha": "abc", "head_repository": {"id": 3},
            "pull_requests": [self.pr], "actor": {"id": 5}, "created_at": "2026-12-01T12:00:05Z",
        }

    def test_strict_artifact(self):
        hint = {"number": 12, "action": "opened", "label": None}
        self.assertEqual(verify.read_hint(archive(hint)), (12, "opened", None))
        for data in [archive(hint, "../event.json"), archive({}), archive("x" * 5000),
                     archive(dict(hint, number=True)), archive(dict(hint, number="12\naction=closed")),
                     archive(dict(hint, action="push")), archive(dict(hint, actor="admin"))]:
            with self.assertRaises(ValueError):
                verify.read_hint(data)

    def test_run_association(self):
        verify.verify_source(self.run, self.pr)
        for change in [{"head_branch": "other"}, {"head_sha": "old"},
                       {"head_repository": {"id": 7}}, {"pull_requests": [{"id": 8}]}]:
            with self.assertRaises(ValueError):
                verify.verify_source(self.run | change, self.pr)

    @patch.object(verify, "api")
    def test_fork_without_pull_requests(self, api):
        self.run["pull_requests"] = []
        api.return_value = [self.pr]
        verify.verify_source(self.run, self.pr)
        api.assert_called_once_with("pulls?state=all&head=dev%3Afeature%2Ftest&per_page=100",
                                    paginate=True)
        for candidates in [[], [self.pr, dict(self.pr, id=99)]]:
            api.return_value = candidates
            with self.assertRaises(ValueError):
                verify.verify_source(self.run, self.pr)

    @patch.object(verify, "api")
    def test_activity_must_match_actor_time_and_label(self, api):
        verify.verify_activity(self.run, self.pr, "opened", None)
        event = {"event": "labeled", "actor": {"id": 5}, "label": {"name": "blocked"},
                 "created_at": self.pr["created_at"]}
        api.return_value = [event]
        verify.verify_activity(self.run, self.pr, "labeled", "blocked")
        for change in [{"actor": {"id": 9}}, {"event": "unlabeled"},
                       {"label": {"name": "stale"}}, {"created_at": "2026-12-01T10:00:00Z"}]:
            api.return_value = [event | change]
            with self.assertRaises(ValueError):
                verify.verify_activity(self.run, self.pr, "labeled", "blocked")

    @patch.object(verify, "api")
    def test_dispatch_and_dependabot(self, api):
        repo = {"id": 1}
        self.pr["base"]["repo"] = repo
        api.return_value = self.pr
        inputs = {"pr_number": "12", "action": "opened", "label_name": "x\nnumber=42"}
        with tempfile.TemporaryDirectory() as temp:
            event = Path(temp) / "event"
            output = Path(temp) / "output"
            event.write_text(json.dumps({"repository": repo, "inputs": inputs}))
            with patch.dict(os.environ, GITHUB_EVENT_PATH=str(event), GITHUB_OUTPUT=str(output),
                            GITHUB_EVENT_NAME="workflow_dispatch"):
                self.pr["user"]["login"] = "dependabot[bot]"
                verify.main()
                self.assertFalse(output.exists())
                self.pr["user"]["login"] = "dev"
                verify.main()
                self.assertEqual(output.read_text(), "number=12\naction=opened\nlabel=\n")
                inputs["pr_number"] = "12; echo bad"
                event.write_text(json.dumps({"repository": repo, "inputs": inputs}))
                with self.assertRaises(ValueError):
                    verify.main()

    @patch.dict(os.environ, GITHUB_REPOSITORY="org/repo")
    @patch.object(verify.subprocess, "check_output")
    def test_download_is_bound_to_run_and_attempt(self, command):
        artifact = {"name": "discord-pr-2", "id": 7, "expired": False, "size_in_bytes": 160}
        command.side_effect = [json.dumps({"total_count": 1, "artifacts": [artifact]}),
                               archive({"number": 12, "action": "closed", "label": None})]
        self.assertEqual(verify.download({"id": 99, "run_attempt": 2}), (12, "closed", None))
        paths = [call.args[0][2] for call in command.call_args_list]
        self.assertEqual(paths, ["repos/org/repo/actions/runs/99/artifacts?name=discord-pr-2",
                                 "repos/org/repo/actions/artifacts/7/zip"])
