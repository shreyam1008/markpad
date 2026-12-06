//go:build !windows

package main

func keepLegacyInstanceLock(string, []string) (func(), int) {
	return func() {}, 0
}
