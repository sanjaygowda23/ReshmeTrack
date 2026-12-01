from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator

import config

Market = Literal['Ramanagara', 'Siddlaghatta', 'Kollegal', 'Kolar']
Variety = Literal['BV', 'CB']


class Rate(BaseModel):
    auction_date: date
    market: Market
    variety: Variety
    min_price: float = Field(gt=0, le=10000, allow_inf_nan=False)
    avg_price: float = Field(gt=0, le=10000, allow_inf_nan=False)
    max_price: float = Field(gt=0, le=10000, allow_inf_nan=False)
    arrival_mt: float | None = Field(default=None, ge=0, le=10000, allow_inf_nan=False)

    @model_validator(mode='after')
    def check(self):
        if not self.min_price <= self.avg_price <= self.max_price:
            raise ValueError('Prices must satisfy min <= avg <= max')
        if self.auction_date > config.today():
            raise ValueError('Auction date is in the future')
        return self


class Alert(BaseModel):
    market: Market = 'Ramanagara'
    variety: Variety
    threshold: float = Field(gt=0, le=10000, allow_inf_nan=False)


class RateEdit(BaseModel):
    """Names the entry as it was loaded, so two administrators cannot silently overwrite each other."""
    auction_date: date
    market: Market
    variety: Variety
    updated_at: str
    rate: Rate
