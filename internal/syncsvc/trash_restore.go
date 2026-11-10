package syncsvc

import (
	"errors"
	"memodump/internal/appstate"
	"memodump/internal/syncindex"
	"memodump/internal/syncstate"
	"memodump/internal/vaultfs"
	"strings"
)

// RestoreTrash gives an explicitly restored file a fresh sync identity. An old
// tombstone must not remove it again on the next cycle. The replica lock keeps
// the restored paths and index transition invisible to a concurrent cycle.
func RestoreTrash(id string) (*vaultfs.TrashRestoreResult, error) {
	syncOpMu.Lock()
	defer syncOpMu.Unlock()
	if _, err := syncindex.LoadNoteStore(appstate.DataDir); errors.Is(err, syncindex.ErrNotEnabled) {
		return appstate.Repo.RestoreTrash(id)
	} else if err != nil {
		return nil, err
	}
	var restored *vaultfs.TrashRestoreResult
	err := withSyncLifecycleLock(func(_, _, _ string, _ *syncstate.Lock) error {
		index, err := syncindex.LoadNoteStore(appstate.DataDir)
		if err != nil {
			return err
		}
		restored, err = appstate.Repo.RestoreTrashCopy(id)
		if err != nil {
			return err
		}
		for syncID, entry := range index.Index.Notes {
			if entry.Path == restored.Path || (restored.Kind == "folder" && strings.HasPrefix(entry.Path, restored.Path+"/")) {
				if err := index.RemoveNote(syncID); err != nil {
					return err
				}
			}
		}
		if err := index.Save(); err != nil {
			return err
		}
		return appstate.Repo.PermanentDeleteTrash(id)
	})
	return restored, err
}
