package main

import "golang.org/x/sys/unix"

func exchangeFolders(live, backup string) error {
	return unix.RenamexNp(live, backup, unix.RENAME_SWAP)
}
