"""Password-reset email via SMTP (standard library smtplib). Disabled unless SMTP_HOST is set."""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import get_settings

log = logging.getLogger("tasknest.mail")


def send_password_reset(to_email: str, name: str, url: str) -> bool:
    """Returns True if the email was handed to the SMTP server."""
    s = get_settings()
    if not s.smtp_host:
        return False
    msg = EmailMessage()
    msg["Subject"] = "Reset your TaskNest password"
    msg["From"] = s.smtp_from or s.smtp_username
    msg["To"] = to_email
    msg.set_content(
        f"Hi {name},\n\nWe received a request to reset your TaskNest password.\n"
        f"Open this link within 30 minutes to choose a new password:\n\n{url}\n\n"
        "If you didn't ask for this, you can ignore this email – your password won't change.\n\n– TaskNest"
    )
    try:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15) as smtp:
            if s.smtp_starttls:
                smtp.starttls(context=ssl.create_default_context())
            if s.smtp_username:
                smtp.login(s.smtp_username, s.smtp_password)
            smtp.send_message(msg)
        return True
    except (smtplib.SMTPException, OSError):
        log.exception("Could not send the password-reset email")
        return False
