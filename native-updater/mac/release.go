package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"sort"
	"strings"
	"time"
)

const (
	releaseRepo      = "0xuezhang985/985gmgn-helper"
	releaseAPI       = "https://api.github.com/repos/" + releaseRepo + "/releases"
	releaseSite      = "https://github.com/" + releaseRepo + "/releases"
	releaseMirror    = "https://www.985monitor.xyz/bgm/"
	releaseJSONLimit = 4 << 20
	releaseZIPLimit  = 32 << 20
	releaseSumLimit  = 4096
)

type release struct {
	Version    string `json:"version"`
	Summary    string `json:"summary"`
	ReleaseURL string `json:"releaseUrl"`

	mirror, checksum       bool
	digest, checksumDigest string
}

type githubRelease struct {
	Tag        string `json:"tag_name"`
	Body       string `json:"body"`
	Draft      bool   `json:"draft"`
	Prerelease bool   `json:"prerelease"`
	Assets     []struct {
		Name   string `json:"name"`
		URL    string `json:"browser_download_url"`
		Digest string `json:"digest"`
	} `json:"assets"`
}

var (
	errReleaseOffline  = errors.New("发布源暂时不可用")
	errReleaseRedirect = errors.New("拒绝不受信任的下载跳转")
	errReleaseInvalid  = errors.New("发布信息无效或缺少正式版安装包")
	errReleaseHash     = errors.New("安装包 SHA256 校验失败")
	releaseClient      = &http.Client{Timeout: 40 * time.Second, CheckRedirect: checkReleaseRedirect}
)

// Metadata stays at its original endpoint. GitHub uses signed CDN URLs for assets;
// the legacy monitor mirror may only redirect to the same file on the official site.
func checkReleaseRedirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	if len(via) == 0 || len(via) > 3 || u.Scheme != "https" || u.User != nil || u.Opaque != "" {
		return errReleaseRedirect
	}
	first := via[0].URL.String()
	if strings.HasPrefix(first, releaseSite+"/download/v") {
		switch u.Host {
		case "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com":
			return nil
		}
	}
	if path, ok := strings.CutPrefix(first, releaseMirror); ok && u.String() == "https://bettergmgn.com/"+path {
		return nil
	}
	return errReleaseRedirect
}

// Only availability failures may switch sources. Invalid metadata, unsafe redirects,
// oversized bodies and bad checksums must never retrigger a mirror download.
func fetchReleaseFile(url string, limit int64) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, errReleaseInvalid
	}
	req.Header.Set("User-Agent", "985gmgn-updater-mac/1.0")
	if strings.HasPrefix(url, releaseAPI) {
		req.Header.Set("Accept", "application/vnd.github+json")
	}
	client := *releaseClient
	if limit != releaseZIPLimit {
		// Both the primary and the fallback must fit the browser check deadline.
		client.Timeout = 8 * time.Second
	}
	resp, err := client.Do(req)
	if err != nil {
		if errors.Is(err, errReleaseRedirect) {
			return nil, errReleaseRedirect
		}
		var certErr *tls.CertificateVerificationError
		if errors.As(err, &certErr) {
			return nil, errors.New("发布源 TLS 证书验证失败")
		}
		// Do not put signed CDN URLs into native messaging responses.
		return nil, errReleaseOffline
	}
	defer resp.Body.Close()
	if resp.StatusCode == 403 || resp.StatusCode == 408 || resp.StatusCode == 429 || resp.StatusCode >= 500 {
		return nil, errReleaseOffline
	}
	if resp.StatusCode != http.StatusOK || resp.ContentLength > limit {
		return nil, errReleaseInvalid
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if int64(len(data)) > limit || errors.Is(err, io.ErrUnexpectedEOF) ||
		(resp.ContentLength >= 0 && err == nil && int64(len(data)) != resp.ContentLength) {
		return nil, errReleaseInvalid
	}
	if err != nil {
		return nil, errReleaseOffline
	}
	return data, nil
}

func releaseSummary(body string) string {
	body = strings.ReplaceAll(body, "\r\n", "\n")
	if _, section, found := strings.Cut(body, "## 本版重点"); found {
		body, _, _ = strings.Cut(section, "\n## ")
	}
	body = strings.NewReplacer("#", "", "*", "", "\x60", "", ">", "").Replace(body)
	s := strings.Join(strings.Fields(body), " ")
	if s == "" {
		return "本版未提供简介，可点击查看完整更新说明。"
	}
	if runes := []rune(s); len(runes) > 260 {
		return string(runes[:260]) + "…"
	}
	return s
}

func releaseZIPName(version string) string { return "985gmgn-helper-v" + version + ".zip" }

func releaseDigest(text string) (string, error) {
	if text == "" {
		return "", nil
	}
	hash := strings.TrimPrefix(strings.ToLower(text), "sha256:")
	if len(hash) != sha256.Size*2 {
		return "", errReleaseHash
	}
	if _, err := hex.DecodeString(hash); err != nil {
		return "", errReleaseHash
	}
	return hash, nil
}

func parseGithubRelease(g githubRelease) (release, error) {
	version, ok := strings.CutPrefix(g.Tag, "v")
	if !ok || !validVersion(version) || g.Draft || g.Prerelease {
		return release{}, errReleaseInvalid
	}
	r := release{Version: version, ReleaseURL: releaseSite + "/tag/" + g.Tag}
	name := releaseZIPName(version)
	hasZip := false
	for _, asset := range g.Assets {
		if asset.Name != name && asset.Name != name+".sha256" {
			continue
		}
		if asset.URL != releaseSite+"/download/"+g.Tag+"/"+asset.Name {
			return release{}, errReleaseInvalid
		}
		digest, err := releaseDigest(asset.Digest)
		if err != nil {
			return release{}, err
		}
		if asset.Name == name {
			if hasZip {
				return release{}, errReleaseInvalid
			}
			hasZip, r.digest = true, digest
		} else {
			if r.checksum {
				return release{}, errReleaseInvalid
			}
			r.checksum, r.checksumDigest = true, digest
		}
	}
	if !hasZip || (!r.checksum && r.digest == "") {
		return release{}, errReleaseInvalid
	}
	r.Summary = releaseSummary(g.Body)
	return r, nil
}

func mirrorRelease(version string) (release, error) {
	if version == "" {
		data, err := fetchReleaseFile(releaseMirror+"version.json", releaseJSONLimit)
		if err != nil {
			return release{}, err
		}
		var meta struct {
			Version string `json:"version"`
		}
		if json.Unmarshal(data, &meta) != nil {
			return release{}, errReleaseInvalid
		}
		version = strings.TrimPrefix(meta.Version, "v")
	}
	if !validVersion(version) {
		return release{}, errReleaseInvalid
	}
	return release{Version: version, ReleaseURL: releaseSite + "/tag/v" + version, Summary: releaseSummary(""), mirror: true, checksum: true}, nil
}

func getRelease(endpoint, version string) (release, error) {
	data, err := fetchReleaseFile(endpoint, releaseJSONLimit)
	if errors.Is(err, errReleaseOffline) {
		return mirrorRelease(version)
	}
	if err != nil {
		return release{}, err
	}
	var g githubRelease
	if json.Unmarshal(data, &g) != nil || (version != "" && g.Tag != "v"+version) {
		return release{}, errReleaseInvalid
	}
	return parseGithubRelease(g)
}

func latestRelease() (release, error) { return getRelease(releaseAPI+"/latest", "") }

func releaseForVersion(version string) (release, error) {
	if !validVersion(version) {
		return release{}, errReleaseInvalid
	}
	return getRelease(releaseAPI+"/tags/v"+version, version)
}

func releaseHistory(current string) ([]release, error) {
	if !validVersion(current) {
		return nil, errReleaseInvalid
	}
	data, err := fetchReleaseFile(releaseAPI+"?per_page=30", releaseJSONLimit)
	if errors.Is(err, errReleaseOffline) {
		// The mirror only publishes its current version, not a history index.
		r, err := mirrorRelease("")
		if err != nil {
			return nil, err
		}
		if compareVersions(r.Version, current) < 0 {
			return []release{r}, nil
		}
		return []release{}, nil
	}
	if err != nil {
		return nil, err
	}
	var rows []json.RawMessage
	if json.Unmarshal(data, &rows) != nil || rows == nil {
		return nil, errReleaseInvalid
	}
	items := make([]release, 0, 10)
	seen := make(map[string]bool)
	for _, row := range rows {
		var g githubRelease
		if json.Unmarshal(row, &g) != nil {
			continue
		}
		r, err := parseGithubRelease(g)
		if err == nil && !seen[r.Version] && compareVersions(r.Version, current) < 0 {
			seen[r.Version] = true
			items = append(items, r)
		}
	}
	sort.Slice(items, func(i, j int) bool { return compareVersions(items[i].Version, items[j].Version) > 0 })
	if len(items) > 10 {
		items = items[:10]
	}
	return items, nil
}

func releaseAsset(r release, name string, limit int64) ([]byte, error) {
	if !r.mirror {
		data, err := fetchReleaseFile(releaseSite+"/download/v"+r.Version+"/"+name, limit)
		// A validated GitHub ZIP digest already suffices when only the checksum
		// file is unreachable. Never replace it with a different source's sum.
		if !errors.Is(err, errReleaseOffline) || (limit == releaseSumLimit && r.digest != "") {
			return data, err
		}
	}
	return fetchReleaseFile(releaseMirror+"dl/"+name, limit)
}

func releaseHash(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func downloadRelease(r release) ([]byte, error) {
	if !validVersion(r.Version) || (!r.checksum && r.digest == "") {
		return nil, errReleaseInvalid
	}
	name := releaseZIPName(r.Version)
	data, err := releaseAsset(r, name, releaseZIPLimit)
	if err != nil {
		return nil, err
	}
	actual := releaseHash(data)
	if r.digest != "" && r.digest != actual {
		return nil, errReleaseHash
	}
	if r.checksum {
		sum, err := releaseAsset(r, name+".sha256", releaseSumLimit)
		if err != nil {
			if r.digest == "" || !errors.Is(err, errReleaseOffline) {
				return nil, err
			}
		} else {
			if r.checksumDigest != "" && r.checksumDigest != releaseHash(sum) {
				return nil, errReleaseHash
			}
			fields := strings.Fields(string(sum))
			if len(fields) < 1 || len(fields) > 2 || !strings.EqualFold(fields[0], actual) ||
				(len(fields) == 2 && strings.TrimPrefix(fields[1], "*") != name) {
				return nil, errReleaseHash
			}
		}
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) == 0 {
		return nil, errors.New("安装包不是有效的 ZIP 文件")
	}
	return data, nil
}
