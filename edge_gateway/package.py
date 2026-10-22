#!/usr/bin/env python3
"""
WVM Edge Gateway Package Builder
Bundles installer scripts, service templates, network utilities, and aggregator source
into a standalone, self-contained distributable archive (wvm-edge-gateway-v2.0.tar.gz).
"""

import os
import sys
import tarfile
import shutil
import tempfile

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EDGE_GATEWAY_DIR = os.path.join(BASE_DIR, "edge_gateway")
DATA_AGGREGATOR_DIR = os.path.join(BASE_DIR, "data_aggregator")
OUTPUT_ARCHIVE = os.path.join(EDGE_GATEWAY_DIR, "wvm-edge-gateway-v2.0.tar.gz")

IGNORE_DIRS = {"__pycache__", "venv", ".git", ".idea", ".vscode"}
IGNORE_EXTS = {".pyc", ".pyo", ".pyd", ".tar", ".gz", ".zip"}
IGNORE_FILES = {".env", "wvm-edge-gateway-v2.0.tar.gz"}  # Exclude local environment configs and existing archives


def copy_filtered(src_dir, dst_dir):
    """Recursively copy directory excluding virtualenvs, caches, and temp files."""
    os.makedirs(dst_dir, exist_ok=True)
    for root, dirs, files in os.walk(src_dir):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        rel_path = os.path.relpath(root, src_dir)
        target_dir = os.path.join(dst_dir, rel_path) if rel_path != "." else dst_dir
        os.makedirs(target_dir, exist_ok=True)

        for f in files:
            ext = os.path.splitext(f)[1].lower()
            if ext in IGNORE_EXTS or f in IGNORE_FILES:
                continue
            src_file = os.path.join(root, f)
            dst_file = os.path.join(target_dir, f)
            shutil.copy2(src_file, dst_file)


def build_package():
    print("=================================================================")
    print("       BUILDING WVM EDGE GATEWAY STANDALONE PACKAGE             ")
    print("=================================================================")
    temp_dir = tempfile.mkdtemp(prefix="wvm_edge_pkg_")
    stage_dir = os.path.join(temp_dir, "wvm-edge-gateway")
    os.makedirs(stage_dir, exist_ok=True)

    try:
        # 1. Copy install scripts and templates
        print("[1/4] Copying installer scripts and service templates...")
        for item in ["install.sh", "uninstall.sh", "healthcheck.sh", "setup_hotspot.sh", "README.md", "TUTORIAL.md"]:
            src = os.path.join(EDGE_GATEWAY_DIR, item)
            if os.path.exists(src):
                shutil.copy2(src, stage_dir)

        # Copy templates directory
        templates_src = os.path.join(EDGE_GATEWAY_DIR, "templates")
        if os.path.exists(templates_src):
            shutil.copytree(templates_src, os.path.join(stage_dir, "templates"))

        # 2. Copy data_aggregator source code into stage/src
        print("[2/4] Bundling data_aggregator application source...")
        src_target = os.path.join(stage_dir, "src")
        copy_filtered(DATA_AGGREGATOR_DIR, src_target)

        # 3. Create tarball
        print(f"[3/4] Creating tar.gz archive at: {OUTPUT_ARCHIVE}...")
        with tarfile.open(OUTPUT_ARCHIVE, "w:gz") as tar:
            tar.add(stage_dir, arcname="wvm-edge-gateway")

        size_mb = round(os.path.getsize(OUTPUT_ARCHIVE) / (1024 * 1024), 2)
        print(f"[4/4] Package built successfully! File size: {size_mb} MB")
        print("\nDistribution Ready:")
        print(f"  Archive: {OUTPUT_ARCHIVE}")
        print("  On target Raspberry Pi / Edge PC, extract and run:")
        print("    tar -xzf wvm-edge-gateway-v2.0.tar.gz")
        print("    cd wvm-edge-gateway")
        print("    sudo ./install.sh --role [primary|secondary] --primary-ip <ip>\n")
        return OUTPUT_ARCHIVE
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    build_package()
