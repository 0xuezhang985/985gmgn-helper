"""Offline macOS package checks. No third-party modules or system install."""
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
from xml.etree import ElementTree
import zipfile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_zip(manifest, archive, build=False):
    meta = json.loads(manifest.read_bytes())
    version = meta["version"]
    require(re.fullmatch(r"[0-9]+(?:\.[0-9]+){2,3}", version), "Invalid extension version")
    # A same-version manifest and a sibling checksum alone cannot authenticate
    # another build's code. Compare with this commit's Windows release allowlist.
    root = manifest.parent
    recipe = (root / "scripts/build-release.ps1").read_text(encoding="utf-8-sig")
    block = re.search(r"(?ms)^\$files = @\((.*?)^\)", recipe)
    require(block, "Missing Windows release allowlist")
    names = re.findall(r"'([^']+)'", block.group(1))
    require("manifest.json" in names and len(set(names)) == len(names), "Invalid release allowlist")
    if build:
        with zipfile.ZipFile(archive, "x", compression=zipfile.ZIP_DEFLATED) as package:
            for name in names:
                package.write(root / name, name)
    require(0 < archive.stat().st_size <= 32 << 20, "Invalid extension ZIP size")
    with zipfile.ZipFile(archive) as package:
        require(sorted(package.namelist()) == sorted(names), "ZIP files do not match this checkout")
        require(sum(f.file_size for f in package.infolist()) <= 50 << 20, "Oversized ZIP contents")
        for name in names:
            expected = (root / name).read_bytes()
            actual = package.read(name)
            if Path(name).suffix in (".js", ".css", ".html", ".json"):
                # Git may check out CRLF on Windows and LF on macOS.
                expected, actual = (b.replace(b"\r\n", b"\n") for b in (expected, actual))
            require(expected and actual == expected, "ZIP content mismatch: " + name)
    print(version)


def smoke(work, target, version):
    require(os.geteuid() != 0, "Never run the smoke install as root")
    expanded = work / "expanded"
    dist = ElementTree.parse(expanded / "Distribution")
    domains = dist.find("domains")
    require(domains is not None and domains.get("enable_localSystem") == "true"
            and domains.get("enable_currentUserHome") == "false" and domains.get("enable_anywhere") == "false",
            "Unexpected install domains")
    require((expanded / "Resources/conclusion.html").is_file(), "Missing installer instructions")
    components = list(expanded.glob("*/PackageInfo"))
    require(len(components) == 1, "Expected one component")
    component = components[0].parent
    info = ElementTree.parse(components[0]).getroot()
    require(info.get("identifier") == "com.xuezhang985.gmgn-helper.installer"
            and info.get("version") == version and info.get("install-location", "").rstrip("/") == target,
            "Incorrect version or destination")
    payload = component / "Payload"
    host = payload / "better-gmgn-updater"
    archive = payload / "extension.zip"
    require(set(payload.iterdir()) == {host, archive}, "Unexpected payload files")
    for file in (host, archive):
        require(file.is_file() and not file.is_symlink() and
                file.read_bytes() == (work / "payload" / file.name).read_bytes(), "Payload mismatch")
    for name in ("preinstall", "postinstall"):
        script = component / "Scripts" / name
        require(os.access(script, os.X_OK) and script.read_bytes() == (work / "scripts" / name).read_bytes(),
                "Installer script missing or changed")
        subprocess.run(["/bin/bash", "-n", script], check=True)

    # No console session, admin rights, network, or access to the runner's browser profile.
    home = Path(tempfile.mkdtemp(prefix="smoke HOME ", dir=work))
    env = {"HOME": str(home), "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR": str(home)}
    support = home / "Library/Application Support"
    root = support / "Better GMGN"
    exe = root / host.name
    extension = root / "Extension"
    altered = work / "changed.zip"
    altered.write_bytes(archive.read_bytes() + b"!")
    result = subprocess.run([host, "--install", altered], env=env, timeout=20, capture_output=True)
    require(result.returncode != 0 and not root.exists(), "Updater accepted modified archive")
    subprocess.run([host, "--install", archive], check=True, env=env, timeout=30)
    require(exe.read_bytes() == host.read_bytes(), "Installed updater binary mismatch")
    with zipfile.ZipFile(archive) as z:
        require((extension / "manifest.json").read_bytes() == z.read("manifest.json"), "Installed manifest mismatch")

    name = "com.xuezhang985.gmgn_helper"
    origin = "chrome-extension://bdhjiabmohplopjledcagfaejbgdeonf/"
    for browser in ("Google/Chrome", "Microsoft Edge"):
        config = support / browser / "NativeMessagingHosts" / (name + ".json")
        registration = json.loads(config.read_bytes())
        require(registration["name"] == name and registration["type"] == "stdio"
                and registration["path"] == str(exe) and registration["allowed_origins"] == [origin],
                "Invalid browser registration: " + browser)

    msg = b'{"action":"capabilities"}'
    stream = struct.pack("<I", len(msg)) + msg
    raw = subprocess.run([exe, origin], input=stream, stdout=subprocess.PIPE, env=env, check=True, timeout=10).stdout
    require(len(raw) >= 4 and struct.unpack("<I", raw[:4])[0] == len(raw) - 4, "Invalid native message frame")
    response = json.loads(raw[4:])
    require(response.get("ok") is True and response.get("protocolVersion") == 2
            and response.get("extensionPath") == str(extension), "Native capabilities check failed")
    print("PASS pkg payload, ZIP fingerprint, Chrome/Edge registration, capabilities:", response["extensionPath"])


if __name__ == "__main__":
    if sys.argv[1] in ("zip", "build"):
        check_zip(Path(sys.argv[2]), Path(sys.argv[3]), build=sys.argv[1] == "build")
    elif sys.argv[1] == "smoke":
        smoke(Path(sys.argv[2]).resolve(), sys.argv[3], sys.argv[4])
    else:
        raise SystemExit("Expected zip, build or smoke")
