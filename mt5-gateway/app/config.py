from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    mt5_gateway_key: str = "change_me"
    mt5_login: int | None = None
    mt5_server: str | None = None
    mt5_password: str | None = None
    mt5_path: str | None = None
    allowed_origins: str = "http://localhost:3000"
    default_trading_mode: str = "DISABLED"
    max_risk_percent: float = 1.0
    max_daily_loss_percent: float = 3.0
    max_positions: int = 5
    max_trades_per_day: int = 10
    max_lot_size: float = 2.0
    max_spread_points: float = 50.0
    min_rr: float = 1.5
    host: str = "0.0.0.0"
    port: int = 8000

    class Config:
        env_file = ".env"
        extra = "ignore"

    @property
    def origins_list(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
