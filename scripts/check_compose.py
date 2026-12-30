"""无须 Docker 引擎，仅用虚构配置检查两个环境的最终 Compose 模型。"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def verify_images(services):
    api,backup=services["api"],services["backup"]
    if (not api.get("build") or not api.get("image") or api["image"]!=backup.get("image")
            or backup.get("build") or backup.get("pull_policy")!="never"):
        raise ValueError("备份服务必须复用本项目构建的 API 镜像")


def verify(model, production, https=False, staging=False):
    services = model["services"]
    verify_images(services)
    if staging:
        env=services["api"]["environment"]
        if (https or not production or model["name"]!="zhixing-stage"
                or env.get("ZX_SMTP_HOST")!="127.0.0.1"
                or model["volumes"]["data"]["name"]!="zhixing-stage_data"):
            raise ValueError("预发布环境未隔离")
    expected = {"db":{"admin_password","db_password"}, "backup":{"backup_key","db_password"},
                "api":{"db_password","smtp_password"} if production else {"db_password"}}
    if https:
        expected["gateway"]=set()
        gateway=model["services"]["gateway"]
        if not production or gateway.get("network_mode")!="service:api" or services["api"]["environment"].get("ZX_LOCAL_PROXY")!="1":
            raise ValueError("HTTPS 入口必须与仅监听回环的生产 API 共享网络")
    for name, service in services.items():
        if service.get("privileged") or service.get("network_mode")=="host":
            raise ValueError(f"{name}: 不允许特权或主机网络")
        if {s["source"] for s in service.get("secrets",[])} != expected[name]:
            raise ValueError(f"{name}: 密钥范围错误")
        ports = [(p.get("host_ip"),str(p.get("published")),p["target"]) for p in service.get("ports",[])]
        allowed=[(None,"80",80),(None,"443",443)] if https else [("127.0.0.1","18761" if staging else "8761",8761)]
        if ports != (allowed if name=="api" else []):
            raise ValueError(f"{name}: 端口范围错误")
        if name!="gateway" and not service.get("healthcheck",{}).get("test"):
            raise ValueError(f"{name}: 缺少健康检查")
    if set(services)!=set(expected):
        raise ValueError("服务清单不匹配")
    env = services["api"]["environment"]
    if env["ZX_ENV"]!=("production" if production else "development"):
        raise ValueError("运行环境不匹配")
    if bool(env.get("ZX_SMTP_HOST"))!=production:
        raise ValueError("邮件开关不匹配")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--standalone",help="独立 Compose 可执行文件路径")
    standalone=parser.parse_args().standalone
    command=[standalone] if standalone else ["docker","compose"]
    env={k:v for k,v in os.environ.items() if not k.startswith(("ZX_","COMPOSE_"))}
    with tempfile.TemporaryDirectory() as folder:
        env.update(COMPOSE_DISABLE_ENV_FILE="1",ZX_SECRET_DIR=str(Path(folder)/"keys"),
                   ZX_BACKUP_DIR=str(Path(folder)/"backups"))
        for production in (False, True):
            args=command+["-f","compose.yaml"]
            if production:
                args+=["-f","compose.production.yaml"]
                env.update(ZX_SMTP_HOST="mail.example.invalid",ZX_SMTP_USER="test@example.invalid")
            data=subprocess.check_output(args+["config","--format","json"],cwd=ROOT,env=env)
            verify(json.loads(data),production)
            print("production OK" if production else "development OK")
        env["ZX_DOMAIN"]="test.example.invalid"
        data=subprocess.check_output(args+["-f","compose.https.yaml","config","--format","json"],cwd=ROOT,env=env)
        verify(json.loads(data),True,True)
        print("HTTPS OK")
        data=subprocess.check_output(args+["-p","zhixing-stage","-f","compose.staging.yaml",
                                           "config","--format","json"],cwd=ROOT,env=env)
        verify(json.loads(data),True,staging=True)
        print("staging OK")
