package main

import (
	"archive/zip"
	"bytes"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

type releaseTransport func(*http.Request) (*http.Response, error)

func (f releaseTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type releaseReply struct {
	body     string
	status   int
	redirect string
	err      error
	length   int64
}

// A strict, offline allow-list: any extra request (including an unsafe fallback)
// fails the test rather than reaching the real network.
func fakeReleaseHTTP(t *testing.T, replies map[string]releaseReply) *[]string {
	t.Helper()
	var calls []string
	previous := releaseClient
	client := *previous
	client.Transport = releaseTransport(func(req *http.Request) (*http.Response, error) {
		url := req.URL.String()
		calls = append(calls, url)
		if deadline, ok := req.Context().Deadline(); !ok || time.Until(deadline) > 41*time.Second {
			t.Fatal("request missing timeout")
		}
		if req.Method != http.MethodGet || req.Header.Get("User-Agent") == "" {
			t.Fatal("missing request method or user agent")
		}
		r, ok := replies[url]
		if !ok {
			t.Fatalf("unexpected request: %s", url)
		}
		if r.err != nil {
			return nil, r.err
		}
		if r.status == -1 {
			return nil, errors.New("offline")
		}
		if r.status == 0 {
			r.status = 200
		}
		header := make(http.Header)
		if r.redirect != "" {
			header.Set("Location", r.redirect)
		}
		if r.length == 0 {
			r.length = -1
		}
		return &http.Response{Request: req, StatusCode: r.status, Body: io.NopCloser(strings.NewReader(r.body)), ContentLength: r.length, Header: header}, nil
	})
	releaseClient = &client
	t.Cleanup(func() { releaseClient = previous })
	return &calls
}

const testReleaseVersion = "0.46.132"

func testReleaseAssetURL(version string) string {
	return "https://github.com/0xuezhang985/985gmgn-helper/releases/download/v" + version + "/985gmgn-helper-v" + version + ".zip"
}

func fixtureGitHubRelease(version string, data []byte) map[string]any {
	name, url := "985gmgn-helper-v"+version+".zip", testReleaseAssetURL(version)
	return map[string]any{
		"tag_name": "v" + version, "html_url": "https://unsafe.invalid/",
		"body": "# 发布\r\n## 本版重点\r\n**支持 Mac**   和  中文\r\n## 其他\r\n安装说明",
		"assets": []map[string]string{
			{"name": name, "browser_download_url": url, "digest": "sha256:" + releaseHash(data)},
			{"name": name + ".sha256", "browser_download_url": url + ".sha256"},
		},
	}
}

func fixtureReleaseJSON(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return string(b)
}

func fixtureReleaseZIP(t *testing.T) []byte {
	t.Helper()
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	f, err := w.Create("manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = io.WriteString(f, `{"version":"0.46.132"}`); err != nil {
		t.Fatal(err)
	}
	if err = w.Close(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestReleaseGitHub(t *testing.T) {
	data := fixtureReleaseZIP(t)
	id := testReleaseVersion
	asset := testReleaseAssetURL(id)
	const cdn = "https://release-assets.githubusercontent.com/github-production-release-asset/123/file?signature=fixture"
	sum := strings.ToUpper(releaseHash(data)) + "  985gmgn-helper-v" + id + ".zip\n"
	g := fixtureGitHubRelease(id, data)
	g["assets"].([]map[string]string)[1]["digest"] = "sha256:" + releaseHash([]byte(sum))
	fakeReleaseHTTP(t, map[string]releaseReply{
		"https://api.github.com/repos/0xuezhang985/985gmgn-helper/releases/latest": {body: fixtureReleaseJSON(g)},
		releaseAPI + "/tags/v" + id: {body: fixtureReleaseJSON(g)},
		asset:                       {status: 302, redirect: cdn}, cdn: {body: string(data)}, asset + ".sha256": {body: sum},
	})
	r, err := latestRelease()
	if err != nil || r.Version != id || r.Summary != "支持 Mac 和 中文" || r.ReleaseURL != releaseSite+"/tag/v"+id {
		t.Fatalf("latest: %+v %v", r, err)
	}
	want := `{"version":"0.46.132","summary":"支持 Mac 和 中文","releaseUrl":"https://github.com/0xuezhang985/985gmgn-helper/releases/tag/v0.46.132"}`
	if s := fixtureReleaseJSON(r); s != want {
		t.Fatalf("wrong protocol: %s", s)
	}
	if v, err := releaseForVersion(id); err != nil || v != r {
		t.Fatalf("tag: %+v %v", v, err)
	}
	got, err := downloadRelease(r)
	if err != nil || !bytes.Equal(got, data) {
		t.Fatalf("zip: %v", err)
	}
	summary := releaseSummary(strings.Repeat("中", 300))
	if !utf8.ValidString(summary) || utf8.RuneCountInString(summary) != 261 || !strings.HasSuffix(summary, "…") {
		t.Fatal("invalid Unicode truncation")
	}
}

func TestReleaseHistory(t *testing.T) {
	var rows []any
	for i := 1; i <= 14; i++ {
		rows = append(rows, fixtureGitHubRelease(fmt.Sprintf("0.46.%d", i), nil))
	}
	for key, value := range map[string]any{"draft": true, "prerelease": true, "assets": nil, "tag_name": "v0.46.12-rc"} {
		bad := fixtureGitHubRelease("0.46.12", nil)
		bad[key] = value
		rows = append(rows, bad)
	}
	rows = append(rows, rows[10], nil, "not an object")
	replies := map[string]releaseReply{releaseAPI + "?per_page=30": {body: fixtureReleaseJSON(rows)}}
	fakeReleaseHTTP(t, replies)
	h, err := releaseHistory("0.46.13")
	if err != nil || len(h) != 10 {
		t.Fatalf("history count: %d %v", len(h), err)
	}
	for i, r := range h {
		if want := fmt.Sprintf("0.46.%d", 12-i); r.Version != want {
			t.Fatalf("history[%d]=%s, want %s", i, r.Version, want)
		}
	}
	replies[releaseAPI+"?per_page=30"] = releaseReply{body: fixtureReleaseJSON(rows[14:18])}
	if h, err := releaseHistory("0.46.13"); err != nil || len(h) != 0 || h == nil {
		t.Fatalf("history must skip drafts/bad assets: %+v %v", h, err)
	}
}

func TestReleaseMirror(t *testing.T) {
	data := fixtureReleaseZIP(t)
	id := testReleaseVersion
	const meta = "https://www.985monitor.xyz/bgm/version.json"
	const asset = "https://www.985monitor.xyz/bgm/dl/985gmgn-helper-v0.46.132.zip"
	fakeReleaseHTTP(t, map[string]releaseReply{
		releaseAPI + "/latest": {status: 429}, releaseAPI + "/tags/v" + id: {status: -1}, releaseAPI + "?per_page=30": {status: 503},
		meta:                                  {status: 301, redirect: "https://bettergmgn.com/version.json"},
		"https://bettergmgn.com/version.json": {body: `{"version":"v0.46.132","zip":"https://unsafe.invalid/x"}`},
		asset:                                 {body: string(data)}, asset + ".sha256": {body: releaseHash(data)},
	})
	r, err := latestRelease()
	if err != nil || !r.mirror || r.Version != id {
		t.Fatal(r, err)
	}
	if tag, err := releaseForVersion(id); err != nil || tag != r {
		t.Fatal(tag, err)
	}
	if h, err := releaseHistory("0.46.133"); err != nil || len(h) != 1 || h[0] != r {
		t.Fatal(h, err)
	}
	if h, err := releaseHistory(id); err != nil || len(h) != 0 {
		t.Fatal(h, err)
	}
	if got, err := downloadRelease(r); err != nil || !bytes.Equal(got, data) {
		t.Fatal("mirror download", err)
	}
}

func TestReleaseRejectBeforeDownload(t *testing.T) {
	const id = testReleaseVersion
	url := releaseAPI + "/tags/v" + id
	replies := map[string]releaseReply{}
	calls := fakeReleaseHTTP(t, replies)
	for _, bad := range []string{"", "../../file", "0.1.2-rc1", "0.1.2/zip"} {
		if _, err := releaseForVersion(bad); err == nil {
			t.Fatal("accepted invalid tag", bad)
		}
		if _, err := releaseHistory(bad); err == nil {
			t.Fatal("accepted invalid current", bad)
		}
	}
	if _, err := downloadRelease(release{Version: id}); err == nil || len(*calls) > 0 {
		t.Fatal("unverified release requested")
	}
	for _, bad := range []string{"draft", "prerelease", "missing", "wrongTag", "badURL", "badDigest", "missingHash", "duplicate", "malformed", "withdrawn", "oversize"} {
		g := fixtureGitHubRelease(id, nil)
		a := g["assets"].([]map[string]string)
		switch bad {
		case "draft", "prerelease":
			g[bad] = true
		case "missing":
			g["assets"] = a[1:]
		case "wrongTag":
			g = fixtureGitHubRelease("0.46.131", nil)
		case "badURL":
			a[0]["browser_download_url"] += "?spoof"
		case "badDigest":
			a[0]["digest"] = "sha256:invalid"
		case "missingHash":
			delete(a[0], "digest")
			g["assets"] = a[:1]
		case "duplicate":
			g["assets"] = append(a, a[0])
		}
		replies[url] = releaseReply{body: fixtureReleaseJSON(g)}
		switch bad {
		case "malformed":
			replies[url] = releaseReply{body: "{"}
		case "withdrawn":
			replies[url] = releaseReply{status: 404}
		case "oversize":
			replies[url] = releaseReply{body: strings.Repeat(" ", releaseJSONLimit) + fixtureReleaseJSON(g)}
		}
		if _, err := releaseForVersion(id); err == nil {
			t.Fatal("accepted", bad)
		}
	}
}

func TestReleaseAssetValidation(t *testing.T) {
	data := fixtureReleaseZIP(t)
	id := testReleaseVersion
	url := testReleaseAssetURL(id)
	mirror := releaseMirror + "dl/" + releaseZIPName(id)
	hash := releaseHash(data)
	for _, tc := range []struct {
		kind string
		ok   bool
	}{
		{"digest-only", true}, {"checksum-only", true}, {"asset-offline", true}, {"sum-offline", true}, {"mirror-sum", true},
		{"tls", false}, {"truncated", false}, {"oversize-zip", false},
		{"bad-digest", false}, {"bad-sum", false}, {"wrong-name", false}, {"oversize-sum", false},
		{"bad-sum-digest", false}, {"not-zip", false}, {"tampered-mirror", false}, {"no-checksum", false},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			r := release{Version: id, digest: hash, checksum: true}
			replies := map[string]releaseReply{url: {body: string(data)}, url + ".sha256": {body: hash}}
			switch tc.kind {
			case "digest-only":
				r.checksum = false
				delete(replies, url+".sha256")
			case "checksum-only":
				r.digest = ""
			case "asset-offline":
				replies[url] = releaseReply{status: -1}
				replies[mirror] = releaseReply{body: string(data)}
			case "sum-offline":
				replies[url+".sha256"] = releaseReply{status: 502}
			case "mirror-sum":
				r.digest = ""
				replies[url+".sha256"] = releaseReply{status: 502}
				replies[mirror+".sha256"] = releaseReply{body: hash}
			case "tls":
				replies[url] = releaseReply{err: &tls.CertificateVerificationError{Err: errors.New("invalid certificate")}}
			case "truncated":
				replies[url] = releaseReply{body: string(data), length: int64(len(data)) + 1}
			case "oversize-zip":
				replies[url] = releaseReply{body: string(data), length: releaseZIPLimit + 1}
			case "bad-digest":
				r.digest = releaseHash(nil)
				delete(replies, url+".sha256")
			case "bad-sum":
				replies[url+".sha256"] = releaseReply{body: releaseHash(nil)}
			case "wrong-name":
				replies[url+".sha256"] = releaseReply{body: hash + "  other.zip"}
			case "oversize-sum":
				replies[url+".sha256"] = releaseReply{body: hash + strings.Repeat(" ", releaseSumLimit)}
			case "bad-sum-digest":
				r.checksumDigest = releaseHash(nil)
			case "not-zip":
				r.checksum = false
				r.digest = releaseHash([]byte("invalid"))
				replies[url] = releaseReply{body: "invalid"}
			case "tampered-mirror":
				replies[url] = releaseReply{status: 503}
				replies[mirror] = releaseReply{body: "corrupt"}
				delete(replies, url+".sha256")
			case "no-checksum":
				r.digest = ""
				replies[url+".sha256"] = releaseReply{status: 503}
				replies[mirror+".sha256"] = releaseReply{status: 503}
			}
			fakeReleaseHTTP(t, replies)
			got, err := downloadRelease(r)
			if tc.ok != (err == nil) || tc.ok && !bytes.Equal(got, data) || !tc.ok && got != nil {
				t.Fatal("unexpected download result", err)
			}
		})
	}
}

func TestReleaseRedirectAndSizeLimits(t *testing.T) {
	url := testReleaseAssetURL(testReleaseVersion)
	replies := map[string]releaseReply{}
	calls := fakeReleaseHTTP(t, replies)
	replies[releaseMirror+"version.json"] = releaseReply{status: 302, redirect: "https://bettergmgn.com/other.json"}
	if _, err := mirrorRelease(""); !errors.Is(err, errReleaseRedirect) {
		t.Fatal("mirror path was changed", err)
	}
	for _, u := range []string{"http://objects.githubusercontent.com/file", "https://objects.githubusercontent.com.evil.invalid/file", "https://user@objects.githubusercontent.com/file", "https://objects.githubusercontent.com:8443/file", "https://bettergmgn.com/other.zip"} {
		replies[url] = releaseReply{status: 302, redirect: u}
		if _, err := fetchReleaseFile(url, 10); !errors.Is(err, errReleaseRedirect) {
			t.Fatal("untrusted redirect", err)
		}
	}
	const loop = "https://objects.githubusercontent.com/file"
	replies[url] = releaseReply{status: 302, redirect: loop}
	replies[loop] = replies[url]
	before := len(*calls)
	if _, err := fetchReleaseFile(url, 10); !errors.Is(err, errReleaseRedirect) || len(*calls)-before != 4 {
		t.Fatal("redirect limit", err)
	}
	replies[url] = releaseReply{body: "12345"}
	if _, err := fetchReleaseFile(url, 4); !errors.Is(err, errReleaseInvalid) {
		t.Fatal("missing streaming bound", err)
	}
	if _, err := fetchReleaseFile(url, 5); err != nil {
		t.Fatal("rejected exact limit", err)
	}
}
