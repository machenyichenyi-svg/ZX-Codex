import os
import sys
from pathlib import Path

os.environ["PGPASSWORD"] = Path("/run/secrets/db_password").read_text().strip()
if sys.argv[1:] == ["backup"]:
    os.execv(sys.executable,[sys.executable,"backend/maintenance.py"])
if sys.argv[1:] != ["api"]:
    raise SystemExit("unknown service")

import uvicorn
from api import create_app, migrate

app = create_app()
migrate(os.environ["ZX_DATABASE_URL"])
proxy = os.getenv("ZX_LOCAL_PROXY")=="1"
uvicorn.run(app,host="127.0.0.1" if proxy else "0.0.0.0",port=8761,
            access_log=False,proxy_headers=proxy,forwarded_allow_ips="127.0.0.1")
