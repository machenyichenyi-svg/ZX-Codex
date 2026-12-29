"""可选的专用局域网测试入口。配对许可不替代账号登录。"""
import argparse
import hashlib
import ipaddress
import os
import secrets
import tempfile
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from time import monotonic
from urllib.parse import parse_qs

import qrcode
import uvicorn
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from qrcode.image.svg import SvgPathImage

from api import create_app, migrate

COOKIE = "__Host-zx-device"
PRIVATE = [ipaddress.ip_network(x) for x in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")]


def private_interface(value):
    addr = ipaddress.IPv4Interface(value)
    if not any(addr.network.subnet_of(block) for block in PRIVATE):
        raise ValueError("只支持私有 IPv4 网段")
    return addr


class Pairing:
    def __init__(self, addr):
        self.addr = addr
        self.origin = f"https://{addr.ip}:8762"
        self.lock = threading.Lock()
        self.devices = {}
        self.code = None
        self.until = 0
        self.left = 0

    def issue(self):
        with self.lock:
            self.code = f"{secrets.randbelow(10**8):08d}"
            self.until = monotonic()+300
            self.left = 5
            return self.code

    def clear(self):
        with self.lock:
            self.code = None
            self.devices.clear()

    def accept(self, code):
        with self.lock:
            if not self.code or self.left<=0 or monotonic()>=self.until:
                return None
            self.left -= 1
            if not secrets.compare_digest(code.encode(),self.code.encode()):
                return None
            self.code = None
            token = secrets.token_urlsafe(32)
            self.devices[hashlib.sha256(token.encode()).digest()] = monotonic()+28800
            return token

    def allowed(self, token):
        with self.lock:
            return self.devices.get(hashlib.sha256(token.encode()).digest(),0)>monotonic()

    def count(self):
        with self.lock:
            return sum(t>monotonic() for t in self.devices.values())


def page(body,status=200):
    return HTMLResponse("""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>知行 · 设备连接</title>
    <style>*{box-sizing:border-box}body{margin:0;background:#0e1014;color:#eef2f6;font:16px/1.6 system-ui}
    main{margin:6vh auto;width:min(92%,470px);padding:26px;background:#171a20;border-radius:20px}
    h1{font-size:24px;margin:0}p,small{color:#abb8c1;overflow-wrap:anywhere}a,b{color:#82ddc5}
    img{display:block;width:min(100%,215px);background:white;padding:5px;margin:18px auto}
    summary,button{cursor:pointer;min-height:44px}input{font-size:20px;text-align:center}
    @media(max-width:480px){main{margin:3vh auto;padding:18px}button{min-height:50px}}
    button,input{width:100%;font:inherit;padding:12px;border:0;border-radius:10px;margin:6px 0}
    button{background:#82ddc5;color:#10201f;cursor:pointer}input{letter-spacing:4px}
    strong{display:block;font-size:30px;letter-spacing:5px;text-align:center;color:#82ddc5}
    .alt{background:#2a3038;color:white}</style><main><h1>知行 · 设备连接</h1>"""+body+"</main></html>",
        status_code=status, headers={"Cache-Control":"no-store","Referrer-Policy":"same-origin",
        "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"})


def phone_page(error=False):
    return page(("<p>配对码错误或已失效，请在电脑上重新生成。</p>" if error else "")+
        """<p>连接电脑 · 第 1 步 / 共 2 步</p><p>在电脑「连接手机」中生成 8 位配对码。</p><form method="post" action="/pair">
        <input name="code" aria-label="配对码" autocomplete="off" required inputmode="numeric" pattern="[0-9]{8}" maxlength="8">
        <button>连接电脑</button></form><small>仅限测试设备 · 配对有效期 8 小时</small>""",403 if error else 200)


def protect(app,pair):
    app.state.lan_role="phone"
    @app.middleware("http")
    async def gate(request: Request, call_next):
        if (request.url.scheme!="https" or request.headers.get("host")!=pair.origin[8:]
            or ipaddress.ip_address(request.client.host) not in pair.addr.network
            or request.headers.get("origin",pair.origin)!=pair.origin):
            return Response(status_code=403)
        path=request.url.path
        if path in ("/app.webmanifest","/icon.png") and request.method=="GET":
            return await call_next(request)
        if path=="/pair" and request.method=="POST":
            if request.headers.get("origin")!=pair.origin or not request.headers.get("content-length","").isdigit() or int(request.headers["content-length"])>128:
                return Response(status_code=403)
            code=parse_qs((await request.body()).decode("ascii","replace")).get("code",[""])[0]
            token=pair.accept(code)
            if not token:
                return phone_page(True)
            res=RedirectResponse("/",303,headers={"Cache-Control":"no-store"})
            res.set_cookie(COOKIE,token,max_age=28800,secure=True,httponly=True,samesite="strict")
            return res
        if not pair.allowed(request.cookies.get(COOKIE,"")):
            if path=="/" and request.method=="GET":
                return phone_page()
            return Response(status_code=403)
        if path not in ("/","/health","/notify.js") and not path.startswith("/v1/"):
            return Response(status_code=404)
        return await call_next(request)


def dashboard(app,pair,cert):
    app.state.lan_role="desktop"
    @app.middleware("http")
    async def local(request: Request, call_next):
        host=request.headers.get("host")
        if host not in ("127.0.0.1:8761","localhost:8761"):
            return Response(status_code=403)
        if request.url.path.startswith("/devices") and (
            request.headers.get("sec-fetch-site","none") not in ("same-origin","none")
            or (request.method=="POST" and request.headers.get("origin")!="http://"+host)):
            return Response(status_code=403)
        return await call_next(request)

    @app.get("/devices/cert",include_in_schema=False)
    def public_cert():
        return Response(cert,media_type="application/x-x509-ca-cert",headers={
            "Content-Disposition":'attachment; filename="zhixing-test.cer"'})

    @app.get("/devices/qr",include_in_schema=False)
    def qr():
        image=qrcode.make(pair.origin,image_factory=SvgPathImage)
        return Response(image.to_string(),media_type="image/svg+xml")

    @app.api_route("/devices",methods=["GET","POST"],include_in_schema=False)
    def devices(request:Request, action:str=""):
        message=""
        if request.method=="POST":
            if action=="issue":
                message=f"<strong>{pair.issue()}</strong><small>5 分钟内有效 · 一次使用 · 最多尝试 5 次</small>"
            elif action=="clear":
                pair.clear()
                message="<p>所有手机配对已撤销。</p>"
        return page(f"""<p>已授权 {pair.count()} 台 · 同一专用 Wi-Fi · 仅虚构数据</p>
        <p>1. <a href="/devices/cert">下载测试证书</a>，用可信方式传到测试手机并核对指纹，再信任它。不要跳过证书警告。测试后移除。</p>
        <details><summary>证书 SHA-256 指纹</summary><p>{hashlib.sha256(cert).hexdigest()}</p></details>
        <p>2. 用手机扫描地址，输入电脑生成的配对码。配对后仍须登录。</p>
        <img src="/devices/qr" alt="手机连接地址"><b>{pair.origin}</b>
        {message}<form method="post" action="/devices?action=issue"><button>生成新配对码</button></form>
        <form method="post" action="/devices?action=clear"><button class="alt">撤销全部配对</button></form>
        <a href="/devices">刷新授权数量</a> · <a href="/">返回知行</a>
        <details><summary>手机连不上？</summary>检查两端是否在同一专用 Wi-Fi，关闭访客网络隔离或换用家庭网络。确认电脑未休眠，专用网络允许本子网访问 TCP 8762。重启后需重新核对证书、扫码和配对。</details>""")


def certificate(addr,folder):
    # 每次启动新建短期测试根，签发后不保存根私钥。
    root=ec.generate_private_key(ec.SECP256R1())
    leaf=ec.generate_private_key(ec.SECP256R1())
    now=datetime.now(timezone.utc)
    name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,"Zhixing LAN "+secrets.token_hex(4))])
    def builder(key,subject):
        return (x509.CertificateBuilder().issuer_name(name).subject_name(subject)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now-timedelta(minutes=5)).not_valid_after(now+timedelta(days=1)))
    ca=(builder(root,name).add_extension(x509.BasicConstraints(ca=True,path_length=0),True)
        .add_extension(x509.KeyUsage(False,False,False,False,False,True,True,False,False),True)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(root.public_key()),False)
        .sign(root,hashes.SHA256()))
    subject=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,str(addr.ip))])
    cert=(builder(leaf,subject).add_extension(x509.BasicConstraints(ca=False,path_length=None),True)
          .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(root.public_key()),False)
          .add_extension(x509.SubjectAlternativeName([x509.IPAddress(addr.ip)]),False)
          .add_extension(x509.ExtendedKeyUsage([x509.ExtendedKeyUsageOID.SERVER_AUTH]),False)
          .sign(root,hashes.SHA256()))
    (folder/"server.pem").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (folder/"server.key").write_bytes(leaf.private_bytes(serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    return ca.public_bytes(serialization.Encoding.DER)


def run(addr,open_page=None):
    migrate(os.environ["ZX_DATABASE_URL"])
    pair=Pairing(addr)
    desk,phone=create_app(),create_app()
    protect(phone,pair)
    with tempfile.TemporaryDirectory() as path:
        folder=Path(path)
        dashboard(desk,pair,certificate(addr,folder))
        config=uvicorn.Config(phone,host=str(addr.ip),port=8762,proxy_headers=False,
            access_log=False,ssl_certfile=str(folder/"server.pem"),ssl_keyfile=str(folder/"server.key"))
        config.load()
    server=uvicorn.Server(config)
    thread=threading.Thread(target=server.run,daemon=True)
    thread.start()
    try:
        deadline=monotonic()+10
        while not server.started:
            if not thread.is_alive() or monotonic()>deadline:
                raise RuntimeError("手机端未启动，请检查网卡地址与 8762 端口。")
            thread.join(0.05)
        desktop=uvicorn.Server(uvicorn.Config(desk,host="127.0.0.1",port=8761,proxy_headers=False,access_log=False))
        if open_page:
            def ready():
                while not desktop.started and monotonic()<deadline:
                    threading.Event().wait(0.1)
                if desktop.started:
                    open_page()
            threading.Thread(target=ready,daemon=True).start()
        desktop.run()
    finally:
        server.should_exit=True
        thread.join(5)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("address",type=private_interface,help="专用 Wi-Fi 的 IPv4/前缀长度")
    run(parser.parse_args().address)
