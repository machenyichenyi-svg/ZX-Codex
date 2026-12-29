import unittest
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from lan import Pairing, protect, private_interface, dashboard, create_app


class LanTest(unittest.TestCase):
    def test_dashboard(self):
        pair = Pairing(private_interface("192.168.1.2/24"))
        app = create_app("unused")
        dashboard(app, pair, b"fixture")
        origin = "http://127.0.0.1:8761"
        client = TestClient(app, base_url=origin)
        self.assertEqual(client.get("/devices").headers["referrer-policy"], "same-origin")
        self.assertEqual(client.post("/devices?action=issue").status_code, 403)
        self.assertIsNone(pair.code)
        self.assertEqual(client.post("/devices?action=issue", headers={"Origin":origin}).status_code, 200)
        self.assertIsNotNone(pair.code)
        self.assertEqual(client.get("/devices/qr").headers["content-type"], "image/svg+xml")
        self.assertIn("notificationclick",client.get("/notify.js").text)

    def test_address(self):
        for value in ("0.0.0.0/0","8.8.8.8/24","192.168.1.2/1","127.0.0.1/8"):
            with self.assertRaises(ValueError):
                private_interface(value)

    def test_gate(self):
        pair = Pairing(private_interface("192.168.1.2/24"))
        app = FastAPI()
        app.get("/health")(lambda: {"status":"ok"})
        protect(app,pair)
        client = TestClient(app,base_url=pair.origin,client=("192.168.1.3",1234))
        self.assertEqual(client.get("/health").status_code,403)
        self.assertEqual(client.get("/notify.js").status_code,403)
        outside = TestClient(app,base_url=pair.origin,client=("192.168.2.3",1234))
        self.assertEqual(outside.get("/").status_code,403)
        self.assertEqual(client.get("/").headers["referrer-policy"],"same-origin")
        self.assertEqual(client.get("/health",headers={"Host":"other"}).status_code,403)
        self.assertEqual(client.get("/docs").status_code,403)
        code = pair.issue()
        def enter(value):
            return client.post("/pair",data={"code":value},headers={"Origin":pair.origin},follow_redirects=False)
        self.assertEqual(enter(code).status_code,303)
        self.assertEqual(enter(code).status_code,403)
        self.assertEqual(client.get("/health").status_code,200)
        pair.clear()
        self.assertEqual(client.get("/health").status_code,403)
        code=pair.issue()
        for _ in range(5):
            enter("invalid")
        self.assertEqual(enter(code).status_code,403)
        with patch("lan.monotonic",return_value=0):
            code=pair.issue()
        with patch("lan.monotonic",return_value=301):
            self.assertEqual(enter(code).status_code,403)
