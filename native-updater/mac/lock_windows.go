//go:build windows

package main

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
)

// For running the protocol and file-swap tests on the Windows development host.
func lockUpdater(root string) (func(), error) {
	name, err := syscall.UTF16PtrFromString(filepath.Join(root, ".update.lock"))
	if err != nil {
		return nil, err
	}
	h, err := syscall.CreateFile(name, syscall.GENERIC_READ|syscall.GENERIC_WRITE, 0, nil, syscall.OPEN_ALWAYS, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, errors.New("另一项安装正在进行，请稍后重试")
	}
	f := os.NewFile(uintptr(h), "lock")
	return func() { f.Close() }, nil
}
