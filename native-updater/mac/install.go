package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

// Always prepare files on the destination volume before replacing a working file.
func atomicWrite(dst string, b []byte, mode os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(dst), ".write-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Chmod(mode)
	}
	if err == nil {
		err = f.Sync()
	}
	if err = errors.Join(err, f.Close()); err != nil {
		return err
	}
	return os.Rename(f.Name(), dst)
}

func checkFolder(dir string) (bool, error) {
	st, err := os.Lstat(dir)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
		return false, fmt.Errorf("安装路径不是普通目录：%s", dir)
	}
	return true, nil
}

var errDamagedBackup = errors.New("备份无效，请重新安装")

func (u updater) recover() error {
	live, err := checkFolder(u.extension())
	if err != nil {
		return err
	}
	backup := filepath.Join(u.root, "Previous")
	prev, err := checkFolder(backup)
	if err != nil {
		return err
	}
	if !live && prev {
		if _, err = installedVersion(backup); err != nil {
			return errDamagedBackup
		}
		return os.Rename(backup, u.extension())
	}
	return nil
}

// Caller holds the per-user lock. Never edit a running extension in place.
func (u updater) replace(data []byte, expected string, rollback bool) error {
	stage, err := os.MkdirTemp(u.root, ".stage-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	v, err := extract(data, stage, expected)
	if err != nil {
		return err
	}
	live, backup := u.extension(), filepath.Join(u.root, "Previous")
	exists, err := checkFolder(live)
	if err != nil {
		return err
	}
	if !exists {
		return os.Rename(stage, live)
	}
	prev, err := installedVersion(live)
	if expected != "" && err != nil {
		return err
	}
	if err == nil && expected == "" && compareVersions(v, prev) < 0 {
		return errors.New("安装包比已安装版本旧，请使用插件内的历史回退")
	}
	if _, err = checkFolder(backup); err != nil {
		return err
	}
	if err = os.RemoveAll(backup); err != nil {
		return err
	}
	// Stage under the backup name first. macOS RENAME_SWAP exchanges both
	// directories in one operation, so the live browser path is never missing.
	if err = os.Rename(stage, backup); err != nil {
		return err
	}
	if err = exchangeFolders(live, backup); err != nil {
		return fmt.Errorf("切换版本失败，请检查磁盘格式与目录权限：%w", err)
	}
	if rollback {
		if err = atomicWrite(filepath.Join(u.root, "skipped-version"), []byte(prev), 0600); err != nil {
			return errors.Join(err, exchangeFolders(live, backup))
		}
	}
	return nil
}

func limitedFile(name string, limit int64) ([]byte, error) {
	f, err := os.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() < 1 || info.Size() > limit {
		return nil, errors.New("安装文件大小或类型异常")
	}
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || int64(len(b)) != info.Size() {
		return nil, errors.New("读取安装文件失败")
	}
	return b, nil
}

// Keep the previous file in the same folder until the entire installer commits.
// A hard link makes rollback possible even if writing the next file runs out of space.
func installFile(dst string, data []byte, mode os.FileMode) (finish func(bool) error, err error) {
	st, err := os.Lstat(dst)
	exists := err == nil
	if !exists && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	var backup string
	if exists {
		if !st.Mode().IsRegular() {
			return nil, fmt.Errorf("无法覆盖非普通文件：%s", dst)
		}
		dir, err := os.MkdirTemp(filepath.Dir(dst), ".bgm-backup-")
		if err != nil {
			return nil, err
		}
		backup = filepath.Join(dir, "original")
		if err = os.Link(dst, backup); err != nil {
			os.Remove(dir)
			return nil, err
		}
	}
	finish = func(commit bool) error {
		if !exists {
			if !commit {
				return os.Remove(dst)
			}
			return nil
		}
		if !commit {
			if err := os.Rename(backup, dst); err != nil {
				return err // Retain the backup if the filesystem refuses recovery.
			}
		}
		return os.RemoveAll(filepath.Dir(backup))
	}
	if err := atomicWrite(dst, data, mode); err != nil {
		if exists {
			_ = finish(true)
		}
		return nil, err
	}
	return finish, nil
}

func (u updater) install(support, exe, archive, digest string) (err error) {
	data, err := limitedFile(archive, releaseZIPLimit)
	if err != nil {
		return err
	}
	if releaseHash(data) != digest {
		return errors.New("初始安装 ZIP 与本更新器不匹配")
	}
	binary, err := limitedFile(exe, 80<<20)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(u.root, 0700); err != nil {
		return err
	}
	if _, err = checkFolder(u.root); err != nil {
		return err
	}
	unlock, err := lockUpdater(u.root)
	if err != nil {
		return err
	}
	defer unlock()
	// A verified installer can repair a missing live copy even if its backup is broken.
	if err = u.recover(); err != nil && !errors.Is(err, errDamagedBackup) {
		return err
	}
	host := filepath.Join(u.root, executableName)
	// Neither browser needs a system-wide host.
	manifest, err := json.Marshal(result{"name": hostName, "description": "Better GMGN updater",
		"path": host, "type": "stdio", "allowed_origins": []string{extensionOrigin}})
	if err != nil {
		return err
	}
	var targets []string
	for _, base := range []string{"Google/Chrome", "Microsoft Edge"} {
		dir := filepath.Join(support, base, "NativeMessagingHosts")
		if err = os.MkdirAll(dir, 0700); err != nil {
			return err
		}
		if _, err = checkFolder(dir); err != nil {
			return err
		}
		targets = append(targets, filepath.Join(dir, hostName+".json"))
	}
	// Swap the extension last. On earlier failure restore the host and registrations
	// in reverse order, without changing the active extension.
	var writes []func(bool) error
	defer func() {
		commit := err == nil
		for i := len(writes) - 1; i >= 0; i-- {
			if cleanup := writes[i](commit); !commit {
				err = errors.Join(err, cleanup)
			}
		}
	}()
	finish, err := installFile(host, binary, 0700)
	if err != nil {
		return err
	}
	writes = append(writes, finish)
	for _, dst := range targets {
		finish, err = installFile(dst, manifest, 0600)
		if err != nil {
			return err
		}
		writes = append(writes, finish)
	}
	return u.replace(data, "", false)
}
