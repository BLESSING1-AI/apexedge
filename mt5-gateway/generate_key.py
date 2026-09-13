#!/usr/bin/env python3
"""Generate a cryptographically secure MT5_GATEWAY_KEY."""
import secrets
import string

alphabet = string.ascii_letters + string.digits
key = "".join(secrets.choice(alphabet) for _ in range(48))
print("\nAdd this to your .env file:\n")
print(f"MT5_GATEWAY_KEY={key}\n")
