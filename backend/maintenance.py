"""周期性备份，并在临时表中验证可恢复性。"""
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from backup import backup, restore


def cycle(url, folder, key):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    target = folder/f"zx-{stamp}-{uuid4().hex}.zxb"
    pending = target.with_suffix(".partial")
    backup(url,pending,key)
    restore(url,pending,key,rehearsal=True)
    pending.rename(target)
    return target


if __name__=="__main__":
    folder = Path(os.environ["ZX_BACKUP_DIR"]).resolve()
    if folder.is_relative_to(Path(__file__).resolve().parents[1]):
        raise SystemExit("备份须位于项目外")
    folder.mkdir(parents=True,exist_ok=True)
    os.umask(0o077)
    while True:
        try:
            key = Path(os.environ["ZX_BACKUP_KEY_FILE"]).read_bytes()
            cycle(os.environ["ZX_DATABASE_URL"],folder,key)
            Path("/tmp/zx-verified").touch()
            print("备份与恢复演练通过",flush=True)
            time.sleep(86400)
        except Exception as exc:
            Path("/tmp/zx-verified").unlink(missing_ok=True)
            print("备份失败，10 分钟后重试",type(exc).__name__,flush=True)
            time.sleep(600)
