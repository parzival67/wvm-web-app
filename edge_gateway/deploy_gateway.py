#!/usr/bin/env python3
"""
=============================================================================
WVM Multi-Gateway Remote Deployment & Lifecycle Management Tool
=============================================================================
Deploys, provisions, updates, and diagnoses WVM Industrial Edge Gateways
(Primary Master Gateways, Secondary Bay Gateways, or new expansion units)
over SSH from your local workstation or central plant server.

Usage:
  # Deploy or update Primary Gateway (cmf-25):
  python deploy_gateway.py --target cmf-25 --role primary

  # Deploy or update Secondary Gateway (cmf-24):
  python deploy_gateway.py --target cmf-24 --role secondary --primary-ip 172.18.101.64

  # Deploy new expansion gateway:
  python deploy_gateway.py --target 172.18.101.66 --id cmf-26 --role secondary --primary-ip 172.18.101.64

  # Run remote diagnostics across all registered gateways:
  python deploy_gateway.py --diagnose --all

  # Generate standalone offline deployment tarball:
  python deploy_gateway.py --package
=============================================================================
"""

import os
import sys
import time
import argparse
import posixpath
import paramiko

# Ensure UTF-8 console output on Windows
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass


def safe_print(text):
    """Safely print text handling Windows console limitations."""
    try:
        print(text)
    except UnicodeEncodeError:
        print(str(text).encode('ascii', errors='replace').decode('ascii'))


# Default Known Gateway Inventory
GATEWAY_INVENTORY = {
    "cmf-25": {
        "host": "cmf-25",
        "ip": "172.18.101.64",
        "user": "op",
        "pass": "cmf-25",
        "role": "primary",
        "gateway_id": "cmf-25",
        "primary_ip": "172.18.101.64",
        "location": "Machine Bay 1 (Primary Hub)",
    },
    "cmf-24": {
        "host": "172.18.100.206",
        "ip": "172.18.100.206",
        "user": "op",
        "pass": "Cmti-cmf-24",
        "role": "secondary",
        "gateway_id": "cmf-24",
        "primary_ip": "172.18.101.64",
        "location": "Machine Bay 2 (Secondary Expansion)",
    },
}

EDGE_GATEWAY_DIR = os.path.abspath(os.path.dirname(__file__))
BASE_DIR = os.path.abspath(os.path.join(EDGE_GATEWAY_DIR, ".."))
LOCAL_DATA_AGGREGATOR = os.path.join(BASE_DIR, "data_aggregator")
LOCAL_EDGE_GATEWAY = EDGE_GATEWAY_DIR
REMOTE_STAGE_DIR = "/tmp/wvm_edge_installer"
REMOTE_INSTALL_DIR = "/home/op/wvm_data_aggregator"

IGNORE_DIRS = {"__pycache__", "venv", ".git", ".idea", ".vscode"}
IGNORE_EXTS = {".pyc", ".pyo", ".pyd"}
IGNORE_FILES = {".env"}


def run_sudo(client, password, cmd, timeout=300):
    """Execute command with sudo on remote host."""
    clean_cmd = cmd.strip()
    full_cmd = f"echo '{password}' | sudo -S bash -c '{clean_cmd}'"
    stdin, stdout, stderr = client.exec_command(full_cmd, timeout=timeout)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    clean_err = "\n".join([line for line in err.splitlines() if "password" not in line.lower() and line.strip()])
    return stdout.channel.recv_exit_status(), out, clean_err


def sync_directory(sftp, local_path, remote_path):
    """Recursively upload directory via SFTP, creating remote dirs as needed."""
    for root, dirs, files in os.walk(local_path):
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
        rel_dir = os.path.relpath(root, local_path)
        current_remote = remote_path if rel_dir == "." else posixpath.join(remote_path, rel_dir.replace("\\", "/"))

        try:
            sftp.stat(current_remote)
        except IOError:
            sftp.mkdir(current_remote)

        for f in files:
            ext = os.path.splitext(f)[1].lower()
            if ext in IGNORE_EXTS or f in IGNORE_FILES:
                continue
            local_file = os.path.join(root, f)
            remote_file = posixpath.join(current_remote, f)
            sftp.put(local_file, remote_file)


def deploy_single_gateway(gw_cfg, skip_apt=False, skip_pip=False, setup_hotspot=False, hotspot_ssid=None, hotspot_pass=None):
    host = gw_cfg["host"]
    user = gw_cfg["user"]
    password = gw_cfg["pass"]
    role = gw_cfg["role"]
    gateway_id = gw_cfg.get("gateway_id", host)
    primary_ip = gw_cfg.get("primary_ip", "172.18.101.64")

    print("\n" + "=" * 70)
    print(f" DEPLOYING TO GATEWAY: {gateway_id} ({host})")
    print(f" Role: {role.upper()} | Primary Hub: {primary_ip}")
    print("=" * 70)

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    try:
        print(f"[*] Connecting to {user}@{host}...")
        client.connect(host, username=user, password=password, timeout=12)
        print("[+] SSH connection established successfully.")

        # 1. Prepare remote staging directory
        print(f"[*] Preparing staging area in {REMOTE_STAGE_DIR}...")
        run_sudo(client, password, f"rm -rf {REMOTE_STAGE_DIR} && mkdir -p {REMOTE_STAGE_DIR}/src")
        run_sudo(client, password, f"chown -R {user}:{user} {REMOTE_STAGE_DIR}")

        # 2. SFTP sync installer files & data_aggregator
        print(f"[*] Uploading installer scripts, templates, and application source...")
        sftp = client.open_sftp()
        try:
            # Sync edge_gateway scripts and templates
            sync_directory(sftp, LOCAL_EDGE_GATEWAY, REMOTE_STAGE_DIR)
            # Sync application source into stage/src
            sync_directory(sftp, LOCAL_DATA_AGGREGATOR, f"{REMOTE_STAGE_DIR}/src")
        finally:
            sftp.close()
        print("[+] File upload complete.")

        # 3. Make installer scripts executable
        run_sudo(client, password, f"chmod +x {REMOTE_STAGE_DIR}/*.sh")

        # 4. Build command line arguments for install.sh
        install_cmd = [
            f"{REMOTE_STAGE_DIR}/install.sh",
            f"--role {role}",
            f"--gateway-id {gateway_id}",
            f"--primary-ip {primary_ip}",
            f"--install-dir {REMOTE_INSTALL_DIR}",
            f"--user {user}",
        ]
        if skip_apt:
            install_cmd.append("--skip-apt")
        if skip_pip:
            install_cmd.append("--skip-pip")
        if setup_hotspot:
            install_cmd.append("--setup-hotspot")
            if hotspot_ssid:
                install_cmd.append(f"--hotspot-ssid '{hotspot_ssid}'")
            if hotspot_pass:
                install_cmd.append(f"--hotspot-pass '{hotspot_pass}'")

        full_install_cmd = " ".join(install_cmd)
        print(f"[*] Executing installer on remote host: {full_install_cmd}...")
        exit_code, out, err = run_sudo(client, password, full_install_cmd, timeout=600)
        print(out)
        if exit_code != 0:
            print(f"[!] Installation failed with exit code {exit_code}:")
            print(err)
            return False

        # 5. Clean up staging directory
        run_sudo(client, password, f"rm -rf {REMOTE_STAGE_DIR}")

        # 6. Run post-install diagnostic probe
        print("[*] Running post-installation health diagnostic...")
        _, diag_out, _ = run_sudo(client, password, f"{REMOTE_INSTALL_DIR}/healthcheck.sh" if os.path.exists(f"{REMOTE_INSTALL_DIR}/healthcheck.sh") else f"/home/{user}/wvm_data_aggregator/healthcheck.sh")
        print(diag_out)

        print(f"\n[+] GATEWAY '{gateway_id}' DEPLOYED AND OPERATIONAL!\n")
        return True

    except Exception as e:
        print(f"[!] Deployment error on {host}: {e}")
        return False
    finally:
        client.close()


def run_diagnose_gateway(gw_cfg):
    host = gw_cfg["host"]
    user = gw_cfg["user"]
    password = gw_cfg["pass"]
    gateway_id = gw_cfg.get("gateway_id", host)

    print("\n" + "=" * 70)
    print(f" DIAGNOSING GATEWAY: {gateway_id} ({host})")
    print("=" * 70)

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    try:
        client.connect(host, username=user, password=password, timeout=8)
        # Check if healthcheck.sh exists locally on remote
        check_cmd = """
        if [ -f /home/op/wvm_data_aggregator/healthcheck.sh ]; then
            sudo /home/op/wvm_data_aggregator/healthcheck.sh
        else
            echo "--- System & Services ---"
            hostname; ip -brief addr
            systemctl status mosquitto wvm-aggregator wvm-redirect --no-pager
        fi
        """
        _, out, err = run_sudo(client, password, check_cmd)
        safe_print(out)
        if err:
            safe_print(f"Errors/Warnings: {err}")
    except Exception as e:
        safe_print(f"[!] Failed to connect to {host}: {e}")
    finally:
        client.close()


def main():
    parser = argparse.ArgumentParser(description="WVM Multi-Gateway Remote Deployment & Management CLI")
    parser.add_argument("--target", help="Gateway name (cmf-25, cmf-24) or target IP address")
    parser.add_argument("--all", action="store_true", help="Execute across all known gateways in inventory")
    parser.add_argument("--role", choices=["primary", "secondary"], default=None, help="Gateway role (primary or secondary)")
    parser.add_argument("--id", dest="gateway_id", help="Gateway identifier (e.g. cmf-26)")
    parser.add_argument("--primary-ip", default="172.18.101.64", help="IP address of Primary Gateway (default: 172.18.101.64)")
    parser.add_argument("--user", default=None, help="SSH user (default: op)")
    parser.add_argument("--password", default=None, help="SSH password")
    parser.add_argument("--setup-hotspot", action="store_true", help="Configure Wi-Fi AP Hotspot (10.42.0.1)")
    parser.add_argument("--hotspot-ssid", default="WINSDC-20", help="Hotspot SSID (default: WINSDC-20)")
    parser.add_argument("--hotspot-pass", default="12345678", help="Hotspot password")
    parser.add_argument("--skip-apt", action="store_true", help="Skip apt package install on target")
    parser.add_argument("--skip-pip", action="store_true", help="Skip pip install on target")
    parser.add_argument("--diagnose", action="store_true", help="Run diagnostic health check only")
    parser.add_argument("--package", action="store_true", help="Build standalone wvm-edge-gateway-v2.0.tar.gz bundle")

    args = parser.parse_args()

    # Handle packaging command
    if args.package:
        sys.path.insert(0, LOCAL_EDGE_GATEWAY)
        from package import build_package
        build_package()
        return

    # Determine targets to execute on
    targets = []
    if args.all:
        targets = list(GATEWAY_INVENTORY.values())
    elif args.target:
        if args.target in GATEWAY_INVENTORY:
            cfg = dict(GATEWAY_INVENTORY[args.target])
            # Override with any explicit command-line flags
            if args.role:
                cfg["role"] = args.role
            if args.gateway_id:
                cfg["gateway_id"] = args.gateway_id
            if args.primary_ip:
                cfg["primary_ip"] = args.primary_ip
            if args.user:
                cfg["user"] = args.user
            if args.password:
                cfg["pass"] = args.password
            targets = [cfg]
        else:
            # Custom unlisted host
            if not args.password:
                print(f"[!] Target '{args.target}' is not in known inventory. Please specify --password.")
                sys.exit(1)
            targets = [{
                "host": args.target,
                "ip": args.target,
                "user": args.user or "op",
                "pass": args.password,
                "role": args.role or "secondary",
                "gateway_id": args.gateway_id or args.target.replace(".", "_"),
                "primary_ip": args.primary_ip,
            }]
    else:
        parser.print_help()
        print("\nRegistered Known Gateways:")
        for name, info in GATEWAY_INVENTORY.items():
            print(f"  - {name} ({info['ip']}): Role = {info['role'].upper()}, Location = {info['location']}")
        sys.exit(0)

    # Execute Diagnose or Deploy
    if args.diagnose:
        for gw in targets:
            run_diagnose_gateway(gw)
    else:
        success_count = 0
        for gw in targets:
            ok = deploy_single_gateway(
                gw,
                skip_apt=args.skip_apt,
                skip_pip=args.skip_pip,
                setup_hotspot=args.setup_hotspot,
                hotspot_ssid=args.hotspot_ssid,
                hotspot_pass=args.hotspot_pass,
            )
            if ok:
                success_count += 1

        print("=" * 70)
        print(f" SUMMARY: {success_count}/{len(targets)} Gateways Deployed Successfully.")
        print("=" * 70)


if __name__ == "__main__":
    main()
