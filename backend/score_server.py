#!/usr/bin/env python3
"""Танчики Онлайн — файловый сервер рекордов для 3XUI-SNI.

Запускается как systemd-сервис, слушает только localhost, а nginx
проксирует к нему запросы по пути /api/. Рекорды хранятся построчно
в файле scores.jsonl — его можно открыть, скопировать, удалить или
заменить, не трогая сам сайт.

  GET  /api/scores   -> {"scores": [...], "total": N}
  GET  /api/health   -> {"ok": true}
  POST /api/score    -> {"ok": true, "entry": {...}}
"""

import json
import os
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DATA_DIR = os.environ.get("TANKCITY_DATA", "/var/lib/3xui-sni")
SCORES_FILE = os.path.join(DATA_DIR, "scores.jsonl")
HOST = os.environ.get("TANKCITY_HOST", "127.0.0.1")
PORT = int(os.environ.get("TANKCITY_PORT", "9444"))

TOP_N = 50
MAX_BODY = 4096
MAX_SCORE = 10_000_000
MAX_LEVEL = 99
COMPACT_AFTER = 2000
COMPACT_KEEP = 200

_lock = threading.Lock()


def ensure_dir():
    os.makedirs(DATA_DIR, exist_ok=True)


def norm_name(raw):
    if not isinstance(raw, str):
        return "Игрок"
    name = " ".join(raw.split()).strip()[:16]
    return name or "Игрок"


def read_scores():
    rows = []
    try:
        with open(SCORES_FILE, "r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    item = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(item, dict):
                    continue
                try:
                    score = int(item.get("score") or 0)
                    level = int(item.get("level") or 1)
                except (TypeError, ValueError):
                    continue
                rows.append(
                    {
                        "name": norm_name(item.get("name")),
                        "score": max(0, min(score, MAX_SCORE)),
                        "level": max(1, min(level, MAX_LEVEL)),
                        "date": str(item.get("date") or ""),
                    }
                )
    except FileNotFoundError:
        pass
    rows.sort(key=lambda r: (-r["score"], r["date"]))
    return rows


def append_score(entry):
    ensure_dir()
    line = json.dumps(entry, ensure_ascii=False) + "\n"
    with open(SCORES_FILE, "a", encoding="utf-8") as fh:
        fh.write(line)
        fh.flush()

    # Изредка сжимаем файл, чтобы он не рос бесконечно.
    try:
        with open(SCORES_FILE, "r", encoding="utf-8") as fh:
            count = sum(1 for _ in fh)
    except FileNotFoundError:
        return
    if count > COMPACT_AFTER:
        best = read_scores()[:COMPACT_KEEP]
        tmp = SCORES_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            for row in best:
                fh.write(json.dumps(row, ensure_ascii=False) + "\n")
        os.replace(tmp, SCORES_FILE)


class Handler(BaseHTTPRequestHandler):
    server_version = "TankCityScores/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # без спама в journald на каждый запрос
        pass

    def _send(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/scores":
            with _lock:
                rows = read_scores()
            self._send(200, {"scores": rows[:TOP_N], "total": len(rows)})
        elif path == "/api/health":
            self._send(200, {"ok": True})
        else:
            self._send(404, {"error": "not found"})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/api/score":
            self._send(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._send(400, {"error": "bad length"})
            return
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send(400, {"error": "bad json"})
            return
        if not isinstance(data, dict):
            self._send(400, {"error": "bad payload"})
            return
        try:
            score = int(data.get("score") or 0)
            level = int(data.get("level") or 1)
        except (TypeError, ValueError):
            self._send(400, {"error": "bad score"})
            return
        now = datetime.now()
        entry = {
            "name": norm_name(data.get("name")),
            "score": max(0, min(score, MAX_SCORE)),
            "level": max(1, min(level, MAX_LEVEL)),
            "date": now.strftime("%d.%m.%Y"),
            "ts": int(now.timestamp()),
        }
        with _lock:
            append_score(entry)
        self._send(200, {"ok": True, "entry": {k: entry[k] for k in ("name", "score", "level", "date")}})


def main():
    ensure_dir()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"tankcity scores: http://{HOST}:{PORT}/api/scores", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
