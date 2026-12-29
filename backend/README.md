# 知行 v1.7.0 · 本机同步实验

只用虚构账号和样例，服务只监听本机回环地址。未实现生产限流、HTTPS、设备配对、独立备份和密码恢复，不要暴露给公网或局域网。双击单文件版仍仅离线使用。

访问 http://127.0.0.1:8761/ 注册同步账号，设置不同的登录密码和同步口令。登录密码由本机后端验证，口令仅在客户端派生密钥。首次登录可选择旧加密备份，确认后只迁入目标与行动，包括它们的备注、关联编号等字段。原件不改写，不迁入其他模块。v1.6 的接口测试账号无口令校验包，需新建联调账号。

另一个浏览器访问同一网址登录。修改后关闭编辑弹窗，观察同步状态；空闲时约每 15 秒刷新，也可手动同步。断线时先在本机加密保存；已加载的页面可离线解锁已有副本，联网登录后继续。服务停止后无法重新加载联调页面。跨端同条修改发生冲突时，核对后选择本机或服务器版本，删除也可能被同步。

## 运行与复验

在项目根目录使用 Python 3.12、Node 24+ 和 PostgreSQL 17。准备独立空测试库与有建表权限的测试用户。以下端口、库和用户名是示例。数据库密码用 PostgreSQL 密码文件或进程环境提供，不要写进源码或命令历史。

```powershell
npm.cmd run build
python -m venv .tmp/venv
$python = ".tmp/venv/Scripts/python.exe"
& $python -m pip install -r backend/requirements.txt
$env:ZX_TEST_DATABASE_URL = "postgresql://zx_test@127.0.0.1:5432/zx_test"
& $python -m unittest discover -s backend -v
# 仅为本地联调，在同一个虚构测试库启动服务
$env:ZX_DATABASE_URL = $env:ZX_TEST_DATABASE_URL
& $python backend/api.py
& $python -m uvicorn api:create_app --factory --app-dir backend --host 127.0.0.1 --port 8761 --no-access-log
```

浏览器打开 http://127.0.0.1:8761/health 应返回 ok；/docs 是本机接口文档。在另一个终端执行 `node backend/roundtrip.mjs`，预期输出双会话回传通过。Ctrl+C 关闭服务。测试会向测试库写入随机账号和虚构记录，不清空已有表。重跑单元测试前移除当前终端的 ZX_DATABASE_URL，避免误用运行库。

运行 `node backend/sync-check.mjs` 复验客户端迁入、离线、冲突与删除。注册时可携带 key_check 密文，登录返回 owner 和 key_check。联调页面将业务编号散列映射为接口编号，密文绑定账号和原记录。不要在同一个账号中混用旧版脚本的裸任务格式。

## API 约定

- POST /v1/accounts 与 /v1/sessions：name、password。后端账号独立于本地账号。登录返回随机令牌，服务端仅存摘要，有效期 12 小时。后续使用 Authorization: Bearer 令牌。DELETE /v1/sessions/current 退出当前设备。
- PUT /v1/plans/{id}：id 为 UUID 或 32 位十六进制；base 是这条记录最近的 revision，新建用 0。payload 是单条任务的 ZX-1 密文对象，cipher 最长 262144 个 Base64 字符。传 null 表示删除，不是清空整个档案。旧版非 UUID 编号需在前端接入时建立映射。
- GET /v1/plans?after=0：只取当前账号最新状态，按修订号升序，每页至多 50 条。客户端成功保存整页后再推进游标至最后一项，持续读到空页。写入返回的修订号不能单独当拉取游标，否则可能漏掉其他设备的更新。
- 409 时事务回滚，保留本地编辑，重新拉取并由用户选择，禁止自动覆盖。删除标记继续保留。本表不是历史备份。
- 服务器校验封装而不解密，仍可见账号、记录编号、时间和大小。客户端上线前应校验解密结果、账号与记录绑定，并实现密钥安全配对、离线队列、冲突处理和删除恢复。示例只在同一进程共享一次性测试密码。
