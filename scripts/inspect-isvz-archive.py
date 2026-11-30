#!/usr/bin/env python3
"""Inspect an official ISVZ ZIP without publishing its contents."""
import argparse
import json
import re
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

MAX_BYTES = 4 * 1024 * 1024 * 1024
SAMPLE_LIMIT = 64 * 1024 * 1024
CHUNK = 4 * 1024 * 1024
USER_AGENT = "IPPM-ISVZ-Archive-Inspector/1.1"
RETRY_DELAYS = (5, 15, 30)
DOWNLOAD_TIMEOUT = 120


def top_level_keys(obj):
    return sorted(obj.keys()) if isinstance(obj, dict) else []


def inspect_headers(url):
    """HEAD is advisory only: some public file hosts do not implement it."""
    request = urllib.request.Request(
        url, method="HEAD",
        headers={"User-Agent": USER_AGENT, "Accept-Encoding": "identity"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            headers = dict(response.headers.items())
            declared_size = response.headers.get("Content-Length")
            if declared_size and int(declared_size) > MAX_BYTES:
                raise RuntimeError(
                    f"Archive exceeds safety limit ({declared_size} bytes > {MAX_BYTES})."
                )
            return {
                "finalUrl": response.geturl(),
                "httpContentType": headers.get("Content-Type"),
                "httpContentLength": int(declared_size) if declared_size else None,
                "acceptRanges": headers.get("Accept-Ranges"),
                "headRequest": "success",
            }
    except RuntimeError:
        raise
    except Exception as exc:
        return {
            "finalUrl": url,
            "headRequest": "unavailable; proceeding with bounded GET",
            "headError": f"{type(exc).__name__}: {exc}",
        }


def download_archive(url, destination):
    """Retry transient failures; restart a partial download from byte zero."""
    attempts = len(RETRY_DELAYS) + 1
    last_error = None
    for attempt in range(1, attempts + 1):
        downloaded = 0
        request = urllib.request.Request(
            url, headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/zip,application/octet-stream,*/*",
                "Accept-Encoding": "identity",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=DOWNLOAD_TIMEOUT) as response:
                final_url = response.geturl()
                content_type = response.headers.get("Content-Type")
                declared_size = response.headers.get("Content-Length")
                if declared_size and int(declared_size) > MAX_BYTES:
                    raise RuntimeError(
                        f"Archive exceeds safety limit ({declared_size} bytes > {MAX_BYTES})."
                    )
                with destination.open("wb") as target:
                    while True:
                        block = response.read(1024 * 1024)
                        if not block:
                            break
                        downloaded += len(block)
                        if downloaded > MAX_BYTES:
                            raise RuntimeError(
                                f"Download exceeded safety limit ({MAX_BYTES} bytes)."
                            )
                        target.write(block)
            return {
                "downloadedBytes": downloaded,
                "downloadAttempts": attempt,
                "downloadFinalUrl": final_url,
                "downloadContentType": content_type,
                "downloadDeclaredBytes": int(declared_size) if declared_size else None,
            }
        except RuntimeError:
            destination.unlink(missing_ok=True)
            raise
        except Exception as exc:
            destination.unlink(missing_ok=True)
            last_error = exc
            if isinstance(exc, urllib.error.HTTPError) and exc.code not in (408, 429, 500, 502, 503, 504):
                raise
            if attempt < attempts:
                delay = RETRY_DELAYS[attempt - 1]
                print(
                    f"Download attempt {attempt}/{attempts} failed: "
                    f"{type(exc).__name__}: {exc}; retrying in {delay}s",
                    file=sys.stderr,
                )
                time.sleep(delay)
    raise RuntimeError(
        f"Download failed after {attempts} attempts: "
        f"{type(last_error).__name__}: {last_error}"
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--category", required=True)
    parser.add_argument("--url", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    report = {
        "category": args.category,
        "sourceUrl": args.url,
        "maxDownloadBytes": MAX_BYTES,
        "sampleLimitBytes": SAMPLE_LIMIT,
    }
    report.update(inspect_headers(args.url))

    with tempfile.TemporaryDirectory(prefix="ippm-isvz-") as temp_dir:
        archive_path = Path(temp_dir) / "source.zip"
        report.update(download_archive(args.url, archive_path))

        with zipfile.ZipFile(archive_path) as archive:
            entries = archive.infolist()
            report["zipEntries"] = [
                {
                    "name": item.filename,
                    "compressedBytes": item.compress_size,
                    "uncompressedBytes": item.file_size,
                }
                for item in entries
            ]
            json_entries = [item for item in entries if item.filename.lower().endswith(".json")]
            if len(json_entries) != 1:
                raise RuntimeError(f"Expected exactly one JSON member, found {len(json_entries)}.")
            member = json_entries[0]
            report["jsonMember"] = member.filename
            report["jsonCompressedBytes"] = member.compress_size
            report["jsonUncompressedBytes"] = member.file_size

            with archive.open(member) as source:
                buffer = bytearray()
                first_record = None
                root_metadata = None
                while len(buffer) < SAMPLE_LIMIT:
                    block = source.read(min(CHUNK, SAMPLE_LIMIT - len(buffer)))
                    if not block:
                        break
                    buffer.extend(block)
                    sample = buffer.decode("utf-8-sig", errors="strict")
                    data_match = re.search(r'"data"\\s*:\\s*\\[', sample)
                    if data_match and root_metadata is None:
                        prefix = sample[:data_match.start()].rstrip()
                        if prefix.endswith(","):
                            prefix = prefix[:-1]
                        root_metadata = json.loads(prefix + "}")
                    if data_match and first_record is None:
                        start = data_match.end()
                        while start < len(sample) and sample[start].isspace():
                            start += 1
                        if start < len(sample) and sample[start] == "{":
                            try:
                                first_record, _ = json.JSONDecoder().raw_decode(sample, start)
                            except json.JSONDecodeError:
                                pass
                    if root_metadata is not None and first_record is not None:
                        break

                report["jsonEncoding"] = "UTF-8"
                report["rootMetadataKeys"] = top_level_keys(root_metadata)
                if isinstance(root_metadata, dict):
                    for key in ("obdobi_od", "obdobi_do", "verze"):
                        if key in root_metadata and isinstance(root_metadata[key], (str, int, float, bool)):
                            report[key] = root_metadata[key]
                report["dataArrayFound"] = root_metadata is not None
                report["firstRecordTopLevelKeys"] = top_level_keys(first_record)
                report["firstRecordParsed"] = first_record is not None
                report["sampleBytesRead"] = len(buffer)

    Path(args.output).write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\\n",
        encoding="utf-8",
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report["dataArrayFound"] or not report["firstRecordParsed"]:
        raise RuntimeError(
            "Could not verify the JSON root and first record within the 64 MiB sample limit."
        )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ISVZ inspection failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
