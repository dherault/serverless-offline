import io
import sys

# buffers the output, regardless of "python -u"
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

raise ValueError("boom on import")
