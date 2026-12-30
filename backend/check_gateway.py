"""仅监听回环，临时证书只由测试客户端信任。不连接公共 CA。"""
import argparse
import ipaddress
import os
import socket
import ssl
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import httpx
import uvicorn
from api import create_app, migrate
from lan import certificate


def local_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        return sock.getsockname()[1]


def check(caddy):
    url=os.environ["ZX_TEST_DATABASE_URL"]
    if url==os.getenv("ZX_DATABASE_URL"):
        raise RuntimeError("请使用独立测试库")
    os.environ["ZX_ENV"]="production"
    migrate(url)
    app=create_app(url,sender=lambda *_: None)
    server=uvicorn.Server(uvicorn.Config(app,host="127.0.0.1",port=0,access_log=False,
                          forwarded_allow_ips="127.0.0.1",log_level="warning"))
    thread=threading.Thread(target=server.run,daemon=True)
    thread.start()
    try:
        deadline=time.monotonic()+15
        while not server.started:
            if time.monotonic()>deadline or not thread.is_alive():
                raise RuntimeError("API 启动失败")
            thread.join(0.05)
        port=server.servers[0].sockets[0].getsockname()[1]
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            cert=certificate(ipaddress.IPv4Interface("127.0.0.1/32"),folder)
            context=ssl.create_default_context(cadata=cert)
            origin=f"https://127.0.0.1:{local_port()}"
            config=Path(__file__).with_name("Caddyfile").read_text()
            config=config.replace("admin off","admin off\n auto_https off\n persist_config off")
            config=config.replace("{$ZX_DOMAIN} {",origin+" {\n bind 127.0.0.1\n tls server.pem server.key")
            (folder/"Caddyfile").write_text(config.replace("127.0.0.1:8761",f"127.0.0.1:{port}"))
            process=subprocess.Popen([caddy,"run","--config","Caddyfile"],cwd=tmp,
                env={**os.environ,"APPDATA":tmp,"XDG_DATA_HOME":tmp,"XDG_CONFIG_HOME":tmp})
            try:
                with httpx.Client(base_url=origin,verify=context,trust_env=False,timeout=10) as client:
                    for _ in range(100):
                        try:
                            response=client.get("/health")
                            break
                        except httpx.ConnectError:
                            if process.poll() is not None:
                                raise RuntimeError("网关启动失败")
                            time.sleep(0.1)
                    else:
                        raise RuntimeError("网关超时")
                    assert response.raise_for_status().json()=={"status":"ok"}
                    page=client.get("/",headers={"User-Agent":"Mozilla/5.0 (Linux; Android 14)"})
                    assert 'name="zx-sync" content="cloud"' in page.raise_for_status().text
                    assert client.get("/docs").status_code==404
                    assert client.get("/v1/plans").status_code==401
                    print("TLS, health, cloud page, API isolation OK")
            finally:
                process.terminate()
                process.wait(timeout=10)
    finally:
        server.should_exit=True
        thread.join(5)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("caddy")
    check(parser.parse_args().caddy)
