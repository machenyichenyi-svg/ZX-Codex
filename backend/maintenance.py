"""周期性备份，并在临时表中验证可恢复性。"""
import os
import time
from tempfile import TemporaryDirectory
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from backup import backup, restore
import psycopg
from cryptography.fernet import Fernet


def before_upgrade(url,folder,key):
    """只有完全没有知行表的新库跳过快照。其他错误向上传递，中止部署。"""
    Fernet(key)
    with psycopg.connect(url) as db:
        tables={name for name, in db.execute("""SELECT tablename FROM pg_tables
            WHERE schemaname=current_schema() AND left(tablename,3)='zx_'""")}
    if not tables:
        return None
    if not {"zx_accounts","zx_plans"} <= tables:
        raise RuntimeError("已有库缺少核心表，停止升级")
    return cycle(url,folder,key)


def cycle(url, folder, key):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    target = folder/f"zx-{stamp}-{uuid4().hex}.zxb"
    # 同一文件系统内原子发布；失败时只清理本次创建的工作目录。
    with TemporaryDirectory(dir=folder,prefix=".zx-stage-") as tmp:
        pending = Path(tmp)/"snapshot.partial"
        backup(url,pending,key)
        restore(url,pending,key,rehearsal=True)
        pending.rename(target)
    return target


def run_once(url, folder, key_file, marker):
    try:
        cycle(url,folder,key_file.read_bytes())
        marker.touch()
        print("备份与恢复演练通过",flush=True)
        return 86400
    except Exception as exc:
        marker.unlink(missing_ok=True)
        print("备份失败，10 分钟后重试",type(exc).__name__,flush=True)
        return 600


if __name__=="__main__":
    folder = Path(os.environ["ZX_BACKUP_DIR"]).resolve()
    if folder.is_relative_to(Path(__file__).resolve().parents[1]):
        raise SystemExit("备份须位于项目外")
    folder.mkdir(parents=True,exist_ok=True)
    os.umask(0o077)
    while True:
        time.sleep(run_once(os.environ["ZX_DATABASE_URL"],folder,
                            Path(os.environ["ZX_BACKUP_KEY_FILE"]),Path("/tmp/zx-verified")))
