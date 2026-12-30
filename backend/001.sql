CREATE TABLE IF NOT EXISTS zx_accounts (
    id uuid PRIMARY KEY,
    name text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    revision bigint NOT NULL DEFAULT 0
);
ALTER TABLE zx_accounts ADD COLUMN IF NOT EXISTS key_check jsonb;
ALTER TABLE zx_accounts ADD COLUMN IF NOT EXISTS generation uuid;
ALTER TABLE zx_accounts ADD COLUMN IF NOT EXISTS verified_email boolean;
CREATE TABLE IF NOT EXISTS zx_mail (
    recipient bytea NOT NULL,
    purpose text NOT NULL,
    proof bytea NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY(recipient,purpose)
);
CREATE TABLE IF NOT EXISTS zx_attempts (
    subject bytea PRIMARY KEY,
    attempts integer NOT NULL,
    until_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS zx_sessions (
    digest bytea PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES zx_accounts ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS zx_session_expiry ON zx_sessions(expires_at);
ALTER TABLE zx_sessions ADD COLUMN IF NOT EXISTS public_id uuid DEFAULT gen_random_uuid();
ALTER TABLE zx_sessions ADD COLUMN IF NOT EXISTS device text DEFAULT '未知设备';
ALTER TABLE zx_sessions ADD COLUMN IF NOT EXISTS security_notice boolean DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS zx_public_session ON zx_sessions(public_id);
CREATE TABLE IF NOT EXISTS zx_plans (
    account_id uuid NOT NULL REFERENCES zx_accounts ON DELETE CASCADE,
    plan_id uuid NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    payload jsonb, -- NULL 是删除标记，使离线设备也能收到删除事件
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, plan_id),
    UNIQUE (account_id, revision)
);
ALTER TABLE zx_plans ADD COLUMN IF NOT EXISTS discarded jsonb;
-- v1.8 备份恢复时缺失该列，以 NULL 表示旧计划通道。
ALTER TABLE zx_plans ADD COLUMN IF NOT EXISTS extended boolean DEFAULT false;
-- 与旧数据 NULL 视为普通通道的查询保持一致。
CREATE INDEX IF NOT EXISTS zx_channel_changes ON zx_plans
    (account_id, (coalesce(extended,false)), revision);
CREATE INDEX IF NOT EXISTS zx_attempt_expiry ON zx_attempts(until_at);
CREATE INDEX IF NOT EXISTS zx_mail_expiry ON zx_mail(expires_at);
CREATE INDEX IF NOT EXISTS zx_session_owner ON zx_sessions(account_id);
