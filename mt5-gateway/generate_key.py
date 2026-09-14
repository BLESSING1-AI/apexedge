import secrets
print("Put this in mt5-gateway/.env as MT5_GATEWAY_KEY")
print("AND in Vercel env as MT5_GATEWAY_KEY (same value)")
print()
print(secrets.token_urlsafe(32))
