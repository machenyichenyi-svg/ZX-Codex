import os
import smtplib
import ssl
from email.message import EmailMessage
from pathlib import Path


def configured_sender():
    if not os.getenv("ZX_SMTP_HOST"):
        return None
    host = os.environ["ZX_SMTP_HOST"]
    user = os.environ["ZX_SMTP_USER"]
    password = Path(os.environ["ZX_SMTP_PASSWORD_FILE"]).read_text().strip()
    if not user or not password:
        raise ValueError("邮件服务配置不完整")

    def send(address, code):
        message = EmailMessage()
        message["From"], message["To"] = user, address
        message["Subject"] = "知行 · 邮箱验证"
        message.set_content(f"验证码：{code}\n10 分钟内有效，请勿转发。如非本人操作，请忽略。")
        with smtplib.SMTP_SSL(host,465,timeout=5,context=ssl.create_default_context()) as smtp:
            smtp.login(user,password)
            smtp.send_message(message)
    return send
