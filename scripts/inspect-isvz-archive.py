#!/usr/bin/env python3
"""Inspect an official ISVZ ZIP without publishing its contents."""
import argparse
import json
import re
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

MAX_BYTES = 4 * 1024 * 1024 * 1024
SAMPLE_LIMIT = 64 * 1024 * 1024
CHUNK = 4 * 1024 * 1024

def top_level_keys(obj):
    return sorted(obj.keys()) if isinstance(obj, dict) else []

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--category", required=True)
    parser.add_argument("--url", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    request = urllib.request.Request(args.url, method="HEAD", headers={"User-Agent": "IPPM-ISVZ-Archive-Inspector/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        headers = dict(response.headers.items())
        declared_size = response.headers.get("Content-Length")
        if declared_size and int(declared_size) > MAX_BYTES:
            raise RuntimeError(f"Archive exceeds safety limit ({declared_size} bytes > {MAX_BYTES}).")
        final_url = response.geturl()

    report = {
        "category": args.category,
        "sourceUrl": args.url,
        "finalUrl": final_url,
        "httpContentType": headers.get("Content-Type"),
        "httpContentLength": int(declared_size) if declared_size else None,
        "acceptRanges": headers.get("Accept-Ranges"),
        "maxDownloadBytes": MAX_BYTES,
    }

    with tempfile.TemporaryDirectory(prefix="ippm-isvz-") as temp_dir:
        archive_path = Path(temp_dir) / "source.zip"
        request = urllib.request.Request(args.url, headers={"User-Agent": "IPPM-ISVZ-Archive-Inspector/1.0"})
        downloaded = 0
        with urllib.request.urlopen(request, timeout=120) as response, archive_path.open("wb") as target:
            while True:
                block = response.read(1024 * 1024)
                if not block:
                    break
                downloaded += len(block)
                if downloaded > MAX_BYTES:
                    raise RuntimeError(f"Download exceeded safety limit ({MAX_BYTES} bytes).")
                target.write(block)

        report["downloadedBytes"] = downloaded
        with zipfile.ZipFile(archive_path) as archive:
            entries = archive.infolist()
            report["zipEntries"] = [
                {"name": item.filename, "compressedBytes": item.compress_size, "uncompressedBytes": item.file_size}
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
                    data_match = re.search(r'"data"\s*:\s*\[', sample)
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

    Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if not report["dataArrayFound"] or not report["firstRecordParsed"]:
        raise RuntimeError("Could not verify the JSON root and first record within the 64 MiB sample limit.")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ISVZ inspection failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        sys.exit(1)
