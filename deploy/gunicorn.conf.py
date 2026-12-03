import os
from threading import Thread

from backend.retention import run_periodically

bind = "0.0.0.0:" + os.environ.get("PORT", "8000")
# A single threaded worker shares the in-memory limits across requests.
workers = 1
threads = 4
accesslog = None


def post_worker_init(worker):
    Thread(target=run_periodically, daemon=True).start()
