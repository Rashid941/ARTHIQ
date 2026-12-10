import phonenumbers
from phonenumbers.phonenumberutil import NumberParseException


def normalize_e164_phone(value: str) -> str:
    candidate = value.strip()
    if not candidate.startswith("+"):
        raise ValueError("Enter a phone number with its international country code.")

    try:
        parsed = phonenumbers.parse(candidate, None)
    except NumberParseException as error:
        raise ValueError("Enter a valid international phone number.") from error

    if parsed.extension or not phonenumbers.is_valid_number(parsed):
        raise ValueError("Enter a valid international phone number.")

    return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
