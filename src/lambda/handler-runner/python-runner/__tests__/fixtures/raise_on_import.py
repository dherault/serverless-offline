# no trailing newline, the error must not end up on the same line
print("loading", end="")

raise ValueError("boom on import")


def handler(event, context):
    return event
