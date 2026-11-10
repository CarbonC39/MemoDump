package vaultfs

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestTrashFolderPreservesLatestAcceptedWriteAcrossRepositoryInstances(t *testing.T) {
	root := t.TempDir()
	first, _ := New(root)
	second, _ := New(root)
	if _, err := first.Create(CreateOptions{Name: "a", Folder: "work", Content: "initial"}); err != nil {
		t.Fatal(err)
	}
	var latest atomic.Value
	latest.Store("initial")
	started, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		for i := 0; i < 100; i++ {
			content := fmt.Sprintf("edit-%d", i)
			if _, err := second.Update("work/a.md", UpdateOptions{Content: &content}); err != nil {
				return
			}
			latest.Store(content)
			if i == 0 {
				close(started)
			}
			runtime.Gosched()
		}
	}()
	<-started
	entry, err := first.TrashFolder("work")
	if err != nil {
		t.Fatal(err)
	}
	<-done
	backup, err := first.ReadTrash(entry.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(backup.Files) != 1 || backup.Files[0].Markdown != latest.Load().(string) {
		t.Fatalf("lost accepted write: %+v, want %s", backup.Files, latest.Load())
	}
}

func TestTrashRejectsInvalidUTF8WithoutRemovingSource(t *testing.T) {
	repo, _ := New(t.TempDir())
	data := []byte{0xff, 0xfe, 0x00}
	target := filepath.Join(repo.Root(), "a.md")
	if err := os.WriteFile(target, data, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.TrashNote("a.md", ""); err == nil {
		t.Fatal("accepted lossy JSON backup")
	}
	got, err := os.ReadFile(target)
	if err != nil || string(got) != string(data) {
		t.Fatal("source was changed")
	}
}

func TestTrashNotePreservesMarkdownAndChecksRevision(t *testing.T) {
	root := t.TempDir()
	repo, err := New(root)
	if err != nil {
		t.Fatal(err)
	}
	markdown := "---\r\ntags: [\"x\"]\r\nunknown: keep\r\n---\r\nbody\r\n"
	if err := os.WriteFile(filepath.Join(root, "a.md"), []byte(markdown), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.TrashNote("a.md", "stale"); err != ErrRevisionConflict {
		t.Fatalf("stale trash error = %v", err)
	}
	if _, err := os.Stat(filepath.Join(root, "a.md")); err != nil {
		t.Fatalf("stale CAS removed source: %v", err)
	}

	entry, err := repo.TrashNote("a.md", RevisionOfBytes([]byte(markdown)))
	if err != nil {
		t.Fatal(err)
	}
	if entry.Kind != "note" || entry.OriginalPath != "a.md" {
		t.Fatalf("entry = %+v", entry)
	}
	if _, err := os.Stat(filepath.Join(root, "a.md")); !os.IsNotExist(err) {
		t.Fatalf("source still exists: %v", err)
	}
	doc, err := repo.ReadTrash(entry.ID)
	if err != nil {
		t.Fatal(err)
	}
	if doc.Markdown != markdown || doc.Content != "body\r\n" {
		t.Fatalf("restored markdown/body = %q / %q", doc.Markdown, doc.Content)
	}
}

func TestListTrashIncludesBodyPreviewAndTags(t *testing.T) {
	root := t.TempDir()
	repo, _ := New(root)
	body := strings.Repeat("界🙂", 501)
	markdown := "---\ntags: [alpha, beta]\nauthor: Example\n---\n" + body
	if err := os.WriteFile(filepath.Join(root, "preview.md"), []byte(markdown), 0644); err != nil {
		t.Fatal(err)
	}
	entry, err := repo.TrashNote("preview.md", "")
	if err != nil {
		t.Fatal(err)
	}
	items, err := repo.ListTrash()
	if err != nil || len(items) != 1 {
		t.Fatalf("ListTrash = %+v, %v", items, err)
	}
	got := items[0]
	want := string([]rune(body)[:1000])
	if got.ID != entry.ID || got.Preview != want || len([]rune(got.Preview)) != 1000 {
		t.Fatalf("preview = %q (%d runes)", got.Preview, len([]rune(got.Preview)))
	}
	if strings.Contains(got.Preview, "author:") || strings.Contains(got.Preview, "tags:") {
		t.Fatalf("preview includes front matter: %q", got.Preview[:min(len(got.Preview), 80)])
	}
	if strings.Join(got.Tags, ",") != "alpha,beta" {
		t.Fatalf("tags = %v", got.Tags)
	}
}

func TestTrashRestoreDeduplicatesAndPreservesFolderTree(t *testing.T) {
	root := t.TempDir()
	repo, _ := New(root)
	markdown := "# original\n"
	if err := os.MkdirAll(filepath.Join(root, "notes", "empty", "child"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "notes", "a.md"), []byte(markdown), 0644); err != nil {
		t.Fatal(err)
	}
	folderEntry, err := repo.TrashFolder("notes")
	if err != nil {
		t.Fatal(err)
	}
	if folderEntry.NoteCount != 1 {
		t.Fatalf("noteCount = %d", folderEntry.NoteCount)
	}
	if err := os.MkdirAll(filepath.Join(root, "notes"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "notes", "occupied.md"), []byte("keep"), 0644); err != nil {
		t.Fatal(err)
	}

	result, err := repo.RestoreTrash(folderEntry.ID)
	if err != nil {
		t.Fatal(err)
	}
	if result.Path != "notes (1)" {
		t.Fatalf("restored path = %q", result.Path)
	}
	if got, err := os.ReadFile(filepath.Join(root, "notes (1)", "a.md")); err != nil || string(got) != markdown {
		t.Fatalf("restored file = %q, %v", got, err)
	}
	if info, err := os.Stat(filepath.Join(root, "notes (1)", "empty", "child")); err != nil || !info.IsDir() {
		t.Fatalf("empty folder was not restored: %v", err)
	}
	if got, err := os.ReadFile(filepath.Join(root, "notes", "occupied.md")); err != nil || string(got) != "keep" {
		t.Fatalf("existing destination changed: %q, %v", got, err)
	}
}

func TestTrashFolderRejectsSymlinkAndNonMarkdown(t *testing.T) {
	root := t.TempDir()
	repo, _ := New(root)
	outside := filepath.Join(t.TempDir(), "outside.md")
	if err := os.WriteFile(outside, []byte("outside"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(root, "linked"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(outside, filepath.Join(root, "linked", "link.md")); err != nil {
		t.Skipf("symlink unsupported: %v", err)
	}
	if _, err := repo.TrashFolder("linked"); err != ErrInvalidPath {
		t.Fatalf("symlink folder error = %v", err)
	}

	if err := os.Remove(filepath.Join(root, "linked", "link.md")); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "linked", "data.bin"), []byte("do not lose"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.TrashFolder("linked"); err != ErrInvalidPath {
		t.Fatalf("non-Markdown folder error = %v", err)
	}
}

func TestTrashSettingsAndExpiry(t *testing.T) {
	root := t.TempDir()
	repo, _ := New(root)
	settings, err := repo.TrashSettings()
	if err != nil || settings.AutoEmptyEnabled || settings.RetentionDays != 30 {
		t.Fatalf("defaults = %+v, %v", settings, err)
	}
	if err := repo.SaveTrashSettings(TrashSettings{AutoEmptyEnabled: true, RetentionDays: 1}); err != nil {
		t.Fatal(err)
	}
	if err := repo.SaveTrashSettings(TrashSettings{AutoEmptyEnabled: true, RetentionDays: 366}); err != ErrInvalidPath {
		t.Fatalf("invalid retention error = %v", err)
	}

	if err := os.WriteFile(filepath.Join(root, "old.md"), []byte("old"), 0644); err != nil {
		t.Fatal(err)
	}
	old, err := repo.TrashNote("old.md", "")
	if err != nil {
		t.Fatal(err)
	}
	oldTime := time.Now().Add(-48 * time.Hour).UTC()
	doc, err := repo.ReadTrash(old.ID)
	if err != nil {
		t.Fatal(err)
	}
	doc.DeletedAt = oldTime
	if err := repo.withTrashRecordUpdate(old.ID, func(rec *trashRecord) { rec.DeletedAt = oldTime }); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(filepath.Join(root, "new.md"), []byte("new"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.TrashNote("new.md", ""); err != nil {
		t.Fatal(err)
	}
	removed, err := repo.PurgeExpiredTrash()
	if err != nil || removed != 1 {
		t.Fatalf("purge = %d, %v", removed, err)
	}
	items, err := repo.ListTrash()
	if err != nil || len(items) != 1 || items[0].OriginalPath != "new.md" {
		t.Fatalf("remaining trash = %+v, %v", items, err)
	}
	if _, err := repo.EmptyTrash(); err != nil {
		t.Fatal(err)
	}
	settings, err = repo.TrashSettings()
	if err != nil || !settings.AutoEmptyEnabled || settings.RetentionDays != 1 {
		t.Fatalf("settings after empty = %+v, %v", settings, err)
	}
}

func TestTrashMarkdownScanFailsClosedOnCorruptEntry(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, trashDirName), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, trashDirName, strings.Repeat("a", 32)+".json"), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := TrashMarkdownFiles(root); err == nil {
		t.Fatal("corrupt trash entry should fail the scan")
	}
}

func (r *Repository) withTrashRecordUpdate(id string, update func(*trashRecord)) error {
	record, err := r.readTrashRecord(id)
	if err != nil {
		return err
	}
	update(&record)
	return r.writeTrashRecord(record)
}
