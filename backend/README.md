# 知行 v1.6.0 · 本机同步实验

独立后端，不会打开浏览器数据库、创建真实用户或上传本机档案。仅在本机回环地址使用虚构数据；不对公网或局域网开放。未实现生产限流、HTTPS、密钥配对、独立备份和密码恢复。前端仍是离线版。

## 运行与复验

在项目根目录使用 Python 3.12、Node 24+ 和 PostgreSQL 17。准备独立空测试库与有建表权限的测试用户。以下端口、库和用户名是示例。数据库密码用 PostgreSQL 密码文件或进程环境提供，不要写进源码或命令历史。

```powershell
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

## API 约定

- POST /v1/accounts 与 /v1/sessions：name、password。后端账号独立于本地账号。登录返回随机令牌，服务端仅存摘要，有效期 12 小时。后续使用 Authorization: Bearer 令牌。DELETE /v1/sessions/current 退出当前设备。
- PUT /v1/plans/{id}：id 为 UUID 或 32 位十六进制；base 是这条记录最近的 revision，新建用 0。payload 是单条任务的 ZX-1 密文对象，cipher 最长 262144 个 Base64 字符。传 null 表示删除，不是清空整个档案。旧版非 UUID 编号需在前端接入时建立映射。
- GET /v1/plans?after=0：只取当前账号最新状态，按修订号升序，每页至多 50 条。客户端成功保存整页后再推进游标至最后一项，持续读到空页。写入返回的修订号不能单独当拉取游标，否则可能漏掉其他设备的更新。
- 409 时事务回滚，保留本地编辑，重新拉取并由用户选择，禁止自动覆盖。删除标记继续保留。本表不是历史备份。
- 服务器校验封装而不解密，仍可见账号、记录编号、时间和大小。客户端上线前应校验解密结果、账号与记录绑定，并实现密钥安全配对、离线队列、冲突处理和删除恢复。示例只在同一进程共享一次性测试密码。
