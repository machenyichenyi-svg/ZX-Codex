"""只使用独立测试库的临时 schema；不请求任何外部地址。"""
import argparse
import os
from threading import Barrier
from concurrent.futures import ThreadPoolExecutor
from statistics import median, quantiles
from time import perf_counter
from uuid import uuid4

import psycopg
from psycopg.conninfo import make_conninfo
from fastapi.testclient import TestClient
from api import create_app, migrate, digest
from test_api import packet


def run(users, records):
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
            tokens=[uuid4().hex for _ in range(users)]
            with psycopg.connect(isolated) as seed:
                for token in tokens:
                    owner=uuid4()
                    seed.execute("INSERT INTO zx_accounts(id,name,password_hash,revision) VALUES (%s,%s,'fixture',%s)",
                                 (owner,owner.hex,records))
                    seed.execute("INSERT INTO zx_sessions VALUES (%s,%s,now()+interval '1 hour')",(digest(token),owner))
                    seed.execute("""INSERT INTO zx_plans(account_id,plan_id,revision,payload,extended)
                        SELECT %s,gen_random_uuid(),i,'{}'::jsonb,true FROM generate_series(1,%s) i""",(owner,records))
                seed.execute("ANALYZE zx_plans")
                if records:
                    explain = seed.execute("""EXPLAIN (ANALYZE, FORMAT JSON)
                        SELECT plan_id,revision,payload FROM zx_plans
                        WHERE account_id=%s AND revision>0 AND coalesce(extended,false)=false
                        ORDER BY revision LIMIT 50""",(owner,)).fetchone()[0][0]
                    scan=explain["Plan"]["Plans"][0]
                    print("empty channel:",scan.get("Index Name",scan["Node Type"]),
                          "filtered:",scan.get("Rows Removed by Filter",0),
                          "ms:",explain["Execution Time"])
            ready=Barrier(users)
            with TestClient(app) as client:
                def worker(token):
                    headers={"Authorization":"Bearer "+token}
                    samples = []
                    ready.wait(timeout=60)
                    for i in range(5):
                        data = packet()
                        start = perf_counter()
                        base=records+i if i else 0
                        client.put(plan,headers=headers,json=dict(base=base,payload=data)).raise_for_status()
                        rows = client.get("/v1/plans",headers=headers,params={"after":base}).raise_for_status().json()["items"]
                        samples.append((perf_counter()-start)*1000)
                        if len(rows)!=1 or rows[0]["revision"]!=records+i+1 or rows[0]["payload"]!=data:
                            raise RuntimeError("账号隔离或修订号异常")
                    return samples
                with ThreadPoolExecutor(max_workers=users) as pool:
                    values = sum(pool.map(worker,tokens),[])
                if hasattr(app.state,"pool"):
                    stats=app.state.pool.get_stats()
                    print("connections:",stats.get("connections_num"),"waits:",stats.get("requests_queued",0))
            print(f"{users} users, {records*users} existing rows, {len(values)} write/read pairs, median={median(values):.1f} ms, "
                  f"p95={quantiles(values,n=100,method='inclusive')[94]:.1f} ms")
        finally:
            db.execute("DROP SCHEMA "+schema+" CASCADE")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--users",type=int,choices=[4,10,20],default=4)
    parser.add_argument("--records",type=int,choices=[0,1000,5000],default=1000)
    args=parser.parse_args()
    run(args.users,args.records)
