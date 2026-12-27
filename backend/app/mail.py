"""Sign-up codes, sent over SMTP. Without SMTP_USER and SMTP_PASSWORD (local runs, CI) accounts need no code."""

import asyncio
import logging
import os
import secrets
import smtplib
from email.message import EmailMessage

from .auth import sha
from .db import pool, rate_limit
from .guards import Refusal

MINUTES, TRIES, RESEND_SECONDS = 10, 5, 60


def enabled() -> bool:
    return bool(os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD"))


def _send(to: str, code: str) -> None:
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = f"{code} is your Twiggy code", f"Twiggy <{os.environ['SMTP_USER']}>", to
    msg.set_content(f"Your Twiggy code is {code}\n\nIt works for {MINUTES} minutes. If you did not sign up for Twiggy, ignore this email.")
    with smtplib.SMTP_SSL(os.getenv("SMTP_HOST", "smtp.gmail.com"), 465, timeout=10) as s:
        s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"].replace(" ", ""))  # Google shows app passwords with spaces
        s.send_message(msg)


async def send_code(user_id: int, email: str) -> bool:
    """False if a code went out less than a minute ago; that one still works."""
    if await pool().fetchval("SELECT sent_at > now() - $2 * interval '1 second' FROM email_codes WHERE user_id = $1", user_id, RESEND_SECONDS):
        return False
    await rate_limit(f"mail:{email}", 5, 3600)  # nobody can flood someone else's inbox
    await rate_limit("mail:all", int(os.getenv("MAIL_PER_DAY", "400")), 86400)  # Gmail stops at 500
    code = f"{secrets.randbelow(10**6):06}"
    try:
        await asyncio.to_thread(_send, email, code)
    except (OSError, smtplib.SMTPException) as e:
        logging.getLogger("uvicorn.error").error("Sign-up code not sent: %s", type(e).__name__)
        raise Refusal("EMAIL_NOT_SENT", "We could not send the code. Check the email address, then try again.") from None
    await pool().execute(
        "INSERT INTO email_codes (user_id, hash, expires_at) VALUES ($1, $2, now() + $3 * interval '1 minute') "
        "ON CONFLICT (user_id) DO UPDATE SET hash = EXCLUDED.hash, expires_at = EXCLUDED.expires_at, sent_at = now(), tries = 0",
        user_id, sha(code), MINUTES)
    return True


async def check_code(user_id: int, code: str) -> None:
    # The try is counted before the code is compared, so parallel guesses cannot get past the limit.
    right = await pool().fetchval("UPDATE email_codes SET tries = tries + 1 WHERE user_id = $1 AND tries < $2 AND expires_at > now() "
                                  "RETURNING hash = $3", user_id, TRIES, sha(code))
    if not right:
        raise Refusal("BAD_CODE", "That code is wrong. Check it and try again." if right is False
                      else "That code no longer works. Ask for a new one.")
    async with pool().acquire() as conn, conn.transaction():
        await conn.execute("UPDATE users SET verified = true WHERE id = $1", user_id)
        await conn.execute("DELETE FROM email_codes WHERE user_id = $1", user_id)
