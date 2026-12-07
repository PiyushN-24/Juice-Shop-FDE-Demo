from .catalog import fetch_products
from .vector_store import index_products


def main() -> None:
    products = fetch_products()
    indexed_count = index_products(products)
    print(f"Indexed {indexed_count} Juice Shop products in ChromaDB.")


if __name__ == "__main__":
    main()
