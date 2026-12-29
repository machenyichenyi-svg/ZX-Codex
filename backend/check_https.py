"""一次性回环 HTTPS 验证；不修改系统证书库或开放局域网端口。"""
import datetime as dt
import ipaddress
import json
import os
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519


def check(folder):
    key = ed25519.Ed25519PrivateKey.generate()
    now = dt.datetime.now(dt.timezone.utc)
    subject = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "localhost")])
    certificate = (x509.CertificateBuilder().issuer_name(subject).subject_name(subject)
        .public_key(key.public_key()).serial_number(x509.random_serial_number())
        .not_valid_before(now-dt.timedelta(minutes=1)).not_valid_after(now+dt.timedelta(hours=1))
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]),False)
        .sign(key,None))
    cert, private = folder/"test.pem",folder/"test.key"
    cert.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    private.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,
                                          serialization.NoEncryption()))
    context = ssl.create_default_context(cafile=str(cert))
    server = subprocess.Popen([sys.executable,"-m","uvicorn","api:create_app","--factory",
        "--host","127.0.0.1","--port","8762","--ssl-certfile",str(cert),"--ssl-keyfile",str(private),
        "--no-access-log"],cwd=Path(__file__).resolve().parent,
        env={**os.environ,"ZX_DATABASE_URL":os.environ["ZX_TEST_DATABASE_URL"]})
    try:
        for _ in range(50):
            if server.poll() is not None:
                raise RuntimeError("HTTPS 服务未启动")
            try:
                with urllib.request.urlopen("https://127.0.0.1:8762/health",context=context,timeout=3) as res:
                    if json.load(res) != {"status":"ok"}:
                        raise RuntimeError("健康检查失败")
                    print("HTTPS OK")
                    return
            except urllib.error.URLError as e:
                if isinstance(e.reason,ssl.SSLError):
                    raise
                time.sleep(.25)
        raise TimeoutError("HTTPS 服务启动超时")
    finally:
        server.terminate()
        server.wait()


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        check(Path(folder))
