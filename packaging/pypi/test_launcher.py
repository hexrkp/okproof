import io
import os
import sys
import unittest
from contextlib import redirect_stderr
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import okproof  # noqa: E402


class LauncherTest(unittest.TestCase):
    def test_runs_the_npm_package_of_the_same_version(self):
        cmd = okproof.build_command("/usr/bin/npx", ["check", "--json"])
        self.assertEqual(cmd, ["/usr/bin/npx", "--yes", "okproof@" + okproof.__version__, "check", "--json"])

    def test_arguments_are_passed_through_untouched(self):
        args = ["gate", "--results", "a b.xml", "--base", "origin/main"]
        self.assertEqual(okproof.build_command("npx", args)[3:], args)

    def test_without_node_it_says_so_and_exits_127(self):
        err = io.StringIO()
        with mock.patch.object(okproof, "find_npx", return_value=None), redirect_stderr(err):
            self.assertEqual(okproof.main(["check"]), 127)
        self.assertIn("Node.js 20", err.getvalue())

    def test_exit_status_is_the_npm_packages(self):
        with mock.patch.object(okproof, "find_npx", return_value="npx"), mock.patch("subprocess.call", return_value=3) as call:
            self.assertEqual(okproof.main(["gate"]), 3)
        call.assert_called_once_with(["npx", "--yes", "okproof@" + okproof.__version__, "gate"])

    def test_version_matches_package_json(self):
        import json

        root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        with open(os.path.join(root, "package.json"), encoding="utf8") as f:
            self.assertEqual(okproof.__version__, json.load(f)["version"])


if __name__ == "__main__":
    unittest.main()
