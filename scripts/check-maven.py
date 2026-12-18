"""Check the staged Maven artefacts, then consume them only through Maven resolution.

One bundle holds the core (io.github.forgesworn:qr) and the Android scanner
(io.github.forgesworn:qr-scanner), at the same version.
"""
import hashlib
import io
import json
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
version = json.loads((root / "package.json").read_text())["version"]
staging = root / "kotlin/build/staging-deploy"
folder = staging / "io/github/forgesworn/qr" / version
stem = f"qr-{version}"
ns = {"m": "http://maven.apache.org/POM/4.0.0"}
pom = ET.parse(folder / f"{stem}.pom").getroot()
assert pom.findtext("m:groupId", namespaces=ns) == "io.github.forgesworn"
assert pom.findtext("m:artifactId", namespaces=ns) == "qr"
assert pom.findtext("m:version", namespaces=ns) == version
for field in ["name", "description", "url", "licenses/license/name", "developers/developer/id", "scm/connection"]:
    assert pom.findtext("/".join("m:" + part for part in field.split("/")), namespaces=ns), field
actual = [(dep.findtext("m:groupId", namespaces=ns), dep.findtext("m:artifactId", namespaces=ns))
          for dep in pom.findall("m:dependencies/m:dependency", ns)]
assert actual == [("org.jetbrains.kotlin", "kotlin-stdlib")], actual
licence = (root / "LICENSE").read_bytes()
for suffix in ["", "-sources", "-javadoc"]:
    with zipfile.ZipFile(folder / f"{stem}{suffix}.jar") as jar:
        assert jar.read("META-INF/LICENSE") == licence
        names = jar.namelist()
        if suffix == "":
            classes = [n for n in names if n.endswith(".class")]
            assert classes and all(n.startswith("dev/forgesworn/qr/") for n in classes)
            assert all(int.from_bytes(jar.read(n)[6:8], "big") == 61 for n in classes)
        elif suffix == "-sources":
            for source in (root / "kotlin/core/src/main/kotlin").rglob("*.kt"):
                assert jar.read(str(source.relative_to(root / "kotlin/core/src/main/kotlin"))) == source.read_bytes()
        else:
            assert "index.html" in names
            assert "core/dev.forgesworn.qr/encode.html" in names, "Missing Kotlin API documentation"
            assert not {"stylesheet.css", "resources/glass.png", "resources/x.png"}.intersection(names)
            javadoc = root / "kotlin/core/src/javadoc"
            notices = javadoc / "notices"
            for filename in ["DOKKA-LICENSE.txt", "DOKKA-NOTICE.txt", "DOKKA-HTML-LICENSES.txt", "README.md"]:
                assert jar.read(f"META-INF/third-party/{filename}") == (notices / filename).read_bytes(), filename
            for line in (javadoc / "dokka-assets.sha256").read_text().splitlines():
                digest, filename = line.split()
                assert hashlib.sha256(jar.read(filename)).hexdigest() == digest, f"Audited Dokka asset changed: {filename}"

# The Android scanner: an AAR whose only dependencies are the core at the same
# version, CameraX, androidx.activity and the Kotlin standard library.
scanner = staging / "io/github/forgesworn/qr-scanner" / version
scanner_stem = f"qr-scanner-{version}"
spom = ET.parse(scanner / f"{scanner_stem}.pom").getroot()
assert spom.findtext("m:groupId", namespaces=ns) == "io.github.forgesworn"
assert spom.findtext("m:artifactId", namespaces=ns) == "qr-scanner"
assert spom.findtext("m:version", namespaces=ns) == version
for field in ["name", "description", "url", "licenses/license/name", "developers/developer/id", "scm/connection"]:
    assert spom.findtext("/".join("m:" + part for part in field.split("/")), namespaces=ns), field
scanner_dependencies = sorted((dep.findtext("m:groupId", namespaces=ns), dep.findtext("m:artifactId", namespaces=ns),
                               dep.findtext("m:scope", namespaces=ns))
                              for dep in spom.findall("m:dependencies/m:dependency", ns))
assert scanner_dependencies == sorted([
    ("androidx.activity", "activity", "compile"), ("org.jetbrains.kotlin", "kotlin-stdlib", "compile"),
    ("io.github.forgesworn", "qr", "runtime"), ("androidx.camera", "camera-core", "runtime"),
    ("androidx.camera", "camera-camera2", "runtime"), ("androidx.camera", "camera-lifecycle", "runtime"),
    ("androidx.camera", "camera-view", "runtime")]), scanner_dependencies
core_dependency = [dep for dep in spom.findall("m:dependencies/m:dependency", ns)
                   if dep.findtext("m:artifactId", namespaces=ns) == "qr"]
assert core_dependency[0].findtext("m:version", namespaces=ns) == version
with zipfile.ZipFile(scanner / f"{scanner_stem}.aar") as aar:
    names = aar.namelist()
    assert {"AndroidManifest.xml", "classes.jar", "R.txt"} <= set(names)
    assert 'package="dev.forgesworn.qr.scanner"' in aar.read("AndroidManifest.xml").decode()
    resources = [n for n in names if n.startswith("res/") and not n.endswith("/") and not n.startswith("res/values/")]
    assert resources and all(Path(n).name.startswith("qr_scanner_") for n in resources), resources
    with zipfile.ZipFile(io.BytesIO(aar.read("classes.jar"))) as jar:
        classes = [n for n in jar.namelist() if n.endswith(".class")]
        assert classes and all(n.startswith("dev/forgesworn/qr/scanner/") for n in classes)
        assert all(int.from_bytes(jar.read(n)[6:8], "big") == 61 for n in classes)
with zipfile.ZipFile(scanner / f"{scanner_stem}-sources.jar") as jar:
    assert jar.read("META-INF/LICENSE") == licence
    sources = root / "android/scanner/src/main/kotlin"
    for source in sources.rglob("*.kt"):
        assert jar.read(str(source.relative_to(sources))) == source.read_bytes()
with zipfile.ZipFile(scanner / f"{scanner_stem}-javadoc.jar") as jar:
    assert jar.read("META-INF/LICENSE") == licence
    names = jar.namelist()
    assert "index.html" in names
    assert "scanner/dev.forgesworn.qr.scanner/-qr-scanner-view/index.html" in names, "Missing scanner API documentation"
    assert not {"stylesheet.css", "resources/glass.png", "resources/x.png"}.intersection(names)
    javadoc = root / "kotlin/core/src/javadoc"
    for filename in ["DOKKA-LICENSE.txt", "DOKKA-NOTICE.txt", "DOKKA-HTML-LICENSES.txt", "README.md"]:
        assert jar.read(f"META-INF/third-party/{filename}") == (javadoc / "notices" / filename).read_bytes(), filename
    for line in (javadoc / "dokka-assets.sha256").read_text().splitlines():
        digest, filename = line.split()
        assert hashlib.sha256(jar.read(filename)).hexdigest() == digest, f"Audited Dokka asset changed: {filename}"

for staged in (folder, scanner):
    for path in staged.iterdir():
        for algorithm in ["md5", "sha1", "sha256", "sha512"]:
            checksum = Path(str(path) + "." + algorithm)
            if checksum.is_file():
                assert checksum.read_text().strip() == hashlib.new(algorithm, path.read_bytes()).hexdigest(), checksum
subprocess.run([str(root / "kotlin/gradlew"), "--project-dir", str(root / "kotlin/consumer"),
                "--no-daemon", "--max-workers=2", "--console=plain", "run", f"-PqrVersion={version}",
                f"-PqrRepository={staging.as_uri()}"], check=True)
subprocess.run([str(root / "android/gradlew"), "--project-dir", str(root / "android/consumer"),
                "--no-daemon", "--max-workers=2", "--console=plain", "testDebugUnitTest", "assembleDebug",
                f"-PqrVersion={version}", f"-PqrRepository={staging.as_uri()}"], check=True)
print(json.dumps({"coordinates": [f"io.github.forgesworn:qr:{version}", f"io.github.forgesworn:qr-scanner:{version}"],
                  "consumers": True,
                  "sha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                             for staged in (folder, scanner) for p in staged.iterdir()
                             if p.suffix in {".jar", ".aar", ".pom", ".module"}}}, sort_keys=True))
