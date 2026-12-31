import io
import sys

# buffers the output, regardless of "python -u"
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")


def echo_handler(event, context):
    print("some log output")
    return event


def raise_handler(event, context):
    raise ValueError("boom")
