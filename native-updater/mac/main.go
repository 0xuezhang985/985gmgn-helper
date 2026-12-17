// Better GMGN Native Messaging host. No daemon, elevated privileges or arbitrary paths from the extension.
package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
)

const (
	hostName        = "com.xuezhang985.gmgn_helper"
	extensionID     = "bdhjiabmohplopjledcagfaejbgdeonf"
	extensionOrigin = "chrome-extension://" + extensionID + "/"
	executableName  = "better-gmgn-updater"
)

// Set by the Mac build only. Browser-driven updates verify the published asset separately.
var installSHA256 string

type request struct {
	Action         string
	CurrentVersion string
	Version        string
}
type result map[string]any

func validVersion(s string) bool {
	v := strings.Split(s, ".")
	if len(v) < 3 || len(v) > 4 {
		return false
	}
	for _, part := range v {
		n, err := strconv.ParseUint(part, 10, 16)
		if err != nil || strconv.FormatUint(n, 10) != part {
			return false
		}
	}
	return true
}

func compareVersions(a, b string) int {
	var parts [2][4]int
	for i, v := range []string{a, b} {
		for j, s := range strings.Split(v, ".") {
			parts[i][j], _ = strconv.Atoi(s)
		}
	}
	for j, n := range parts[0] {
		if n != parts[1][j] {
			return n - parts[1][j]
		}
	}
	return 0
}

type updater struct{ root string }

func (u updater) extension() string { return filepath.Join(u.root, "Extension") }

func (u updater) skipped() (string, error) {
	data, err := os.ReadFile(filepath.Join(u.root, "skipped-version"))
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	return strings.TrimSpace(string(data)), err
}

func (u updater) handle(q request) (result, error) {
	switch q.Action {
	case "capabilities":
		return result{"ok": true, "protocolVersion": 2, "extensionPath": u.extension()}, nil
	case "check", "history":
		if !validVersion(q.CurrentVersion) {
			return nil, errors.New("当前插件版本号无效")
		}
		if q.Action == "history" {
			rows, err := releaseHistory(q.CurrentVersion)
			return result{"ok": true, "protocolVersion": 2, "versions": rows}, err
		}
		r, err := latestRelease()
		if err != nil {
			return nil, err
		}
		skip, err := u.skipped()
		if err != nil {
			return nil, err
		}
		newer := compareVersions(r.Version, q.CurrentVersion) > 0
		return result{"ok": true, "protocolVersion": 2, "currentVersion": q.CurrentVersion,
			"latestVersion": r.Version, "releaseUrl": r.ReleaseURL, "summary": r.Summary,
			"updateAvailable": newer && skip != r.Version, "skipped": newer && skip == r.Version}, nil
	case "skip", "update", "rollback":
		if !(q.Action == "skip" && q.Version == "") && !validVersion(q.Version) {
			return nil, errors.New("目标版本号无效")
		}
	default:
		return nil, errors.New("不支持的操作")
	}
	unlock, err := lockUpdater(u.root)
	if err != nil {
		return nil, err
	}
	defer unlock()
	if q.Action == "skip" {
		return result{"ok": true}, atomicWrite(filepath.Join(u.root, "skipped-version"), []byte(q.Version), 0600)
	}
	if err = u.recover(); err != nil {
		return nil, err
	}
	installed, err := installedVersion(u.extension())
	if err != nil {
		return nil, errors.New("请先运行 Mac 安装器修复更新目录")
	}
	rollback := q.Action == "rollback"
	diff := compareVersions(q.Version, installed)
	if diff == 0 {
		return result{"ok": true, "updated": false, "updatedVersion": installed, "extensionPath": u.extension()}, nil
	}
	if q.CurrentVersion != installed {
		return nil, fmt.Errorf("浏览器版本与更新目录不同，请重新加载 %s", u.extension())
	}
	if rollback != (diff < 0) {
		return nil, errors.New("升级只能选择新版，回退只能选择旧版")
	}
	skip, err := u.skipped()
	if err != nil {
		return nil, err
	}
	if !rollback && skip == q.Version {
		return nil, errors.New("请先恢复本次更新提醒")
	}
	r, err := releaseForVersion(q.Version)
	if err != nil {
		return nil, err
	}
	if r.Version != q.Version {
		return nil, errors.New("目标版本与官方返回不一致")
	}
	data, err := downloadRelease(r)
	if err != nil {
		return nil, err
	}
	if err = u.replace(data, q.Version, rollback); err != nil {
		return nil, err
	}
	return result{"ok": true, "updated": true, "updatedVersion": q.Version, "extensionPath": u.extension(),
		"rolledBack": rollback, "releaseUrl": r.ReleaseURL, "sha256": fmt.Sprintf("%x", sha256.Sum256(data))}, nil
}

func (u updater) readMessage(origin string, in io.Reader) (result, error) {
	if origin != extensionOrigin {
		return nil, errors.New("拒绝未授权的扩展来源")
	}
	var size uint32
	if err := binary.Read(in, binary.LittleEndian, &size); err != nil || size == 0 || size > 65536 {
		return nil, errors.New("消息长度无效")
	}
	data := make([]byte, size)
	var q request
	if _, err := io.ReadFull(in, data); err != nil || json.Unmarshal(data, &q) != nil {
		return nil, errors.New("更新请求无效")
	}
	return u.handle(q)
}

func (u updater) serve(origin string, in io.Reader, out io.Writer) error {
	res, err := u.readMessage(origin, in)
	if err != nil {
		res = result{"ok": false, "error": err.Error()}
	}
	data, err := json.Marshal(res)
	if err != nil || len(data) > 1024*1024 {
		return errors.New("响应无效")
	}
	if err = binary.Write(out, binary.LittleEndian, uint32(len(data))); err != nil {
		return err
	}
	_, err = out.Write(data)
	return err
}

func run(args []string) error {
	if runtime.GOOS != "darwin" || os.Geteuid() == 0 {
		return errors.New("请在 macOS 使用当前登录用户运行，不要使用 root")
	}
	home, err := os.UserHomeDir()
	if err != nil || !filepath.IsAbs(home) || home == "/" {
		return errors.New("无法确认用户目录")
	}
	support := filepath.Join(home, "Library", "Application Support")
	u := updater{filepath.Join(support, "Better GMGN")}
	if len(args) == 2 && args[0] == "--install" {
		exe, err := os.Executable()
		if err != nil {
			return err
		}
		if err = u.install(support, exe, args[1], installSHA256); err != nil {
			return err
		}
		fmt.Println("Installed / 已安装:", u.extension())
		return nil
	}
	if len(args) < 1 {
		return errors.New("请从 Better GMGN 调用更新器")
	}
	return u.serve(args[0], os.Stdin, os.Stdout)
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
