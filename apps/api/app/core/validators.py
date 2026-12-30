from __future__ import annotations

import re

EMAIL_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$")
HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")

# Common ISO 4217 currency codes supported out of the box (extendable per tenant policy)
ISO_4217_CURRENCIES: frozenset[str] = frozenset(
    {
        "AED", "ARS", "AUD", "BDT", "BHD", "BRL", "CAD", "CHF", "CLP", "CNY",
        "COP", "CZK", "DKK", "EGP", "EUR", "GBP", "HKD", "HUF", "IDR", "ILS",
        "INR", "JPY", "KRW", "KWD", "LKR", "MXN", "MYR", "NGN", "NOK", "NZD",
        "OMR", "PEN", "PHP", "PKR", "PLN", "QAR", "RON", "RUB", "SAR", "SEK",
        "SGD", "THB", "TRY", "TWD", "UAH", "USD", "VND", "ZAR",
    }
)


def validate_email_value(value: str | None, *, required: bool = False) -> str | None:
    if value is None:
        if required:
            raise ValueError("Email address is required.")
        return None
    cleaned = value.strip().lower()
    if not cleaned:
        if required:
            raise ValueError("Email address is required.")
        return None
    if len(cleaned) > 255 or ".." in cleaned or not EMAIL_RE.match(cleaned):
        raise ValueError("Enter a valid email address (e.g. name@company.com).")
    return cleaned


def validate_currency_value(value: str | None, *, required: bool = True) -> str | None:
    if value is None:
        if required:
            raise ValueError("Currency code is required.")
        return None
    cleaned = value.strip().upper()
    if not cleaned:
        if required:
            raise ValueError("Currency code is required.")
        return None
    if cleaned not in ISO_4217_CURRENCIES:
        raise ValueError(
            f"Unsupported ISO 4217 currency code '{cleaned}'. Use a valid 3-letter code such as IDR, USD, EUR, or SGD."
        )
    return cleaned


def validate_hex_color_value(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not HEX_COLOR_RE.match(cleaned):
        raise ValueError("Color must be a valid 6-digit hex code (e.g. #1d4ed8).")
    return cleaned
