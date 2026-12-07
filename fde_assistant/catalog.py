import os

import httpx
from pydantic import ValidationError

from .schemas import Product


class ProductSourceError(RuntimeError):
    pass


def fetch_products() -> list[Product]:
    url = os.getenv(
        "JUICE_SHOP_API_URL",
        "http://127.0.0.1:3000/api/Products",
    )
    try:
        response = httpx.get(url, timeout=15)
        response.raise_for_status()
    except httpx.HTTPError as error:
        raise ProductSourceError("Could not retrieve products from Juice Shop.") from error

    try:
        payload = response.json()
    except ValueError as error:
        raise ProductSourceError("Juice Shop returned invalid product data.") from error

    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        raise ProductSourceError("Juice Shop returned an unexpected product response.")

    try:
        return [Product.model_validate(record) for record in payload["data"]]
    except ValidationError as error:
        raise ProductSourceError("Juice Shop returned a product with an invalid schema.") from error
