"""Linux 运维入口，默认只预检，不创建资源。"""
import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

from check_compose import ROOT, verify


def domain_ok(value):
    return len(value)<=253 and bool(re.fullmatch(
        r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}",value))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("action", choices=["check","up","status","mirror"],nargs="?",default="check")
    parser.add_argument("--https",action="store_true")
    parser.add_argument("--standalone")
    args=parser.parse_args()
    os.environ["COMPOSE_DISABLE_ENV_FILE"]="1"
    files=["compose.yaml","compose.production.yaml"]
    if args.https:
        if not domain_ok(os.getenv("ZX_DOMAIN","")):
            raise SystemExit("ZX_DOMAIN 仅允许小写完整域名，不含协议、端口或路径")
        files.append("compose.https.yaml")
    cmd=([args.standalone] if args.standalone else ["docker","compose"])+["-p","zhixing-prod"]
    for file in files:
        cmd.extend(["-f",file])
    def compose(*options):
        return subprocess.run(cmd+list(options),check=True,cwd=ROOT)
    if args.action=="status":
        compose("ps")
        compose("stats","--no-stream")
        return
    backups=Path(os.environ["ZX_BACKUP_DIR"]).resolve(strict=True)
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
    if keys.is_relative_to(ROOT) or keys.is_relative_to(backups) or backups.is_relative_to(keys):
        raise SystemExit("密钥须在项目外与备份隔离")
    for name in ("admin_password","db_password","backup_key","smtp_password"):
        file=keys/name
        if file.is_symlink() or not file.is_file() or not file.read_bytes().strip():
            raise SystemExit("缺少有效密钥："+name)
    if (keys/"db_password").read_bytes().strip()==(keys/"admin_password").read_bytes().strip():
        raise SystemExit("管理员与应用密码不能相同")
    model=json.loads(subprocess.check_output(cmd+["config","--format","json"],cwd=ROOT))
    verify(model,True,args.https)
    print("配置预检通过，备份卷可用 MiB:",shutil.disk_usage(backups).free//1048576)
    if args.action=="up":
        compose("up","--build","-d","--wait","--wait-timeout","300","--remove-orphans")
        compose("ps")
        if args.https:
            subprocess.run(["curl","--fail","--silent","--show-error","--retry","6","--retry-connrefused",
                            "--max-time","10","https://"+os.environ["ZX_DOMAIN"]+"/health"],check=True)


if __name__=="__main__":
    main()
