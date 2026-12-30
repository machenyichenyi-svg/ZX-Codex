"""将已完成的加密快照复制到预先挂载的独立存储，不接触解密密钥。"""
import hashlib
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").digest()


def replicate(source: Path, destination: Path):
    if (source.is_symlink() or not source.is_file() or not source.match("zx-*.zxb")
            or not destination.is_dir() or source.parent.samefile(destination)):
        raise ValueError("需要独立的备份目录和已验证的快照")
    target = destination/source.name
    expected = checksum(source)
    if not target.exists():
        with TemporaryDirectory(dir=destination,prefix=".zx-copy-") as tmp:
            staged = Path(tmp)/"copy.partial"
            with source.open("rb") as src, staged.open("xb") as out:
                shutil.copyfileobj(src,out)
                out.flush()
                os.fsync(out.fileno())
            if checksum(staged)!=expected:
                raise ValueError("副本校验失败")
            # 同目录硬链接原子发布，不覆盖同名文件。
            os.link(staged,target)
    if target.is_symlink() or checksum(target)!=expected:
        raise ValueError("副本已损坏或同名冲突，未覆盖")
    return target
