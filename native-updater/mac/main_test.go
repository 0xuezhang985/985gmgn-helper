package main

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func sample(t *testing.T, version string, mutate func(map[string]string)) []byte {
	t.Helper()
	m := map[string]any{}
	raw, err := os.ReadFile("../../manifest.json")
	must(t, err)
	must(t, json.Unmarshal(raw, &m))
	files := map[string]string{"manifest.json": fixtureReleaseJSON(map[string]any{
		"manifest_version": 3, "version": version, "key": m["key"], "background": map[string]any{"service_worker": "background.js"},
		"content_scripts": []map[string]any{{"js": []string{"xxyy/loader.js"}}}}),
		"content.js": "// test", "background.js": "// test", "page-bridge.js": "// test",
		"popup.html": "<html></html>", "popup.js": "// test", "xxyy/loader.js": "// xxyy"}
	if mutate != nil {
		mutate(files)
	}
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for n, s := range files {
		f := &zip.FileHeader{Name: n, Method: zip.Deflate}
		if s == "link" {
			f.SetMode(os.ModeSymlink | 0777)
		}
		e, err := w.CreateHeader(f)
		must(t, err)
		_, err = io.WriteString(e, s)
		must(t, err)
	}
	must(t, w.Close())
	return b.Bytes()
}

func invoke(t *testing.T, u updater, q request) result {
	t.Helper()
	data := []byte(fixtureReleaseJSON(map[string]string{"action": q.Action, "version": q.Version, "currentVersion": q.CurrentVersion}))
	var in, out bytes.Buffer
	must(t, binary.Write(&in, binary.LittleEndian, uint32(len(data))))
	in.Write(data)
	must(t, u.serve(extensionOrigin, &in, &out))
	var n uint32
	must(t, binary.Read(&out, binary.LittleEndian, &n))
	if int(n) != out.Len() {
		t.Fatal("invalid protocol frame size")
	}
	var r result
	must(t, json.Unmarshal(out.Bytes(), &r))
	return r
}

func TestProtocol(t *testing.T) {
	for _, v := range []string{"1.2", "01.2.3", "1.2.3.4.5", "1.2.3-beta", "1.2.-1", "1.2.65536", "../../1.2.3"} {
		if validVersion(v) {
			t.Fatal(v)
		}
	}
	if !validVersion("0.46.132") || compareVersions("0.46.132", "0.46.99") <= 0 || compareVersions("1.0.0.1", "1.0.0") <= 0 {
		t.Fatal("numeric version ordering")
	}
	u := updater{t.TempDir()}
	if r := invoke(t, u, request{Action: "capabilities"}); r["protocolVersion"] != float64(2) || r["extensionPath"] != u.extension() {
		t.Fatal(r)
	}
	for _, req := range []request{{Action: "install"}, {Action: "skip", Version: "../latest"}, {Action: "rollback"}, {Action: "check"}, {Action: "history"}} {
		if r := invoke(t, u, req); r["ok"] != false {
			t.Fatal(r)
		}
	}
	for _, bad := range []string{"", "\x00\x00\x00\x00", "\xff\xff\xff\xff", "\x01\x00\x00\x00{", "\x07\x00\x00\x00{}"} {
		if _, err := u.readMessage(extensionOrigin, strings.NewReader(bad)); err == nil {
			t.Fatal("bad frame accepted")
		}
	}
	if _, err := u.readMessage("chrome-extension://not-our-extension/", nil); err == nil {
		t.Fatal("invalid caller")
	}
}

func TestInstallationAndUpdates(t *testing.T) {
	support := filepath.Join(t.TempDir(), "用户目录", "Application Support")
	u := updater{filepath.Join(support, "Better GMGN")}
	old, newer := "0.46.130", "0.46.131"
	pkg := map[string][]byte{old: sample(t, old, nil), newer: sample(t, newer, nil)}
	bundle := filepath.Join(t.TempDir(), "extension.zip")
	exe := filepath.Join(t.TempDir(), "stub")
	must(t, os.WriteFile(bundle, pkg[old], 0600))
	must(t, os.WriteFile(exe, []byte("fixture"), 0700))
	if u.install(support, exe, bundle, "") == nil {
		t.Fatal("accepted unbound installer")
	}
	must(t, u.install(support, exe, bundle, releaseHash(pkg[old])))
	for _, dir := range []string{"Google/Chrome", "Microsoft Edge"} {
		m, err := os.ReadFile(filepath.Join(support, dir, "NativeMessagingHosts", hostName+".json"))
		must(t, err)
		var h struct {
			Name, Path, Type string
			Origins          []string `json:"allowed_origins"`
		}
		must(t, json.Unmarshal(m, &h))
		if h.Name != hostName || h.Path != filepath.Join(u.root, executableName) || h.Type != "stdio" || len(h.Origins) != 1 || h.Origins[0] != extensionOrigin {
			t.Fatal(h)
		}
	}
	urls := map[string]releaseReply{releaseAPI + "/latest": {body: fixtureReleaseJSON(fixtureGitHubRelease(newer, pkg[newer]))}}
	for v, b := range pkg {
		urls[releaseAPI+"/tags/v"+v] = releaseReply{body: fixtureReleaseJSON(fixtureGitHubRelease(v, b))}
		urls[testReleaseAssetURL(v)] = releaseReply{body: string(b)}
		urls[testReleaseAssetURL(v)+".sha256"] = releaseReply{body: releaseHash(b) + "  " + releaseZIPName(v)}
	}
	fakeReleaseHTTP(t, urls)
	req := func(action, cur, target string, ok bool) result {
		t.Helper()
		r := invoke(t, u, request{Action: action, CurrentVersion: cur, Version: target})
		if r["ok"] != ok {
			t.Fatalf("%s: %+v", action, r)
		}
		return r
	}
	check := func(version string) {
		t.Helper()
		got, err := installedVersion(u.extension())
		if err != nil || got != version {
			t.Fatalf("expected %s: %s %v", version, got, err)
		}
	}
	check(old)
	if req("check", old, "", true)["updateAvailable"] != true {
		t.Fatal("missing update")
	}
	unlock, err := lockUpdater(u.root)
	must(t, err)
	req("skip", "", newer, false)
	unlock()
	req("skip", "", newer, true)
	if req("check", old, "", true)["skipped"] != true {
		t.Fatal("not skipped")
	}
	req("update", old, newer, false)
	req("skip", "", "", true)
	req("rollback", old, newer, false)
	req("update", "0.46.120", newer, false)
	check(old)
	req("update", old, newer, true)
	check(newer)
	req("update", old, newer, true)
	if u.install(support, exe, bundle, releaseHash(pkg[old])) == nil {
		t.Fatal("installer silently downgraded")
	}
	check(newer)
	req("update", newer, old, false)
	req("rollback", newer, old, true)
	check(old)
	if req("check", old, "", true)["skipped"] != true {
		t.Fatal("would reoffer rolled-back version")
	}
	// Simulate interruption after the current directory moved, before the replacement.
	must(t, os.Rename(u.extension(), filepath.Join(u.root, "lost-stage")))
	must(t, u.recover())
	check(newer)
	// A failure to save the rollback preference must put the working version back.
	must(t, os.Remove(filepath.Join(u.root, "skipped-version")))
	must(t, os.Mkdir(filepath.Join(u.root, "skipped-version"), 0700))
	if err := u.replace(pkg[old], old, true); err == nil {
		t.Fatal("missing persistence error")
	}
	check(newer)
}

func TestUnsafePackagesLeaveWorkingCopy(t *testing.T) {
	u := updater{t.TempDir()}
	const v = "0.46.130"
	must(t, u.replace(sample(t, v, nil), v, false))
	cases := map[string]func(map[string]string){
		"dotdot":         func(m map[string]string) { m["../other.js"] = "x" },
		"absolute":       func(m map[string]string) { m["/tmp/file.js"] = "x" },
		"backslash":      func(m map[string]string) { m["dir\\file.js"] = "x" },
		"duplicate":      func(m map[string]string) { m["Content.js"] = "x" },
		"symlink":        func(m map[string]string) { m["link.js"] = "link" },
		"invalid id":     func(m map[string]string) { m["manifest.json"] = strings.Replace(m["manifest.json"], "MIIB", "ABCD", 1) },
		"missing":        func(m map[string]string) { delete(m, "xxyy/loader.js") },
		"executable":     func(m map[string]string) { m["postinstall.command"] = "x" },
		"empty":          func(m map[string]string) { m["background.js"] = "" },
		"missing import": func(m map[string]string) { m["background.js"] = "importScripts('content.js', 'genius-fees.js');" },
		"wrong version":  func(m map[string]string) {},
	}
	for name, fn := range cases {
		t.Run(name, func(t *testing.T) {
			expected := v
			if name == "wrong version" {
				expected = "0.46.131"
			}
			if err := u.replace(sample(t, v, fn), expected, false); err == nil {
				t.Fatal("accepted unsafe ZIP")
			}
			if got, err := installedVersion(u.extension()); err != nil || got != v {
				t.Fatal("damaged working version")
			}
		})
	}
	if err := u.replace([]byte("corrupt"), v, false); err == nil {
		t.Fatal("accepted corrupt ZIP")
	}
}

func TestRepairWithCorruptBackup(t *testing.T) {
	support := t.TempDir()
	u := updater{filepath.Join(support, "Better GMGN")}
	bad := filepath.Join(u.root, "Previous")
	must(t, os.MkdirAll(bad, 0700))
	data := sample(t, "0.46.132", nil)
	archive := filepath.Join(support, "archive.zip")
	must(t, os.WriteFile(archive, data, 0600))
	exe, err := os.Executable()
	must(t, err)
	must(t, u.install(support, exe, archive, releaseHash(data)))
	_, err = installedVersion(u.extension())
	must(t, err)
	if _, err = os.Stat(bad); err != nil {
		t.Fatal("broken backup was not preserved")
	}
}

func TestReleaseZIP(t *testing.T) {
	path := os.Getenv("BGM_RELEASE_ZIP")
	if path == "" {
		t.Skip("set BGM_RELEASE_ZIP to test the real browser package")
	}
	data, err := limitedFile(path, releaseZIPLimit)
	must(t, err)
	support := t.TempDir()
	u := updater{filepath.Join(support, "Better GMGN")}
	exe, err := os.Executable()
	must(t, err)
	must(t, u.install(support, exe, path, releaseHash(data)))
	v, err := installedVersion(u.extension())
	must(t, err)
	t.Logf("Installed browser package v%s", v)
	must(t, u.replace(data, v, false))
	previous, err := installedVersion(filepath.Join(u.root, "Previous"))
	must(t, err)
	if previous != v {
		t.Fatal("previous version mismatch")
	}
}

func TestRegistrationFailurePreservesOldInstallation(t *testing.T) {
	support := t.TempDir()
	u := updater{filepath.Join(support, "Better GMGN")}
	archive, exe := filepath.Join(support, "pkg.zip"), filepath.Join(support, "host")
	install := func(version string) error {
		data := sample(t, version, nil)
		must(t, os.WriteFile(archive, data, 0600))
		must(t, os.WriteFile(exe, []byte(version), 0700))
		return u.install(support, exe, archive, releaseHash(data))
	}
	const prev = "0.46.131"
	must(t, install(prev))
	chrome := filepath.Join(support, "Google/Chrome/NativeMessagingHosts", hostName+".json")
	edge := filepath.Join(support, "Microsoft Edge/NativeMessagingHosts", hostName+".json")
	must(t, os.WriteFile(chrome, []byte("original"), 0600))
	must(t, os.Remove(edge))
	must(t, os.Mkdir(edge, 0700))
	if install("0.46.132") == nil {
		t.Fatal("unexpected success with unwritable Edge registration")
	}
	for file, expected := range map[string]string{chrome: "original", filepath.Join(u.root, executableName): prev} {
		got, err := os.ReadFile(file)
		if err != nil || string(got) != expected {
			t.Fatal("changed after failed installation", file, err)
		}
	}
	if v, err := installedVersion(u.extension()); err != nil || v != prev {
		t.Fatal("changed extension after failed installation")
	}
	if ok, err := checkFolder(edge); !ok || err != nil {
		t.Fatal("overwrote unexpected registration type")
	}
}
