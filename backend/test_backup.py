import os
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

import psycopg
from cryptography.fernet import Fernet, InvalidToken
from psycopg.conninfo import make_conninfo

from api import migrate
from backup import backup, restore
from maintenance import cycle


class BackupTest(unittest.TestCase):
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
