"""Create an account from the command line – the supported way to add the first coordinator (and faculty accounts).

    python -m app.scripts.create_user --role faculty --name "Dr. Jane Doe" --email jane@college.edu \
        --department "Computer Science" --designation "Professor"

The password is prompted for (never passed on the command line, so it doesn't end up in shell history).
"""
import argparse
import getpass
import sys

from sqlalchemy import func, select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import User


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Create a TaskNest user account.")
    p.add_argument("--role", choices=["coordinator", "faculty", "panel", "leader", "student"], required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--email", required=True)
    p.add_argument("--department", default="")
    p.add_argument("--designation", default="")
    p.add_argument("--roll-no", default="")
    args = p.parse_args(argv)

    password = getpass.getpass("Password (min 6 chars, letters and numbers): ")
    if len(password) < 6 or not any(c.isdigit() for c in password) or not any(c.isalpha() for c in password):
        print("Password must be at least 6 characters and include letters and numbers.", file=sys.stderr)
        return 1
    if getpass.getpass("Repeat password: ") != password:
        print("Passwords do not match.", file=sys.stderr)
        return 1

    email = args.email.strip().lower()
    with SessionLocal() as db:
        if db.scalar(select(User.id).where(func.lower(User.email) == email)):
            print(f"An account with {email} already exists.", file=sys.stderr)
            return 1
        user = User(name=args.name.strip(), email=email, password_hash=hash_password(password), role=args.role,
                    department=args.department.strip(), designation=args.designation.strip(), roll_no=args.roll_no.strip(), skills=[])
        db.add(user)
        db.commit()
        print(f"Created {args.role} account {email} (id {user.id}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
