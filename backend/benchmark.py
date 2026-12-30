"""只使用独立测试库的临时 schema；不请求任何外部地址。"""
import os
from concurrent.futures import ThreadPoolExecutor
from statistics import median, quantiles
from time import perf_counter
from uuid import uuid4

import psycopg
from psycopg.conninfo import make_conninfo
from fastapi.testclient import TestClient
from api import create_app, migrate
from test_api import packet


def run():
    url = os.environ["ZX_TEST_DATABASE_URL"]
    if url==os.getenv("ZX_DATABASE_URL") or os.getenv("ZX_SMTP_HOST"):
        raise RuntimeError("请使用独立测试库、关闭邮件")
    schema = "bench_"+uuid4().hex
    isolated = make_conninfo(url,options="-c search_path="+schema)
    with psycopg.connect(url,autocommit=True) as db:
        db.execute("CREATE SCHEMA "+schema)
        try:
            migrate(isolated)
            app = create_app(isolated)
            plan = "/v1/plans/"+uuid4().hex
            def worker(_):
                with TestClient(app) as client:
                    user = dict(name=uuid4().hex,password=uuid4().hex)
                    client.post("/v1/accounts",json=user).raise_for_status()
                    token = client.post("/v1/sessions",json=user).raise_for_status().json()["token"]
                    client.headers["Authorization"]="Bearer "+token
                    samples = []
                    for base in range(5):
                        data = packet()
                        start = perf_counter()
                        client.put(plan,json=dict(base=base,payload=data)).raise_for_status()
                        rows = client.get("/v1/plans",params={"after":base}).raise_for_status().json()["items"]
                        samples.append((perf_counter()-start)*1000)
                        if len(rows)!=1 or rows[0]["revision"]!=base+1 or rows[0]["payload"]!=data:
                            raise RuntimeError("账号隔离或修订号异常")
                    return samples
            with ThreadPoolExecutor(max_workers=4) as pool:
                values = sum(pool.map(worker,range(4)),[])
            print(f"4 users, {len(values)} write/read pairs, median={median(values):.1f} ms, "
                  f"p95={quantiles(values,n=100,method='inclusive')[94]:.1f} ms")
        finally:
            db.execute("DROP SCHEMA "+schema+" CASCADE")


if __name__=="__main__":
    run()
