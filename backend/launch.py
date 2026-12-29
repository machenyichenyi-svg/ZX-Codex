"""Windows 专用网络启动器。仅使用独立实验库，不读取个人档案。"""
import os
import secrets
import subprocess
import shutil
import webbrowser
from pathlib import Path

import httpx
from lan import private_interface, run


def network():
    command = """
    Get-NetConnectionProfile | Where-Object NetworkCategory -eq Private | ForEach-Object {
      Get-NetIPAddress -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 -AddressState Preferred |
        ForEach-Object { "$($_.IPAddress)/$($_.PrefixLength)" }
    }"""
    values = subprocess.check_output(["powershell.exe","-NoProfile","-Command",command],text=True)
    addresses = []
    for value in values.splitlines():
        try:
            addresses.append(private_interface(value.strip()))
        except ValueError:
            continue
    if not addresses:
        raise SystemExit("未找到专用网络，请连接可信的家庭 Wi-Fi。")
    if len(addresses)==1:
        return addresses[0]
    for i,addr in enumerate(addresses,1):
        print(i,addr)
    choice = input("请选择与手机同网的网卡序号：")
    if choice not in map(str,range(1,len(addresses)+1)):
        raise SystemExit("未选择有效网卡。")
    return addresses[int(choice)-1]


def database():
    folder = Path(os.environ["LOCALAPPDATA"])/"ZhixingLab"/"pg17"
    folder.mkdir(parents=True,exist_ok=True)
    data, password = folder/"data", folder/"password"
    tools = folder/"native"/"bin"
    if not tools.exists():
        source = Path(".tmp/pg/node_modules/@embedded-postgres/windows-x64/native")
        if source.exists():
            shutil.copytree(source,folder/"native")
    if not (tools/"pg_ctl.exe").exists():
        raise SystemExit("缺少 PostgreSQL 17，请参考 backend/README.md 初始化。")
    if not data.exists():
        if not password.exists():
            password.write_text(secrets.token_urlsafe(32),encoding="ascii")
        subprocess.run([tools/"initdb.exe","-D",data,"-U","zxlab","--pwfile",password,
                        "--auth=scram-sha-256","--encoding=UTF8","--locale=C"],check=True)
    if not password.exists() or not (data/"PG_VERSION").exists():
        raise SystemExit("实验库不完整，请检查目录，勿删除原数据。")
    ctl = [tools/"pg_ctl.exe","-D",data]
    if subprocess.run(ctl+["status"],stdout=subprocess.DEVNULL).returncode:
        subprocess.run(ctl+["start","-w","-l",folder/"postgres.log","-o","-h 127.0.0.1 -p 56162"],check=True)
    os.environ["PGPASSWORD"]=password.read_text(encoding="ascii").strip()
    os.environ["ZX_DATABASE_URL"]="postgresql://zxlab@127.0.0.1:56162/postgres?connect_timeout=4"


def main():
    url="http://127.0.0.1:8761/devices"
    try:
        res=httpx.get(url,trust_env=False,timeout=2)
    except (httpx.ConnectError,httpx.ConnectTimeout):
        pass
    else:
        if res.is_success and "/devices/qr" in res.text:
            webbrowser.open(url)
            return
        raise SystemExit("8761 已被占用，请先关闭旧服务。")
    addr=network()
    if not Path("知行.html").exists():
        raise SystemExit("请先执行 npm.cmd run build")
    database()
    print("仅供虚构数据测试。按 Ctrl+C 停止配对服务。",url)
    run(addr,open_page=lambda:webbrowser.open(url))


if __name__=="__main__":
    main()
