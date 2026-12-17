//go:build !darwin

package main

import (
	"errors"
	"os"
)

// Only for exercising update and recovery logic on non-Mac development hosts.
// Production builds use the single-syscall implementation in swap_darwin.go.
func exchangeFolders(live, backup string) error {
	temp := backup + ".swapping"
	if err := os.Rename(live, temp); err != nil {
		return err
	}
	if err := os.Rename(backup, live); err != nil {
		return errors.Join(err, os.Rename(temp, live))
	}
	return os.Rename(temp, backup)
}
