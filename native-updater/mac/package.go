package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

var filename = regexp.MustCompile("^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$")

func allowedFile(name string) bool {
	if len(name) > 240 || strings.Contains(name, "..") {
		return false
	}
	for _, s := range strings.Split(name, "/") {
		if !filename.MatchString(s) {
			return false
		}
	}
	switch path.Ext(name) {
	case ".js", ".json", ".css", ".html", ".png", ".svg", ".woff", ".woff2":
		return true
	}
	return false
}

// Older releases use different worker dependencies. Check their actual
// local literal imports rather than requiring every file in the latest build.
var workerImports = regexp.MustCompile("(?m)^\\s*importScripts\\s*\\(([^)]*)\\)")
var scriptLiteral = regexp.MustCompile("['\"]([^'\"]+)['\"]")

func installedVersion(folder string) (string, error) {
	file := filepath.Join(folder, "manifest.json")
	info, err := os.Lstat(file)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 1<<20 {
		return "", errors.New("缺少有效的 manifest.json")
	}
	b, err := os.ReadFile(file)
	if err != nil {
		return "", err
	}
	var m struct {
		Version         string
		ManifestVersion int `json:"manifest_version"`
		Key             string
		Background      struct {
			Worker string `json:"service_worker"`
		}
		Action struct {
			Popup string `json:"default_popup"`
		}
		Scripts []struct{ JS, CSS []string } `json:"content_scripts"`
		Icons   map[string]string
	}
	if json.Unmarshal(b, &m) != nil || m.ManifestVersion != 3 || !validVersion(m.Version) || m.Background.Worker != "background.js" {
		return "", errors.New("插件清单或版本号无效")
	}
	// Chrome derives the stable extension ID from the first 128 bits of SHA-256(public key).
	key, err := base64.StdEncoding.DecodeString(m.Key)
	if err != nil {
		return "", errors.New("无法读取扩展标识")
	}
	sum := sha256.Sum256(key)
	id := ""
	for _, v := range sum[:16] {
		id += string([]byte{'a' + v/16, 'a' + v%16})
	}
	if id != extensionID {
		return "", errors.New("不是 Better GMGN 安装包")
	}
	required := []string{"background.js", "content.js", "page-bridge.js", "popup.html", "popup.js"}
	worker, err := limitedFile(filepath.Join(folder, m.Background.Worker), 20<<20)
	if err != nil {
		return "", err
	}
	for _, call := range workerImports.FindAllSubmatch(worker, -1) {
		for _, match := range scriptLiteral.FindAllSubmatch(call[1], -1) {
			required = append(required, strings.TrimPrefix(string(match[1]), "./"))
		}
	}
	if m.Action.Popup != "" {
		required = append(required, m.Action.Popup)
	}
	for _, set := range m.Scripts {
		required = append(required, set.JS...)
		required = append(required, set.CSS...)
	}
	for _, icon := range m.Icons {
		required = append(required, icon)
	}
	for _, name := range required {
		if !allowedFile(name) {
			return "", errors.New("插件引用了非法文件")
		}
		st, err := os.Lstat(filepath.Join(folder, name))
		if err != nil || !st.Mode().IsRegular() || st.Size() == 0 {
			return "", fmt.Errorf("安装包缺少文件：%s", name)
		}
	}
	return m.Version, nil
}

func extract(data []byte, stage, expected string) (string, error) {
	if len(data) > releaseZIPLimit {
		return "", errors.New("安装包超出大小限制")
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) > 512 {
		return "", errors.New("安装包无效")
	}
	seen := map[string]bool{}
	remaining := uint64(50 << 20)
	for _, f := range z.File {
		lower := strings.ToLower(f.Name)
		if !allowedFile(f.Name) || !f.Mode().IsRegular() || seen[lower] {
			return "", errors.New("安装包包含非法路径或重复文件")
		}
		seen[lower] = true
		size := f.UncompressedSize64
		if size == 0 || size > 20<<20 || size > remaining {
			return "", errors.New("安装包文件大小异常")
		}
		remaining -= size
		dst := filepath.Join(stage, filepath.FromSlash(f.Name))
		if err = os.MkdirAll(filepath.Dir(dst), 0700); err != nil {
			return "", err
		}
		src, err := f.Open()
		if err != nil {
			return "", err
		}
		out, err := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			src.Close()
			return "", err
		}
		n, copyErr := io.Copy(out, io.LimitReader(src, int64(size)+1))
		err = errors.Join(copyErr, src.Close(), out.Close())
		if err != nil || n != int64(size) {
			return "", errors.New("安装包解压失败或内容损坏")
		}
	}
	v, err := installedVersion(stage)
	if err != nil {
		return "", err
	}
	if expected != "" && v != expected {
		return "", errors.New("安装包版本与目标版本不符")
	}
	return v, nil
}
