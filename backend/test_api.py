"""仅针对独立测试库；随机虚构账号，绝不清空现有表。"""
import os
import secrets
import unittest
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from fastapi.testclient import TestClient
from api import create_app, migrate


class SyncTest(unittest.TestCase):
    def test_quick_ai_requires_session_and_consent(self):
        path="/v1/quick-normalize"
        payload={"text":"明早读书","consent":True}
        with patch.dict(os.environ,ZX_QUICK_MODEL="fixture"), patch("api.httpx.post") as post:
            self.assertEqual(self.api.post(path,json=payload).status_code,401)
            self.assertEqual(self.api.post(path,json={**payload,"consent":False},headers=self.pc).status_code,422)
            post.assert_not_called()
            post.return_value.json.return_value={"response":"明天早上读书"}
            self.assertEqual(self.api.post(path,json=payload,headers=self.pc).json(),{"text":"明天早上读书"})
            self.assertNotIn(self.pc["Authorization"],str(post.call_args))
            post.return_value.json.return_value={}
            self.assertEqual(self.api.post(path,json=payload,headers=self.pc).status_code,503)

    @classmethod
    def setUpClass(cls):
        url = os.environ["ZX_TEST_DATABASE_URL"]
        if url == os.environ.get("ZX_DATABASE_URL"):
            raise RuntimeError("请使用独立测试库")
        migrate(url)
        migrate(url)
        cls.api = cls.enterClassContext(TestClient(create_app(url)))

    def test_pool_rollback(self):
        pool = self.api.app.state.pool
        with self.assertRaises(ValueError):
            with pool.connection() as db:
                db.execute("UPDATE zx_accounts SET revision=99 WHERE name=%s",(self.user["name"],))
                raise ValueError("rollback")
        self.assertEqual(self.put(self.pc,0,packet()).json()["revision"],1)
        self.assertLessEqual(pool.get_stats()["pool_size"],pool.max_size)

    def test_devices_and_account(self):
        phone=self.login(self.user)
        def devices(headers):
            return self.api.get("/v1/sessions",headers=headers).json()["items"]
        items=devices(self.pc)
        self.assertEqual(len(items),2)
        self.assertNotIn("digest",str(items))
        self.assertTrue(self.api.get("/v1/plans",headers=self.pc).json()["securityNotice"])
        other=dict(self.user,name=uuid4().hex)
        self.api.post("/v1/accounts",json=other).raise_for_status()
        outsider=self.login(other)
        path="/v1/sessions/"+next(d["id"] for d in items if not d["current"])
        self.assertEqual(self.api.delete(path,headers=outsider).status_code,404)
        self.assertEqual(self.api.delete(path,headers=self.pc).status_code,204)
        self.assertEqual(self.api.get("/v1/plans",headers=phone).status_code,401)
        self.put(self.pc,0,packet()).raise_for_status()
        data=self.api.get("/v1/account/export",headers=self.pc).json()
        self.assertEqual(len(data["records"]),1)
        self.assertNotIn("password",str(data))
        self.assertEqual(self.api.get("/v1/account/export",headers=outsider).json()["records"],[])
        new=uuid4().hex
        self.assertEqual(self.api.post("/v1/account/password",headers=self.pc,json={
            "password":self.user["password"],"new_password":new}).status_code,204)
        self.assertEqual(self.api.get("/v1/plans",headers=self.pc).status_code,401)
        self.assertEqual(self.api.post("/v1/sessions",json=self.user).status_code,401)
        current=self.login(dict(self.user,password=new))
        def erase(password,confirm):
            return self.api.request("DELETE","/v1/account",headers=current,json=dict(password=password,confirm=confirm))
        self.assertEqual(erase(new,"cancel").status_code,422)
        self.assertEqual(erase(uuid4().hex,"注销同步账号").status_code,401)
        self.assertEqual(len(self.changes(current)),1)
        self.assertEqual(erase(new,"注销同步账号").status_code,204)
        self.assertEqual(self.api.get("/v1/plans",headers=current).status_code,401)
        self.assertEqual(self.api.post("/v1/sessions",json=dict(self.user,password=new)).status_code,401)
        self.assertEqual(len(devices(outsider)),1)

    def test_restart_during_write(self):
        # 保持业务写事务打开，同版本重启不应再锁业务表。
        with self.api.app.state.pool.connection() as db:
            db.execute("UPDATE zx_accounts SET revision=revision WHERE name=%s",(self.user["name"],))
            with ThreadPoolExecutor(2) as pool:
                list(pool.map(migrate,[os.environ["ZX_TEST_DATABASE_URL"]]*2))

    def setUp(self):
        self.user = {"name": uuid4().hex, "password": secrets.token_urlsafe(18)}
        self.assertEqual(self.api.post("/v1/accounts", json=self.user).status_code, 201)
        self.pc = self.login(self.user)
        self.path = "/v1/plans/" + uuid4().hex

    def login(self, user):
        token = self.api.post("/v1/sessions", json=user).json()["token"]
        return {"Authorization": "Bearer " + token}

    def put(self, headers, version, payload):
        return self.api.put(self.path, headers=headers, json={"base": version, "payload": payload})

    def changes(self, headers, after=0):
        return self.api.get("/v1/plans", params={"after":after}, headers=headers).json()["items"]

    def test_security(self):
        phone = self.login(self.user)
        self.assertEqual(self.api.delete("/v1/sessions/others",headers=self.pc).status_code,204)
        self.assertEqual(self.api.get("/v1/plans",headers=phone).status_code,401)
        self.assertEqual(self.changes(self.pc),[])
        wrong = dict(self.user,password=secrets.token_urlsafe())
        for _ in range(5):
            self.assertEqual(self.api.post("/v1/sessions",json=wrong).status_code,401)
        self.assertEqual(self.api.post("/v1/sessions",json=wrong).status_code,429)

    def test_trash(self):
        data = packet()
        self.put(self.pc,0,data)
        self.put(self.pc,1,None)
        other = dict(self.user,name=uuid4().hex)
        self.api.post("/v1/accounts",json=other)
        def trash(headers):
            return self.api.get("/v1/trash",headers=headers).json()["items"]
        self.assertEqual(trash(self.login(other)),[])
        deleted = trash(self.pc)[0]
        self.assertEqual(deleted["payload"],data)
        self.assertEqual(self.put(self.pc,deleted["revision"],data).status_code,200)
        self.assertEqual(self.put(self.pc,deleted["revision"],data).status_code,409)
        self.assertEqual(trash(self.pc),[])

    def test_session(self):
        self.assertEqual(self.api.get("/v1/plans").status_code,401)
        self.assertEqual(self.api.post("/v1/accounts",json=self.user).status_code,409)
        wrong = dict(self.user,password=secrets.token_urlsafe())
        self.assertEqual(self.api.post("/v1/sessions",json=wrong).status_code,401)
        self.assertEqual(self.api.delete("/v1/sessions/current",headers=self.pc).status_code,204)
        self.assertEqual(self.api.get("/v1/plans",headers=self.pc).status_code,401)

    def test_sync(self):
        phone = self.login(self.user)
        self.assertEqual(self.put(self.pc,0,"明文标题").status_code,422)
        first = self.put(self.pc,0,packet()).json()
        self.assertEqual(self.changes(phone),[first])
        done = self.put(phone,first["revision"],packet()).json()
        self.assertEqual(self.changes(self.pc,first["revision"]),[done])
        self.assertEqual(self.put(self.pc,first["revision"],packet()).status_code,409)
        deleted = self.put(phone,done["revision"],None).json()
        self.assertIsNone(deleted["payload"])
        self.assertEqual(self.changes(self.pc,done["revision"]),[deleted])
        self.assertEqual(self.put(self.pc,0,packet()).status_code,409)

    def test_isolation_and_parallel_write(self):
        other = dict(self.user,name=uuid4().hex)
        self.api.post("/v1/accounts",json=other)
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda _: self.put(self.pc,0,packet()).status_code, range(2)))
        self.assertEqual(sorted(results),[200,409])
        self.assertEqual(self.changes(self.login(other)),[])


def packet():
    # 只模拟密文封装，服务端没有解密密钥。
    import base64
    def random64(n):
        return base64.b64encode(secrets.token_bytes(n)).decode()
    return dict(format="ZX-1",salt=random64(16),iv=random64(12),cipher=random64(64))
