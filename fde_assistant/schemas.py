from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class Product(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore", populate_by_name=True)

    id: int
    name: str
    description: str
    price: Annotated[Decimal, Field(ge=0, decimal_places=2)]
    deluxe_price: Annotated[
        Decimal,
        Field(ge=0, decimal_places=2, alias="deluxePrice"),
    ]
    image: str


class AssistantRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    question: Annotated[str, Field(min_length=1, max_length=2000)]


class AssistantDraft(BaseModel):
    answer: str
    product_ids: list[int]
    answerable: bool
    in_scope: bool


class AssistantResponse(BaseModel):
    answer: str
    products: list[Product]
    answerable: bool
