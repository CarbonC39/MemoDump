package syncsvc

import (
	"memodump/internal/appstate"
	"memodump/internal/syncindex"
	"memodump/internal/vaultfs"
	"testing"
)

func TestTrashBeforeSyncAndRestoreUsesFreshIdentity(t *testing.T) {
	root, state := t.TempDir(), t.TempDir()
	setSyncEnv(t, root, state, nil)
	repo, err := vaultfs.New(root)
	if err != nil {
		t.Fatal(err)
	}
	oldRepo := appstate.Repo
	appstate.Repo = repo
	t.Cleanup(func() { appstate.Repo = oldRepo })
	note, err := repo.Create(vaultfs.CreateOptions{Name: "a", Content: "keep me"})
	if err != nil {
		t.Fatal(err)
	}
	entry, err := repo.TrashNote(note.Path, note.Revision)
	if err != nil {
		t.Fatal(err)
	}
	// The trash directory is not evidence that cloud sync was already enabled.
	index, err := syncindex.EnableNoteStore(root)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RestoreTrash(entry.ID); err != nil {
		t.Fatal(err)
	}
	index, err = syncindex.EnableNoteStore(root)
	if err != nil {
		t.Fatal(err)
	}
	oldID, ok := index.IDByPath(note.Path)
	if !ok {
		t.Fatal("missing original identity")
	}
	entry, err = repo.TrashNote(note.Path, "")
	if err != nil {
		t.Fatal(err)
	}
	result, err := RestoreTrash(entry.ID)
	if err != nil {
		t.Fatal(err)
	}
	if result.Path != note.Path {
		t.Fatal("unexpected restore path")
	}
	index, err = syncindex.EnableNoteStore(root)
	if err != nil {
		t.Fatal(err)
	}
	newID, ok := index.IDByPath(note.Path)
	if !ok || newID == oldID {
		t.Fatal("restored file reused its tombstone identity")
	}
	got, err := repo.Get(note.Path, true)
	if err != nil || got.Content != "keep me" {
		t.Fatalf("restored content: %+v %v", got, err)
	}
}
