import os
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from uuid import uuid4

import psycopg
from cryptography.fernet import Fernet, InvalidToken
from psycopg.conninfo import make_conninfo

from api import migrate
from backup import backup, restore
from maintenance import cycle, run_once, before_upgrade


class BackupTest(unittest.TestCase):
    def test_before_upgrade(self):
        url=os.environ["ZX_TEST_DATABASE_URL"]
        self.assertNotEqual(url,os.getenv("ZX_DATABASE_URL"))
        schema="upgrade_"+uuid4().hex
        isolated=make_conninfo(url,options="-c search_path="+schema)
        with tempfile.TemporaryDirectory() as tmp, psycopg.connect(url,autocommit=True) as admin:
            admin.execute("CREATE SCHEMA "+schema)
            try:
                root=Path(tmp)
                key=Fernet.generate_key()
                self.assertIsNone(before_upgrade(isolated,root,key))
                migrate(isolated)
                with psycopg.connect(isolated) as db:
                    db.execute("INSERT INTO zx_accounts(id,name,password_hash) VALUES (%s,'test','fixture')",(uuid4(),))
                path=before_upgrade(isolated,root,key)
                self.assertTrue(path.is_file())
                with patch("maintenance.restore",side_effect=ValueError("invalid")):
                    with self.assertRaises(ValueError):
                        before_upgrade(isolated,root,key)
                self.assertEqual(list(root.glob("*.zxb")),[path])
                with psycopg.connect(isolated) as db:
                    db.execute("DROP TABLE zx_plans")
                with self.assertRaises(RuntimeError):
                    before_upgrade(isolated,root,key)
            finally:
                admin.execute("DROP SCHEMA "+schema+" CASCADE")

    def test_failed_cycle_preserves_previous_backup(self):
        url = os.environ["ZX_TEST_DATABASE_URL"]
        self.assertNotEqual(url, os.getenv("ZX_DATABASE_URL"))
        migrate(url)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            key = folder/"key"
            key.write_bytes(Fernet.generate_key())
            marker = folder/"health"
            self.assertEqual(run_once(url,folder,key,marker),86400)
            old, = folder.glob("*.zxb")
            before = old.read_bytes()
            for failure in (patch("backup.os.fsync",side_effect=OSError(28,"disk full")),
                            patch("maintenance.restore",side_effect=ValueError("invalid"))):
                with failure:
                    self.assertEqual(run_once(url,folder,key,marker),600)
                self.assertFalse(marker.exists())
                self.assertEqual(list(folder.glob("*.zxb")),[old])
                self.assertFalse(list(folder.glob("*.partial")))
                self.assertFalse(list(folder.glob(".zx-stage-*")))
                self.assertTrue(old.read_bytes()==before)
            self.assertEqual(run_once(url,folder,key,marker),86400)
            self.assertTrue(marker.exists())
            self.assertEqual(len(list(folder.glob("*.zxb"))),2)

    def test_recovery(self):
        url = os.environ["ZX_TEST_DATABASE_URL"]
        self.assertNotEqual(url, os.environ.get("ZX_DATABASE_URL"))
        def separate():
            name = "fixture_" + uuid4().hex
            with psycopg.connect(url) as db:
                db.execute("CREATE SCHEMA "+name)
            new = make_conninfo(url, options="-c search_path="+name)
            migrate(new)
            return new
        a,b = separate(),separate()
        user = uuid4()
        with psycopg.connect(a) as db:
            db.execute("INSERT INTO zx_accounts(id,name,password_hash,revision) VALUES (%s,'synthetic','fixture',1)",(user,))
            db.execute("INSERT INTO zx_plans(account_id,plan_id,revision,payload) VALUES (%s,%s,1,'{}')",(user,uuid4()))
            db.execute("INSERT INTO zx_sessions VALUES ('test',%s,now())",(user,))
        key = Fernet.generate_key()
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"fixture.zxb"
            self.assertTrue(cycle(a,Path(tmp),key).is_file())
            self.assertFalse(list(Path(tmp).glob("*.partial")))
            backup(a,path,key)
            restore(a,path,key,rehearsal=True)
            with psycopg.connect(a) as db:
                self.assertIsNone(db.execute("SELECT generation FROM zx_accounts").fetchone()[0])
            self.assertNotIn(b"synthetic",path.read_bytes())
            with self.assertRaises(FileExistsError):
                backup(a,path,key)
            with self.assertRaises(InvalidToken):
                restore(b,path,Fernet.generate_key())
            restore(b,path,key)
            with self.assertRaises(ValueError):
                restore(b,path,key)
        with psycopg.connect(b) as db:
            self.assertEqual(db.execute("SELECT id FROM zx_accounts WHERE generation IS NOT NULL").fetchone()[0],user)
            self.assertEqual(db.execute("SELECT account_id FROM zx_plans").fetchone()[0],user)
            self.assertIsNone(db.execute("SELECT 1 FROM zx_sessions").fetchone())
