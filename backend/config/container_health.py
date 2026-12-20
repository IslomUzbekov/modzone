import os
from urllib.request import Request, urlopen

host = os.environ["ALLOWED_HOSTS"].split(",")[0].strip()
request = Request("http://127.0.0.1:8000/health/ready/", headers={"Host": host, "X-Forwarded-Proto": "https"})
with urlopen(request, timeout=3) as response:
    if response.status != 200:
        raise SystemExit(1)
