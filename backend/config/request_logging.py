from logging import Filter
import re


_QUERY = re.compile(r"(\b[A-Z]+ /[^?\s]*)\?[^\s]*(\s+HTTP/\d(?:\.\d)?)")


class RequestQueryFilter(Filter):
    def filter(self, record):
        if record.name == "django.server":
            message = record.getMessage()
            sanitized = _QUERY.sub(r"\1\2", message)
            if sanitized != message:
                record.msg = sanitized
                record.args = ()
        return True
