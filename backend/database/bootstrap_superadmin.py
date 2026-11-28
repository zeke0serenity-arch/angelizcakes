"""Create or update the initial SuperAdmin account before deployment.

Usage:
    python -m backend.database.bootstrap_superadmin
    python -m backend.database.bootstrap_superadmin --email owner@angelizcakes.com --password "..."
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import os
import re
import sys

from dotenv import load_dotenv
from prisma import Prisma
from werkzeug.security import generate_password_hash

SUPERADMIN_PERMISSIONS = [
    "manage_branches",
    "manage_admins",
    "manage_orders",
    "manage_inventory",
    "manage_services",
    "view_customers",
    "view_reports",
    "manage_system",
]


async def upsert_superadmin(email: str, password: str) -> None:
    normalized_email = email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", normalized_email):
        raise ValueError("A valid superadmin email address is required.")
    if len(password) < 12:
        raise ValueError("Superadmin password must be at least 12 characters.")

    db = Prisma()
    await db.connect()
    try:
        password_hash = generate_password_hash(password)
        existing = await db.superadmin.find_unique(where={"email": normalized_email})
        if existing is None:
            account = await db.superadmin.create(
                data={
                    "email": normalized_email,
                    "password": password_hash,
                    "permissions": SUPERADMIN_PERMISSIONS,
                    "mustChangePassword": False,
                }
            )
            print(f"Created SuperAdmin account #{account.id} ({account.email}).")
        else:
            account = await db.superadmin.update(
                where={"id": existing.id},
                data={
                    "password": password_hash,
                    "permissions": SUPERADMIN_PERMISSIONS,
                    "mustChangePassword": False,
                },
            )
            print(f"Updated SuperAdmin account #{account.id} ({account.email}).")
    finally:
        if db.is_connected():
            await db.disconnect()


def main() -> int:
    load_dotenv(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env"))
    parser = argparse.ArgumentParser(description="Bootstrap initial SuperAdmin credentials.")
    parser.add_argument("--email", default=os.getenv("SUPERADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.getenv("SUPERADMIN_PASSWORD", ""))
    args = parser.parse_args()

    email = args.email.strip() or input("SuperAdmin email: ").strip()
    password = args.password or getpass.getpass("SuperAdmin password (min 12 chars): ")

    try:
        asyncio.run(upsert_superadmin(email, password))
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
