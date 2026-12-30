import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from replicate import replicate


class ReplicaTest(unittest.TestCase):
    def test_copy_and_retry(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            destination = root/"other"
            destination.mkdir()
            source = root/"zx-sample.zxb"
            source.write_bytes(b"synthetic")
            with patch("replicate.os.fsync",side_effect=OSError("full")):
                with self.assertRaises(OSError):
                    replicate(source,destination)
            self.assertEqual(list(destination.iterdir()),[])
            target = replicate(source,destination)
            self.assertEqual(replicate(source,destination),target)
            target.write_bytes(b"previous")
            with self.assertRaises(ValueError):
                replicate(source,destination)
            self.assertEqual(target.read_bytes(),b"previous")

    def test_invalid_destinations(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root/"zx-sample.zxb"
            source.write_bytes(b"fixture")
            for folder in (root,root/"missing"):
                with self.assertRaises(ValueError):
                    replicate(source,folder)
            with self.assertRaises(ValueError):
                replicate(root/"backup_key",root.parent)
