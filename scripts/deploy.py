"""Linux 运维入口，默认只预检，不创建资源。"""
import argparse
import base64
import secrets
import json
import os
import re
import shutil
import subprocess
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener
from pathlib import Path

from check_compose import ROOT, verify


def configure_stage(initialize):
    root=Path(os.environ.get("ZX_STAGE_DIR",Path.home()/".zhixing-stage")).expanduser().resolve()
    if root.is_relative_to(ROOT):
        raise SystemExit("预发布目录必须在项目外")
    keys=root/"keys"
    backups=root/"backups"
    names=("db_password","admin_password","smtp_password","backup_key")
    if initialize:
        root.mkdir(mode=0o700)
        keys.mkdir(mode=0o700)
        backups.mkdir(mode=0o700)
        for name in names:
            with (keys/name).open("xb") as stream:
                stream.write(base64.urlsafe_b64encode(secrets.token_bytes(32)))
            # 上级目录仅限当前用户；单文件挂载后容器内不同 UID 需要读取。
            if os.name=="posix":
                (keys/name).chmod(0o644)
        if os.name=="posix" and os.geteuid()==0:
            os.chown(backups,10001,10001)
        (root/"stage-only").touch(exist_ok=False)
    if (not (root/"stage-only").is_file() or keys.is_symlink() or backups.is_symlink()
            or not backups.is_dir() or any(not (keys/n).is_file() for n in names)):
        raise SystemExit("预发布目录不完整。首次使用请执行 init --stage；已有环境请恢复原目录")
    os.environ.update(ZX_SECRET_DIR=str(keys),ZX_BACKUP_DIR=str(backups),
                      ZX_SMTP_HOST="127.0.0.1",ZX_SMTP_USER="staging@example.invalid")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None


def probe(base):
    client=build_opener(ProxyHandler({}),NoRedirect())
    for path,status,expected in (
        ("/live",200,{"status":"ok"}),("/health",200,{"status":"ok"}),
        ("/version",200,{"version":"2.3.0"}),
        ("/",200,b'<meta name="zx-sync" content="cloud">'),
        ("/v1/plans",401,None),("/docs",404,None)):
        try:
            response=client.open(base+path,timeout=8)
        except HTTPError as error:
            response=error
        with response:
            if response.status!=status:
                raise RuntimeError(f"{path} 预期 {status}，实际 {response.status}")
            if expected is not None:
                data=response.read(65536)
                if not (expected in data if path=="/" else json.loads(data)==expected):
                    raise RuntimeError(path+" 内容或版本不符")
    print("服务、数据库、版本、云端首页及访问控制验收通过")


def rollout(compose):
    compose("build","api")
    compose("up","--no-recreate","-d","--wait","--wait-timeout","120","db")
    compose("run","--rm","--no-deps","backup","snapshot")
    compose("up","--no-build","--no-deps","-d","--wait","--wait-timeout","180","api")
    compose("up","--no-build","--no-deps","-d","--wait","--wait-timeout","300","backup")


def domain_ok(value):
    return len(value)<=253 and bool(re.fullmatch(
        r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}",value))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("action", choices=["init","check","up","verify","status","mirror","stop"],nargs="?",default="check")
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument("--https",action="store_true")
    mode.add_argument("--stage",action="store_true")
    parser.add_argument("--standalone")
    args=parser.parse_args()
    os.environ["COMPOSE_DISABLE_ENV_FILE"]="1"
    files=["compose.yaml","compose.production.yaml"]
    if args.action in ("init","stop") and not args.stage:
        parser.error("init 和 stop 仅用于 --stage")
    if args.stage:
        if args.action=="mirror":
            parser.error("预发布环境不使用正式异地备份")
        files.append("compose.staging.yaml")
        if args.action!="verify":
            configure_stage(args.action=="init")
        if args.action=="init":
            print("已初始化独立预发布目录，仅用于虚构数据")
            return
    if args.https:
        if not domain_ok(os.getenv("ZX_DOMAIN","")):
            raise SystemExit("ZX_DOMAIN 仅允许小写完整域名，不含协议、端口或路径")
        files.append("compose.https.yaml")
    base="https://"+os.environ["ZX_DOMAIN"] if args.https else "http://127.0.0.1:8761"
    if args.stage:
        base="http://127.0.0.1:18761"
    if args.action=="verify":
        probe(base)
        return
    project="zhixing-stage" if args.stage else "zhixing-prod"
    cmd=([args.standalone] if args.standalone else ["docker","compose"])+["-p",project]
    for file in files:
        cmd.extend(["-f",file])
    def compose(*options):
        return subprocess.run(cmd+list(options),check=True,cwd=ROOT)
    if args.action=="stop":
        compose("stop")
        return
    if args.action=="status":
        compose("ps")
        compose("stats","--no-stream")
        return
    backups=Path(os.environ["ZX_BACKUP_DIR"]).resolve(strict=True)
    if not args.stage and (backups.parent/"stage-only").exists():
        raise SystemExit("正式部署不能使用预发布备份目录")
    if backups.is_relative_to(ROOT) or not backups.is_dir():
        raise SystemExit("备份目录应位于项目外")
    if args.action=="mirror":
        from sys import path
        path.insert(0,str(ROOT/"backend"))
        from replicate import replicate
        remote=Path(os.environ["ZX_MIRROR_DIR"]).resolve(strict=True)
        if not remote.is_mount() or remote.is_relative_to(ROOT) or remote.stat().st_dev==backups.stat().st_dev:
            raise SystemExit("必须使用独立挂载点，请确认异地存储在线")
        count=0
        for source in backups.glob("zx-*.zxb"):
            replicate(source,remote)
            count+=1
        if not count:
            raise SystemExit("没有已完成的自动备份")
        print("已校验副本数量",count)
        return
    keys=Path(os.environ["ZX_SECRET_DIR"]).resolve(strict=True)
    if not args.stage and (keys.parent/"stage-only").exists():
        raise SystemExit("正式部署不能使用预发布密钥")
    if keys.is_relative_to(ROOT) or keys.is_relative_to(backups) or backups.is_relative_to(keys):
        raise SystemExit("密钥须在项目外与备份隔离")
    for name in ("admin_password","db_password","backup_key","smtp_password"):
        file=keys/name
        if file.is_symlink() or not file.is_file() or not file.read_bytes().strip():
            raise SystemExit("缺少有效密钥："+name)
    if (keys/"db_password").read_bytes().strip()==(keys/"admin_password").read_bytes().strip():
        raise SystemExit("管理员与应用密码不能相同")
    model=json.loads(subprocess.check_output(cmd+["config","--format","json"],cwd=ROOT))
    verify(model,True,args.https,args.stage)
    print("配置预检通过，备份卷可用 MiB:",shutil.disk_usage(backups).free//1048576)
    if args.action=="up":
        rollout(compose)
        if args.https:
            compose("up","-d","--no-deps","--wait","gateway")
        compose("ps")
        for attempt in range(7):
            try:
                probe(base)
                break
            except OSError:
                if attempt==6:
                    raise
                time.sleep(5)


if __name__=="__main__":
    main()
