import json
import unittest
from contextlib import redirect_stdout
from io import StringIO
from subprocess import CompletedProcess
from unittest.mock import patch

import review


class ReviewTest(unittest.TestCase):
    def test_scope(self):
        plan = "### Phase 0 — start\n### Phase 10 — skip\n### Phase 5.5 — sidebar\n### Phase 1 — end\n## next"
        data = ["", "head", "base", "diff", "spec\n## 3. YAML", plan,
                "## Claude Code によるレビュー\nrules\n## extra"]

        for number, title in [(0, "start"), (1, "end"), ("5.5", "sidebar")]:
            with patch("review.git", side_effect=data + [f"phase/{number}-test"]):
                payload = review.review_input().decode()

            self.assertIn(title, payload)
            self.assertIn("rules", payload)
            self.assertEqual("## 3. YAML" in payload, number != 0)
            self.assertNotRegex(payload, "skip|next|extra")

        for secret in [
            'diff --git "a/日本語/.env" "b/日本語/.env"', "AIza" + "X" * 35,
            "diff --git a/key.pem b/key.pem", "diff --git a/.env b/.env",
            "diff --git a/credentials.json b/credentials.json", "AKIA" + "X" * 16,
            "-----BEGIN " + "PRIVATE KEY-----", '"type"' + ': "service_account"',
        ]:
            data[3] = secret

            with patch("review.git", side_effect=data + ["phase/0-test"]), self.assertRaisesRegex(SystemExit, "秘密情報"):
                review.review_input()

        data[3] = "diff --git a/environment.go b/environment.go"

        with patch("review.git", side_effect=data + ["phase/0-test"]):
            self.assertIn(b"environment.go", review.review_input())

        with patch("review.git", side_effect=data + ["phase/2-test"]), self.assertRaisesRegex(SystemExit, "PLAN"):
            review.review_input()

        data[4] = "missing"

        with patch("review.git", side_effect=data + ["phase/0-test"]), self.assertRaisesRegex(SystemExit, "見出し"):
            review.review_input()

    def test_invalid_branch(self):
        for branch in ["main", "phase/", "phase/0", "phase/5x5-test"]:
            with patch("review.git", return_value=branch), self.assertRaises(SystemExit):
                review.git_phase()

    def test_result(self):
        init = dict(type="system", subtype="init", tools=[], mcp_servers=[], permissionMode="dontAsk")
        result = dict(type="result", subtype="success", result="ok", is_error=False)

        def check(events, code=0):
            output = "\n".join(map(json.dumps, events)).encode()

            with redirect_stdout(StringIO()):
                review.check_result(CompletedProcess([], code, output))

        check([init, result])

        for events in [
            [result], [init], [init, {}], [dict(init, tools=["Read"]), result],
            [dict(init, mcp_servers=["server"]), result], [dict(init, permissionMode="plan"), result],
            [init, dict(result, is_error=True)], [init, dict(result, result=" ")],
        ]:
            with self.subTest(events=events), self.assertRaises(SystemExit):
                check(events)

        with self.assertRaises(SystemExit):
            check([init, result], 1)

    @patch("review.review")
    @patch("review.review_input", return_value=b"input")
    @patch("sys.argv", ["review.py"])
    def test_digest(self, source, send):
        for env in [{}, {"REVIEW_SHA256": "old"}]:
            with patch.dict("os.environ", env, clear=True), self.assertRaises(SystemExit):
                review.main()

        send.assert_not_called()

        with patch.dict("os.environ", REVIEW_SHA256=review.hashlib.sha256(b"input").hexdigest()):
            review.main()

        send.assert_called_once_with(b"input")

    @patch.dict("os.environ", {}, clear=True)
    @patch("review.subprocess.run")
    @patch("review.subprocess.check_output", return_value=b"unknown")
    @patch("review.check_result")
    def test_cli(self, check, version, run):
        with redirect_stdout(StringIO()), self.assertRaises(SystemExit):
            review.review(b"input")

        with patch.dict("os.environ", ANTHROPIC_BASE_URL="test"), self.assertRaisesRegex(SystemExit, "送信先"):
            review.review(b"input")

        run.assert_not_called()
        version.return_value = b"2.1.353 (Claude Code)"
        run.return_value.returncode = 1

        with redirect_stdout(StringIO()), self.assertRaises(SystemExit):
            review.review(b"input")

        run.assert_called_once()
        self.assertEqual(run.call_args.args[0][-2:], ["auth", "status"])
        run.return_value.returncode = 0

        with redirect_stdout(StringIO()):
            review.review(b"input")

        command = run.call_args.args[0]
        self.assertEqual(command[:8], [
            "claude", "--print", "--safe-mode", "--tools", "", "--strict-mcp-config",
            "--permission-mode", "dontAsk",
        ])
        self.assertEqual(run.call_args.kwargs["input"], b"input")
        self.assertEqual(command[8:13], [
            "--no-session-persistence", "--output-format", "stream-json", "--verbose", "--system-prompt",
        ])
        self.assertEqual(run.call_args.kwargs["timeout"], 600)
        check.assert_called_once()

    @patch.dict("os.environ", GIT_LITERAL_PATHSPECS="1")
    @patch("review.subprocess.check_output", return_value=b"")
    def test_empty_diff(self, git):
        with self.assertRaisesRegex(SystemExit, "コミット済み"):
            review.review_input()

        self.assertIn(":(top,exclude)docs/sample", git.call_args.args[0])
        self.assertNotIn("GIT_LITERAL_PATHSPECS", git.call_args.kwargs["env"])
