from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_root():
    r = client.get("/")
    assert r.status_code == 200
    assert r.json()["service"] == "ApexEdge MT5 Gateway"

def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    data = r.json()
    assert "status" in data
    assert "mt5_connected" in data

def test_account_requires_auth():
    r = client.get("/api/account")
    assert r.status_code == 401
