import os
import unittest
from uuid import uuid4
from fastapi.testclient import TestClient
from api import create_app, migrate


class MailTest(unittest.TestCase):
    def test_verified_reset(self):
        url = os.environ["ZX_TEST_DATABASE_URL"]
        self.assertNotEqual(url, os.getenv("ZX_DATABASE_URL"))
        migrate(url)
        inbox = []
        client = TestClient(create_app(url, sender=lambda to, code: inbox.append(code)))
        user = dict(name=uuid4().hex+"@example.invalid",password=uuid4().hex)
        def post(route, **data):
            return client.post("/v1/"+route,json=data)
        self.assertEqual(post("accounts",**user).status_code,422)
        post("mail",name=user["name"],purpose="register")
        code = inbox.pop()
        self.assertEqual(post("accounts",**user,code=code).status_code,201)
        token = post("sessions",**user).json()["token"]
        headers = {"Authorization":"Bearer "+token}
        self.assertEqual(client.get("/v1/plans",headers=headers).status_code,200)
        post("mail",name=user["name"],purpose="reset")
        new = dict(name=user["name"],password=uuid4().hex)
        self.assertEqual(post("reset",**new,code=code).status_code,422)
        reset = inbox.pop()
        self.assertEqual(post("reset",**new,code=reset).status_code,204)
        self.assertEqual(post("reset",**new,code=reset).status_code,422)
        self.assertEqual(client.get("/v1/plans",headers=headers).status_code,401)
        self.assertEqual(post("sessions",**user).status_code,401)
        self.assertEqual(post("sessions",**new).status_code,200)
        legacy=dict(name=uuid4().hex+"@example.invalid",password=uuid4().hex)
        self.assertEqual(TestClient(create_app(url)).post("/v1/accounts",json=legacy).status_code,201)
        self.assertEqual(post("mail",name=legacy["name"],purpose="reset").status_code,202)
        self.assertFalse(inbox)
