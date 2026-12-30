"""管理端离线灾备；仅接受独立的密钥文件，不备份登录会话。"""
import argparse
import json
import os
from pathlib import Path

import psycopg
from cryptography.fernet import Fernet
from psycopg.types.json import Jsonb

TABLES = ("zx_accounts", "zx_plans")
VERSION = "zx-backup-1"


def backup(url, target, key):
    with psycopg.connect(url) as db:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        snapshot = {"format": VERSION}
        for table in TABLES:
            snapshot[table] = [r[0] for r in db.execute(f"SELECT to_jsonb(t) FROM {table} t")]
    blob = Fernet(key).encrypt(json.dumps(snapshot).encode())
    # 不覆盖任何已有备份，写完后重新认证文件。
    with target.open("xb") as stream:
        stream.write(blob)
        stream.flush()
        os.fsync(stream.fileno())
    if json.loads(Fernet(key).decrypt(target.read_bytes())) != snapshot:
        raise ValueError("备份校验未通过")


def restore(url, source, key, *, rehearsal=False):
    snapshot = json.loads(Fernet(key).decrypt(source.read_bytes()))
    if snapshot.get("format") != VERSION:
        raise ValueError("备份版本错误")
    with psycopg.connect(url) as db:
        if rehearsal:
            # 同名临时表只在当前连接可见，禁止向业务表写入演练数据。
            for table in TABLES:
                db.execute(f"CREATE TEMP TABLE {table} (LIKE {table} INCLUDING ALL) ON COMMIT DROP")
        else:
            db.execute("LOCK TABLE zx_accounts,zx_plans,zx_sessions,zx_mail IN ACCESS EXCLUSIVE MODE")
        if db.execute("SELECT 1 FROM zx_accounts LIMIT 1").fetchone():
            raise ValueError("仅允许恢复到已初始化的空库")
        for table in TABLES:
            data = snapshot[table]
            if not isinstance(data,list):
                raise ValueError("备份不完整")
            count=db.execute(f"INSERT INTO {table} SELECT * FROM jsonb_populate_recordset(NULL::{table},%s)",(Jsonb(data),)).rowcount
            if count!=len(data):
                raise ValueError("恢复数量不一致")
        if db.execute("SELECT 1 FROM zx_plans p LEFT JOIN zx_accounts a ON p.account_id=a.id WHERE a.id IS NULL OR p.revision>a.revision LIMIT 1").fetchone():
            raise ValueError("记录与账号不一致")
        if rehearsal:
            return
        db.execute("DELETE FROM zx_mail")
        # 旧设备可能持有备份时间之后的同步游标，禁止直接覆盖恢复库。
        db.execute("UPDATE zx_accounts SET generation=gen_random_uuid()")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action",choices=["keygen","backup","restore"])
    parser.add_argument("path",type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    if args.path.resolve().is_relative_to(root):
        parser.error("请将密钥和备份放到项目目录外")
    if args.action == "keygen":
        with os.fdopen(os.open(args.path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),"wb") as stream:
            stream.write(Fernet.generate_key())
    else:
        key = Path(os.environ["ZX_BACKUP_KEY_FILE"]).read_bytes()
        operation = backup if args.action == "backup" else restore
        operation(os.environ["ZX_DATABASE_URL"],args.path,key)
    print("操作完成")
