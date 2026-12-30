import os
import socket
import sys
import tempfile
import threading
import time
import uvicorn
import unittest
from pathlib import Path
from unittest.mock import patch

from replicate import replicate
from api import create_app, migrate

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from deploy import probe, rollout, configure_stage, preflight
from check_compose import verify_images


class DeploymentTest(unittest.TestCase):
    def test_missing_settings_are_reported_together(self):
        with patch.dict(os.environ,{},clear=True), self.assertRaises(SystemExit) as failure:
            preflight(False)
        for name in ("ZX_SECRET_DIR","ZX_BACKUP_DIR","ZX_SMTP_HOST","ZX_SMTP_USER"):
            self.assertIn(name,str(failure.exception))

    def test_invalid_settings_do_not_leak_or_change_secrets(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ,
                ZX_STAGE_DIR=str(Path(temp)/"stage")):
            configure_stage(True)
            self.assertEqual(preflight(True),Path(os.environ["ZX_BACKUP_DIR"]))
            keys=Path(os.environ["ZX_SECRET_DIR"])
            (keys/"backup_key").write_bytes(b"private-fixture")
            (keys/"smtp_password").unlink()
            (keys/"db_password").write_bytes((keys/"admin_password").read_bytes())
            with self.assertRaises(SystemExit) as failure:
                preflight(False)
            message=str(failure.exception)
            for problem in ("预发布","backup_key","smtp_password","密码不能相同"):
                self.assertIn(problem,message)
            self.assertNotIn("private-fixture",message)
            self.assertEqual((keys/"backup_key").read_bytes(),b"private-fixture")

    def test_stage_isolation(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ,
                ZX_STAGE_DIR=str(Path(temp)/"stage"),ZX_SMTP_HOST="real.invalid",
                ZX_SECRET_DIR="production",ZX_BACKUP_DIR="production"):
            configure_stage(True)
            keys=Path(os.environ["ZX_SECRET_DIR"])
            self.assertEqual(keys.parent,Path(temp).resolve()/"stage")
            self.assertEqual(os.environ["ZX_SMTP_HOST"],"127.0.0.1")
            self.assertNotEqual(os.environ["ZX_BACKUP_DIR"],"production")
            original=(keys/"backup_key").read_bytes()
            with self.assertRaises(FileExistsError):
                configure_stage(True)
            configure_stage(False)
            self.assertEqual(original,(keys/"backup_key").read_bytes())
            (keys/"db_password").unlink()
            with self.assertRaises(SystemExit):
                configure_stage(False)
    def test_shared_image(self):
        services={"api":{"image":"sample-api","build":{"context":"."}},
                  "backup":{"image":"sample-api","pull_policy":"never"}}
        verify_images(services)
        for change in ({"image":"stale"},{"pull_policy":"always"},{"build":{"context":"."}}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify_images({**services,"backup":{**services["backup"],**change}})

    def test_snapshot_failure_blocks_replacement(self):
        calls=[]
        def compose(*args):
            calls.append(args)
            if args[-1]=="snapshot":
                raise OSError("disk full")
        with self.assertRaises(OSError):
            rollout(compose)
        self.assertEqual([args[0] for args in calls],["build","up","run"])
        self.assertEqual(calls[0],("build","api"))
        self.assertIn("--no-recreate",calls[1])
        self.assertEqual(calls[1][-1],"db")

    def test_production_probe(self):
        url=os.environ["ZX_TEST_DATABASE_URL"]
        self.assertNotEqual(url,os.getenv("ZX_DATABASE_URL"))
        migrate(url)
        with patch.dict(os.environ,ZX_ENV="production"):
            app=create_app(url,sender=lambda *_:None)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            base="http://127.0.0.1:"+str(sock.getsockname()[1])
            server=uvicorn.Server(uvicorn.Config(app,log_level="error",ws="none"))
            thread=threading.Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
            thread.start()
            try:
                for _ in range(100):
                    if server.started:
                        break
                    time.sleep(.05)
                self.assertTrue(server.started)
                probe(base)
                app.version="2.1.4"
                with self.assertRaisesRegex(RuntimeError,"/version"):
                    probe(base)
            finally:
                server.should_exit=True
                thread.join(5)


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
