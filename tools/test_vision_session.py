"""Exercise the worker boundary without starting a local GPU model."""
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from job_runner import execute
from vision_session import VisionSources, Unavailable


class WorkerTests(unittest.TestCase):
    def test_formula_never_requests_a_model(self):
        task = {"xml": "<score-partwise><part id='P1'><measure number='1'>"
                       "<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>"
                       "</attributes><note><pitch><step>C</step><octave>4</octave></pitch>"
                       "<duration>4</duration><type>whole</type></note></measure></part></score-partwise>",
                "spec": {"op": "batch", "targets": [{"index": 0, "text": "1音目はファ♯", "kinds": ["音高"]}]}}
        with patch.object(VisionSources, "connect", side_effect=AssertionError("unexpected model")):
            result = execute(task, b"", threading.Event())
        self.assertFalse(result["holds"])

    def test_lazy_lease_shared_across_reads_and_closed_on_error(self):
        events = []
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ, KANADE_RUNTIME=str(Path(d)/"runtime.toml"),
                                                            KANADE_QWEN="auto", KANADE_QWEN_POLICY=""):
            (Path(d)/"runtime.toml").touch()
            (Path(d)/"policy.toml").touch()
            with patch("vision_session.runtime.load", return_value={"host":"127.0.0.1", "profiles":{"documents":{"ctx":65536}}, "args":[]}), \
                    patch("vision_session.runtime.resolve", return_value={"ctx":65536,"extra_args":[]}), \
                    patch("vision_session.runtime.props", return_value={"vision":True,"n_ctx":65536}), \
                    patch("vision_session.runtime.allowance", return_value={}), \
                    patch("vision_session.VisionLease") as lease:
                source = VisionSources(d, threading.Event(), events.append)
                lease.assert_not_called()
                self.assertIs(source.config()[0], source.config()[0])
                lease.return_value.acquire.assert_called_once()
                source.close()
                lease.return_value.close.assert_called_once()
                lease.return_value.acquire.side_effect = Unavailable("待機を取り消しました")
                failed = VisionSources(d, threading.Event(), events.append)
                self.assertIsNone(failed.config()[0])
                self.assertIsNone(failed.config()[0])
                failed.close()
                self.assertEqual(lease.return_value.acquire.call_count,2)
                self.assertEqual(events[-1],"待機を取り消しました")
                self.assertIn("65536",events[0])


if __name__ == "__main__":
    unittest.main()
