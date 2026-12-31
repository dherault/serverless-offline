import decimal
import sys


def echo_handler(event, context):
    print("some log output")
    return event


def print_handler(event, context):
    print(event["text"], end="")
    return 1


def print_and_raise_handler(event, context):
    print(event["text"], end="")
    raise ValueError("boom")


def none_handler(event, context):
    return None


def zero_handler(event, context):
    return 0


def raise_handler(event, context):
    raise ValueError("boom")


def bytes_body_handler(event, context):
    return {"body": b"hello", "statusCode": 200}


def decimal_handler(event, context):
    return {"value": decimal.Decimal("1.5")}


# too large for a float
def huge_decimal_handler(event, context):
    return {"value": decimal.Decimal("1e400")}


def nan_handler(event, context):
    return {"value": float("nan")}


def exit_handler(event, context):
    sys.exit(1)


def exit_on_demand_handler(event, context):
    if event.get("exit"):
        sys.exit(1)
    return event
