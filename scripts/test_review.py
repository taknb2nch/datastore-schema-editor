import json
import unittest
from contextlib import redirect_stdout
from io import StringIO
from subprocess import CompletedProcess
from unittest.mock import patch

import review


class ReviewTest(unittest.TestCase):
    def test_scope(self):
        plan = "### Phase 0 — start\n### Phase 10 — skip\n### Phase 1 — end\n## next"
        data = ["", "head", "base", "diff", "spec\n## 3. YAML", plan,
                "## Claude Code によるレビュー\nrules\n## extra"]

        for number, title in [(0, "start"), (1, "end")]:
            with patch("review.git", side_effect=data + [f"phase/{number}-test"]):
                payload = review.review_input().decode()

            self.assertIn(title, payload)
            self.assertIn("rules", payload)
            self.assertEqual("## 3. YAML" in payload, number != 0)
            self.assertNotRegex(payload, "skip|next|extra")

        data[3] = "diff --git a/.env b/.env"

        with patch("review.git", side_effect=data + ["phase/0-test"]), self.assertRaises(SystemExit):
            review.review_input()

    def test_invalid_branch(self):
        for branch in ["main", "phase/", "phase/0"]:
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
