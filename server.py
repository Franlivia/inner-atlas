"""本机年度手记服务。运行 python3 server.py 后，使用终端显示的地址打开手记。"""

import datetime
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib import error, parse, request


ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
PORT = 47837
URL = f"http://{HOST}:{PORT}"
SERVICE = "inner-atlas-2027-" + hashlib.sha256(os.fsencode(ROOT)).hexdigest()[:20]
DATA_FILE = ROOT / "我的手记" / "年度记录.json"
LOCK = threading.Lock()
MAX_REQUEST = 64 * 1024 * 1024
STATIC_TYPES = {".js", ".css", ".webp", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".woff", ".woff2"}
DAY_IDS = {f"m{i}" for i in range(1, 15)} | {f"d{i}" for i in range(1, 10)} | {f"e{i}" for i in range(1, 8)} | {"c5"}
VALID_IDS = {"day": DAY_IDS, "month": {"c4"}, "compass": {"c1", "c2", "c3", "c6"}}


class InvalidData(ValueError):
    pass


def check_period(scope, period):
    if not isinstance(period, str):
        raise InvalidData("记录日期必须是文本。")
    if scope == "compass" and period == "2027":
        return
    if scope == "month" and re.fullmatch(r"2027-(0[1-9]|1[0-2])", period):
        return
    if scope == "day" and re.fullmatch(r"2027-[0-9]{2}-[0-9]{2}", period):
        try:
            datetime.date.fromisoformat(period)
            return
        except ValueError:
            pass
    raise InvalidData("记录日期超出范围或格式无效。")


def check_field(scope, field, value):
    if not isinstance(field, str) or field not in VALID_IDS[scope] or not isinstance(value, str):
        raise InvalidData("记录字段或内容格式无效。")
    try:
        value.encode("utf-8")
    except UnicodeError as exc:
        raise InvalidData("记录含有无法保存的字符。") from exc


def validate_batch(batch):
    if not isinstance(batch, dict) or not isinstance(batch.get("entries"), list):
        raise InvalidData("需要提供一组记录。")
    if not isinstance(batch.get("fillOnly", False), bool):
        raise InvalidData("补充模式参数无效。")
    for item in batch["entries"]:
        if not isinstance(item, dict):
            raise InvalidData("记录格式无效。")
        scope = item.get("scope")
        if not isinstance(scope, str) or scope not in VALID_IDS:
            raise InvalidData("记录类别无效。")
        check_period(scope, item.get("period"))
        check_field(scope, item.get("id"), item.get("value"))


def empty_records():
    return {"days": {}, "months": {}, "compass": {}}


def verify_records(records):
    if not isinstance(records, dict) or records.keys() != {"days", "months", "compass"}:
        raise InvalidData("记录文件结构不完整。")
    for scope, key in [("day", "days"), ("month", "months"), ("compass", "compass")]:
        if not isinstance(records[key], dict):
            raise InvalidData("记录文件结构无效。")
        periods = {"2027": records[key]} if scope == "compass" else records[key]
        for period, fields in periods.items():
            check_period(scope, period)
            if not isinstance(fields, dict):
                raise InvalidData("记录文件结构无效。")
            for field, value in fields.items():
                check_field(scope, field, value)


def load_records():
    try:
        raw = DATA_FILE.read_text(encoding="utf-8")
    except FileNotFoundError:
        return empty_records()
    records = json.loads(raw)
    verify_records(records)
    return records


def write_records(records):
    folder = DATA_FILE.parent
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", prefix=".保存中 ", dir=folder, delete=False) as temp:
            temp_path = Path(temp.name)
            json.dump(records, temp, ensure_ascii=False, indent=2)
            temp.write("\n")
            temp.flush()
            os.fsync(temp.fileno())
        os.replace(temp_path, DATA_FILE)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)


def apply_batch(batch):
    validate_batch(batch)
    with LOCK:
        records = load_records()
        changed = False
        for item in batch["entries"]:
            scope, period, field, text = (item[key] for key in ("scope", "period", "id", "value"))
            if scope == "compass":
                fields = records["compass"]
            else:
                collection = records["days" if scope == "day" else "months"]
                fields = collection.get(period, {})
            old = fields.get(field, "")
            if batch.get("fillOnly") and (old.strip() or not text.strip()):
                continue
            if old == text:
                continue
            if text:
                fields[field] = text
            else:
                fields.pop(field, None)
            if scope != "compass":
                if fields:
                    collection[period] = fields
                else:
                    collection.pop(period, None)
            changed = True
        if changed:
            write_records(records)


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, payload, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(payload)

    def json_reply(self, status, value):
        self.reply(status, json.dumps(value, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def fail(self, status, message):
        self.json_reply(status, {"error": message})

    def local_host(self):
        hosts = self.headers.get_all("Host") or []
        if len(hosts) != 1 or hosts[0] not in {f"{HOST}:{PORT}", f"localhost:{PORT}"}:
            self.fail(HTTPStatus.FORBIDDEN, "请使用本机手记地址。")
            return False
        return True

    def do_GET(self):
        if not self.local_host():
            return
        path = parse.unquote(self.path.split("?", 1)[0])
        if path == "/api/status":
            self.json_reply(200, {"service": SERVICE})
            return
        if path == "/api/records":
            try:
                with LOCK:
                    records = load_records()
            except (ValueError, OSError, RecursionError):
                self.fail(500, "本地记录文件读取失败，请检查「我的手记/年度记录.json」。")
                return
            self.json_reply(200, records)
            return
        if path == "/":
            path = "/index.html"
        if not re.fullmatch(r"/[\w -]+\.[A-Za-z0-9]+", path):
            self.fail(404, "找不到该页面。")
            return
        asset = ROOT / path[1:]
        if (path != "/index.html" and asset.suffix.lower() not in STATIC_TYPES) or asset.is_symlink():
            self.fail(404, "找不到该页面。")
            return
        try:
            payload = asset.read_bytes()
        except (OSError, ValueError):
            self.fail(404, "找不到该页面。")
            return
        if path == "/index.html":
            marker = b'<meta name="inner-atlas-storage" content="loopback-file-v1">'
            payload = payload.replace(b"</head>", marker + b"</head>", 1)
        content_type = mimetypes.guess_type(asset.name)[0] or "application/octet-stream"
        if asset.suffix.lower() in (".css", ".js", ".html"):
            content_type += "; charset=utf-8"
        self.reply(200, payload, content_type)

    def do_POST(self):
        if not self.local_host():
            return
        origin = self.headers.get_all("Origin")
        if (origin and origin != ["http://" + self.headers["Host"]]) or self.headers.get("Sec-Fetch-Site") in {"cross-site", "same-site"}:
            self.fail(403, "仅支持从当前手记页面保存。")
            return
        if self.path != "/api/entries":
            self.fail(404, "找不到该操作。")
            return
        if self.headers.get_content_type() != "application/json":
            self.fail(415, "记录需要使用 JSON 格式。")
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
            if length < 0 or length > MAX_REQUEST:
                self.fail(413, "本次提交的数据过大。")
                return
            batch = json.loads(self.rfile.read(length).decode("utf-8"))
            validate_batch(batch)
        except (ValueError, RecursionError):
            self.fail(400, "提交的记录或日期格式无效。")
            return
        try:
            apply_batch(batch)
        except (OSError, ValueError, RecursionError):
            self.fail(500, "保存失败。请检查「我的手记」文件夹权限和年度记录文件，然后重试。")
            return
        self.json_reply(200, {"ok": True})


def status_matches():
    client = request.build_opener(request.ProxyHandler({}))
    try:
        with client.open(URL + "/api/status", timeout=0.6) as response:
            return json.loads(response.read(512)) == {"service": SERVICE}
    except (OSError, error.URLError, ValueError):
        return False


def open_journal():
    if not status_matches():
        proc = subprocess.Popen(
            [sys.executable, "-B", str(Path(__file__).resolve())],
            cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, start_new_session=os.name == "posix", close_fds=True
        )
        for _ in range(40):
            if status_matches():
                break
            if proc.poll() is not None:
                # A simultaneous launch may already be binding the same port.
                time.sleep(0.15)
                if status_matches():
                    break
                raise SystemExit(f"手记服务未能启动，请检查本机端口 {PORT} 是否已被其他程序占用。")
            time.sleep(0.10)
        else:
            raise SystemExit("打开手记超时，请再双击一次启动器。")
    if not webbrowser.open(URL + "/"):
        print(f"请在浏览器打开 {URL}/")
    return 0


if __name__ == "__main__":
    if sys.argv[1:] == ["--open"]:
        sys.exit(open_journal())
    with ThreadingHTTPServer((HOST, PORT), Handler) as server:
        print(f"打开 {URL}/ 进入手记。按 Ctrl+C 停止。", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
