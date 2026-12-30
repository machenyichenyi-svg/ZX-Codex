import os
import unittest
import tempfile
import ssl
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4
from fastapi.testclient import TestClient
from api import create_app, migrate


class MailTest(unittest.TestCase):
    def test_smtp_failure_rolls_back_resend(self):
        url = os.environ["ZX_TEST_DATABASE_URL"]
        self.assertNotEqual(url,os.getenv("ZX_DATABASE_URL"))
        migrate(url)
        name = uuid4().hex+"@example.invalid"
        with tempfile.TemporaryDirectory() as tmp, patch("mailer.smtplib.SMTP_SSL") as transport:
            secret = Path(tmp)/"smtp"
            secret.write_text(uuid4().hex)
            with patch.dict(os.environ,ZX_ENV="production",ZX_SMTP_HOST="mail.example.invalid",
                            ZX_SMTP_USER="sender@example.invalid",ZX_SMTP_PASSWORD_FILE=str(secret)):
                client = TestClient(create_app(url))
            smtp = transport.return_value.__enter__.return_value
            request = dict(name=name,purpose="register")
            self.assertEqual(client.post("/v1/mail",json=request).status_code,202)
            self.assertEqual(transport.call_args.args,("mail.example.invalid",465))
            context = transport.call_args.kwargs["context"]
            self.assertTrue(context.check_hostname and context.verify_mode==ssl.CERT_REQUIRED)
            message = smtp.send_message.call_args.args[0]
            self.assertEqual(message["To"],name)
            first = message.get_content().splitlines()[0].split("：")[1]
            smtp.send_message.side_effect=TimeoutError("fixture")
            failed = client.post("/v1/mail",json=request)
            self.assertEqual(failed.status_code,503)
            self.assertNotIn("fixture",failed.text)
            user = dict(name=name,password=uuid4().hex,code=first)
            self.assertEqual(client.post("/v1/accounts",json=user).status_code,201)

    def test_production_requires_mail(self):
        with patch.dict(os.environ,ZX_ENV="production",ZX_SMTP_HOST=""):
            with self.assertRaises(ValueError):
                create_app("unused")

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
