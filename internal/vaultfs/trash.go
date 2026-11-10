package vaultfs

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	trashDirName      = TrashDir
	trashSettingsName = ".trash/settings.json"
)

var ErrTrashNotFound = errors.New("trash entry not found")

// TrashSettings controls optional age-based emptying. It is disabled by default.
type TrashSettings struct {
	AutoEmptyEnabled bool `json:"autoEmptyEnabled"`
	RetentionDays    int  `json:"retentionDays"`
}

// TrashEntry is the list-safe metadata for one reversible deletion.
type TrashEntry struct {
	ID           string    `json:"id"`
	Kind         string    `json:"kind"`
	OriginalPath string    `json:"originalPath"`
	DeletedAt    time.Time `json:"deletedAt"`
	Name         string    `json:"name"`
	NoteCount    int       `json:"noteCount"`
	Preview      string    `json:"preview,omitempty"`
	Tags         []string  `json:"tags,omitempty"`
}

// TrashFile is one Markdown file captured by a folder deletion.
type TrashFile struct {
	Path     string `json:"path"`
	Markdown string `json:"markdown"`
}

// TrashDocument is the full entry returned by the read endpoint.
type TrashDocument struct {
	TrashEntry
	Markdown string      `json:"markdown,omitempty"`
	Content  string      `json:"content,omitempty"`
	Files    []TrashFile `json:"files,omitempty"`
	Folders  []string    `json:"folders,omitempty"`
}

type trashRecord struct {
	TrashDocument
}

func defaultTrashSettings() TrashSettings {
	return TrashSettings{AutoEmptyEnabled: false, RetentionDays: 30}
}

func newTrashID() (string, error) {
	var data [16]byte
	if _, err := rand.Read(data[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(data[:]), nil
}

func (r *Repository) trashRoot(create bool) (string, error) {
	trash := filepath.Join(r.root, TrashDir)
	info, err := os.Lstat(trash)
	if os.IsNotExist(err) && create {
		if err := os.Mkdir(trash, 0700); err != nil && !os.IsExist(err) {
			return "", err
		}
		info, err = os.Lstat(trash)
	}
	if os.IsNotExist(err) && !create {
		return "", os.ErrNotExist
	}
	if err != nil {
		return "", err
	}
	if info.Mode()&os.ModeSymlink != 0 || !info.IsDir() {
		return "", ErrInvalidPath
	}
	return trash, nil
}

func readRegularNoFollow(abs string) ([]byte, error) {
	info, err := os.Lstat(abs)
	if err != nil {
		return nil, err
	}
	if info.Mode()&os.ModeSymlink != 0 || !info.Mode().IsRegular() {
		return nil, ErrInvalidPath
	}
	f, err := openNoFollow(abs)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(f)
}

func (r *Repository) writeTrashRecord(record trashRecord) error {
	root, err := r.trashRoot(true)
	if err != nil {
		return err
	}
	data, err := json.Marshal(record)
	if err != nil {
		return err
	}
	return writeAtomic(filepath.Join(root, record.ID+".json"), data, 0600)
}

func (r *Repository) readTrashRecord(id string) (trashRecord, error) {
	if len(id) != 32 {
		return trashRecord{}, ErrTrashNotFound
	}
	if _, err := hex.DecodeString(id); err != nil {
		return trashRecord{}, ErrTrashNotFound
	}
	root, err := r.trashRoot(false)
	if err != nil {
		return trashRecord{}, err
	}
	data, err := readRegularNoFollow(filepath.Join(root, id+".json"))
	if os.IsNotExist(err) {
		return trashRecord{}, ErrTrashNotFound
	}
	if err != nil {
		return trashRecord{}, err
	}
	var record trashRecord
	if err := json.Unmarshal(data, &record); err != nil || record.ID != id || (record.Kind != "note" && record.Kind != "folder") {
		return trashRecord{}, ErrInvalidPath
	}
	return record, nil
}

// TrashNote durably writes the full original Markdown and metadata before
// deleting the source. A stale CAS revision leaves both source and trash alone.
func (r *Repository) TrashNote(rel, baseRevision string) (*TrashEntry, error) {
	r.treeMu.RLock()
	defer r.treeMu.RUnlock()
	if err := rejectReserved(rel); err != nil {
		return nil, ErrInvalidPath
	}
	abs, err := r.resolve(rel)
	if err != nil {
		return nil, err
	}
	var result *TrashEntry
	err = r.locks.withLock([]string{rel, trashDirName}, func() error {
		if err := r.checkPathNoSymlink(rel, false); err != nil {
			return err
		}
		markdown, err := readRegularNoFollow(abs)
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if baseRevision != "" && RevisionOfBytes(markdown) != baseRevision {
			return ErrRevisionConflict
		}
		if !utf8.Valid(markdown) {
			return ErrInvalidPath
		}
		id, err := newTrashID()
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		entry := TrashEntry{ID: id, Kind: "note", OriginalPath: rel, DeletedAt: now, Name: strings.TrimSuffix(path.Base(rel), ".md"), NoteCount: 1}
		if err := r.writeTrashRecord(trashRecord{TrashDocument: TrashDocument{TrashEntry: entry, Markdown: string(markdown)}}); err != nil {
			return err
		}
		if err := os.Remove(abs); err != nil {
			return err
		}
		r.cache.delete(abs)
		result = &entry
		return nil
	})
	return result, err
}

// checkPathNoSymlink checks every in-repository component without following
// symlinks. The repository root itself may be a trusted symlink supplied by
// the operating system/user; descendants are the untrusted boundary.
func (r *Repository) checkPathNoSymlink(rel string, allowMissing bool) error {
	if _, err := r.resolve(rel); err != nil {
		return ErrInvalidPath
	}
	current := r.root
	parts := strings.Split(filepath.ToSlash(rel), "/")
	for i, part := range parts {
		if part == "" || part == "." || part == ".." {
			return ErrInvalidPath
		}
		current = filepath.Join(current, filepath.FromSlash(part))
		info, err := os.Lstat(current)
		if os.IsNotExist(err) && allowMissing {
			continue
		}
		if err != nil {
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 || (i < len(parts)-1 && !info.IsDir()) {
			return ErrInvalidPath
		}
	}
	return nil
}

// TrashFolder stores every Markdown file and empty directory as one trash
// entry, then removes the original tree. Symlinks and non-Markdown files are
// rejected so deletion cannot silently discard data outside the note model.
func (r *Repository) TrashFolder(rel string) (*TrashEntry, error) {
	r.treeMu.Lock()
	defer r.treeMu.Unlock()
	if err := rejectReserved(rel); err != nil {
		return nil, ErrInvalidPath
	}
	abs, err := r.resolve(rel)
	if err != nil {
		return nil, err
	}
	var result *TrashEntry
	err = r.locks.withLock([]string{rel, trashDirName}, func() error {
		if err := r.checkPathNoSymlink(rel, false); err != nil {
			return err
		}
		info, err := os.Lstat(abs)
		if os.IsNotExist(err) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return ErrInvalidPath
		}
		files := make([]TrashFile, 0)
		folders := make([]string, 0)
		walkErr := filepath.Walk(abs, func(current string, fi os.FileInfo, walkErr error) error {
			if walkErr != nil {
				return walkErr
			}
			if fi.Mode()&os.ModeSymlink != 0 {
				return ErrInvalidPath
			}
			relative, err := filepath.Rel(abs, current)
			if err != nil {
				return err
			}
			if fi.IsDir() {
				if relative != "." {
					folders = append(folders, filepath.ToSlash(relative))
				}
				return nil
			}
			if !fi.Mode().IsRegular() || !strings.EqualFold(filepath.Ext(fi.Name()), ".md") {
				return ErrInvalidPath
			}
			data, err := readRegularNoFollow(current)
			if err != nil {
				return err
			}
			if !utf8.Valid(data) {
				return ErrInvalidPath
			}
			files = append(files, TrashFile{Path: filepath.ToSlash(relative), Markdown: string(data)})
			return nil
		})
		if walkErr != nil {
			return walkErr
		}
		sort.Slice(files, func(i, j int) bool { return files[i].Path < files[j].Path })
		sort.Strings(folders)
		id, err := newTrashID()
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		entry := TrashEntry{ID: id, Kind: "folder", OriginalPath: rel, DeletedAt: now, Name: path.Base(rel), NoteCount: len(files)}
		if err := r.writeTrashRecord(trashRecord{TrashDocument: TrashDocument{TrashEntry: entry, Files: files, Folders: folders}}); err != nil {
			return err
		}
		r.cache.deletePrefix(abs + string(filepath.Separator))
		// Remove leaves before parents. The complete tree is already backed up;
		// any failure leaves the backup available and the remaining source intact.
		for i := len(files) - 1; i >= 0; i-- {
			fileAbs := filepath.Join(abs, filepath.FromSlash(files[i].Path))
			if err := r.checkPathNoSymlink(path.Join(rel, files[i].Path), false); err != nil {
				return err
			}
			current, err := readRegularNoFollow(fileAbs)
			if err != nil {
				return err
			}
			if !bytes.Equal(current, []byte(files[i].Markdown)) {
				return ErrRevisionConflict
			}
			if err := os.Remove(fileAbs); err != nil {
				return err
			}
			r.cache.delete(fileAbs)
		}
		for i := len(folders) - 1; i >= 0; i-- {
			dirAbs := filepath.Join(abs, filepath.FromSlash(folders[i]))
			if err := os.Remove(dirAbs); err != nil {
				return err
			}
		}
		if err := os.Remove(abs); err != nil {
			return err
		}
		r.cache.deletePrefix(abs + string(filepath.Separator))
		result = &entry
		return nil
	})
	return result, err
}

func (r *Repository) ListTrash() ([]TrashEntry, error) {
	root, err := r.trashRoot(false)
	if os.IsNotExist(err) {
		return []TrashEntry{}, nil
	}
	if err != nil {
		return nil, err
	}
	items, err := os.ReadDir(root)
	if os.IsNotExist(err) {
		return []TrashEntry{}, nil
	}
	if err != nil {
		return nil, err
	}
	entries := make([]TrashEntry, 0, len(items))
	for _, item := range items {
		if item.Name() == "settings.json" || strings.HasPrefix(item.Name(), ".memodump-") {
			continue
		}
		if item.IsDir() || !strings.HasSuffix(item.Name(), ".json") {
			return nil, ErrInvalidPath
		}
		id := strings.TrimSuffix(item.Name(), ".json")
		record, err := r.readTrashRecord(id)
		if err != nil {
			return nil, err
		}
		entry := record.TrashEntry
		if entry.Kind == "note" {
			doc := ParseDocument(record.Markdown)
			preview := []rune(doc.Body)
			if len(preview) > 1000 {
				preview = preview[:1000]
			}
			entry.Preview = string(preview)
			entry.Tags = doc.Tags
		}
		entries = append(entries, entry)
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].DeletedAt.After(entries[j].DeletedAt) })
	return entries, nil
}

func (r *Repository) ReadTrash(id string) (*TrashDocument, error) {
	record, err := r.readTrashRecord(id)
	if err != nil {
		return nil, err
	}
	if record.Kind == "note" {
		record.Content = ParseDocument(record.Markdown).Body
	}
	return &record.TrashDocument, nil
}

func (r *Repository) PermanentDeleteTrash(id string) error {
	if _, err := r.readTrashRecord(id); err != nil {
		return err
	}
	root, err := r.trashRoot(false)
	if err != nil {
		return err
	}
	release := r.locks.acquire(trashDirName)
	defer release()
	return os.Remove(filepath.Join(root, id+".json"))
}

func (r *Repository) EmptyTrash() (int, error) {
	root, err := r.trashRoot(false)
	if err != nil {
		if os.IsNotExist(err) {
			return 0, nil
		}
		return 0, err
	}
	release := r.locks.acquire(trashDirName)
	defer release()
	items, err := os.ReadDir(root)
	if os.IsNotExist(err) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	removed := 0
	for _, item := range items {
		if item.Name() == "settings.json" || strings.HasPrefix(item.Name(), ".memodump-") {
			continue
		}
		if item.IsDir() || !strings.HasSuffix(item.Name(), ".json") {
			return removed, ErrInvalidPath
		}
		if _, err := readRegularNoFollow(filepath.Join(root, item.Name())); err != nil {
			return removed, err
		}
		if err := os.Remove(filepath.Join(root, item.Name())); err != nil {
			return removed, err
		}
		removed++
	}
	return removed, nil
}

// RestoreTrash restores without overwriting any existing note or folder. A
// conflicting basename receives a deterministic numeric suffix.
func (r *Repository) RestoreTrash(id string) (*TrashRestoreResult, error) {
	return r.restoreTrash(id, true)
}

// RestoreTrashCopy retains the backup until the caller commits related state.
func (r *Repository) RestoreTrashCopy(id string) (*TrashRestoreResult, error) {
	return r.restoreTrash(id, false)
}

func (r *Repository) restoreTrash(id string, consume bool) (*TrashRestoreResult, error) {
	r.treeMu.Lock()
	defer r.treeMu.Unlock()
	record, err := r.readTrashRecord(id)
	if err != nil {
		return nil, err
	}
	if err := rejectReserved(record.OriginalPath); err != nil {
		return nil, ErrInvalidPath
	}
	if record.Kind == "note" {
		base := strings.TrimSuffix(record.OriginalPath, ".md")
		for n := 0; ; n++ {
			target := record.OriginalPath
			if n > 0 {
				target = base + " (" + strconv.Itoa(n) + ").md"
			}
			if err := r.restoreNotePath(target, record.Markdown); err == ErrNameConflict {
				continue
			} else if err != nil {
				return nil, err
			}
			if consume {
				if err := r.PermanentDeleteTrash(id); err != nil {
					return nil, err
				}
			}
			return &TrashRestoreResult{Path: target, Kind: record.Kind}, nil
		}
	}
	base := record.OriginalPath
	for n := 0; ; n++ {
		target := base
		if n > 0 {
			target = base + " (" + strconv.Itoa(n) + ")"
		}
		if err := r.restoreFolderPath(target, record.Files, record.Folders); err == ErrNameConflict {
			continue
		} else if err != nil {
			return nil, err
		}
		if consume {
			if err := r.PermanentDeleteTrash(id); err != nil {
				return nil, err
			}
		}
		return &TrashRestoreResult{Path: target, Kind: record.Kind}, nil
	}
}

type TrashRestoreResult struct {
	Path string `json:"path"`
	Kind string `json:"kind"`
}

func (r *Repository) ensureParents(rel string) error {
	parent := path.Dir(rel)
	if parent == "." || parent == "" {
		return nil
	}
	if err := r.checkPathNoSymlink(parent, true); err != nil && !os.IsNotExist(err) {
		return err
	}
	parts := strings.Split(parent, "/")
	current := r.root
	for _, part := range parts {
		current = filepath.Join(current, filepath.FromSlash(part))
		info, err := os.Lstat(current)
		if os.IsNotExist(err) {
			if err := os.Mkdir(current, 0755); err != nil && !os.IsExist(err) {
				return err
			}
			info, err = os.Lstat(current)
		}
		if err != nil {
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 || !info.IsDir() {
			return ErrInvalidPath
		}
	}
	return nil
}

func (r *Repository) restoreNotePath(target, markdown string) error {
	if err := rejectReserved(target); err != nil {
		return ErrInvalidPath
	}
	if err := r.ensureParents(target); err != nil {
		return err
	}
	abs, err := r.resolve(target)
	if err != nil {
		return err
	}
	release := r.locks.acquire(target)
	defer release()
	if _, err := os.Lstat(abs); err == nil {
		return ErrNameConflict
	} else if !os.IsNotExist(err) {
		return err
	}
	if err := writeAtomic(abs, []byte(markdown), 0644); err != nil {
		return err
	}
	r.cache.delete(abs)
	return nil
}

func (r *Repository) restoreFolderPath(target string, files []TrashFile, folders []string) error {
	if err := rejectReserved(target); err != nil {
		return ErrInvalidPath
	}
	if err := r.ensureParents(target); err != nil {
		return err
	}
	abs, err := r.resolve(target)
	if err != nil {
		return err
	}
	release := r.locks.acquire(target)
	defer release()
	if _, err := os.Lstat(abs); err == nil {
		return ErrNameConflict
	} else if !os.IsNotExist(err) {
		return err
	}
	stage, err := os.MkdirTemp(filepath.Dir(abs), ".memodump-restore-*")
	if err != nil {
		return err
	}
	committed := false
	defer func() {
		if !committed {
			removeTreeNoFollow(stage)
		}
	}()
	for _, folder := range folders {
		clean := path.Clean(folder)
		if clean == "." || strings.HasPrefix(clean, "../") || clean == ".." || path.IsAbs(clean) || strings.ContainsAny(folder, "\\:\x00") || ContainsReservedSegment(clean) {
			return ErrInvalidPath
		}
		if err := os.MkdirAll(filepath.Join(stage, filepath.FromSlash(clean)), 0755); err != nil {
			return err
		}
	}
	for _, file := range files {
		clean := path.Clean(file.Path)
		if clean == "." || strings.HasPrefix(clean, "../") || clean == ".." || path.IsAbs(clean) || !strings.EqualFold(path.Ext(clean), ".md") || strings.ContainsAny(file.Path, "\\:\x00") || ContainsReservedSegment(clean) {
			return ErrInvalidPath
		}
		fileAbs := filepath.Join(stage, filepath.FromSlash(clean))
		if err := os.MkdirAll(filepath.Dir(fileAbs), 0755); err != nil {
			return err
		}
		if err := writeAtomic(fileAbs, []byte(file.Markdown), 0644); err != nil {
			return err
		}
	}
	if err := os.Rename(stage, abs); err != nil {
		if os.IsExist(err) {
			return ErrNameConflict
		}
		return err
	}
	committed = true
	r.cache.deletePrefix(abs + string(filepath.Separator))
	return nil
}

func removeTreeNoFollow(root string) {
	var dirs []string
	_ = filepath.Walk(root, func(current string, info os.FileInfo, err error) error {
		if err != nil {
			return nil
		}
		if info.IsDir() && info.Mode()&os.ModeSymlink == 0 {
			dirs = append(dirs, current)
			return nil
		}
		_ = os.Remove(current)
		return nil
	})
	for i := len(dirs) - 1; i >= 0; i-- {
		_ = os.Remove(dirs[i])
	}
}

func (r *Repository) TrashSettings() (TrashSettings, error) {
	if _, err := r.trashRoot(false); os.IsNotExist(err) {
		return defaultTrashSettings(), nil
	} else if err != nil {
		return TrashSettings{}, err
	}
	abs := filepath.Join(r.root, trashSettingsName)
	data, err := readRegularNoFollow(abs)
	if os.IsNotExist(err) {
		return defaultTrashSettings(), nil
	}
	if err != nil {
		return TrashSettings{}, err
	}
	settings := defaultTrashSettings()
	if err := json.Unmarshal(data, &settings); err != nil {
		return TrashSettings{}, err
	}
	if settings.RetentionDays < 1 || settings.RetentionDays > 365 {
		return TrashSettings{}, ErrInvalidPath
	}
	return settings, nil
}

func (r *Repository) SaveTrashSettings(settings TrashSettings) error {
	if settings.RetentionDays < 1 || settings.RetentionDays > 365 {
		return ErrInvalidPath
	}
	if _, err := r.trashRoot(true); err != nil {
		return err
	}
	data, err := json.Marshal(settings)
	if err != nil {
		return err
	}
	release := r.locks.acquire(trashSettingsName)
	defer release()
	return writeAtomic(filepath.Join(r.root, trashSettingsName), data, 0600)
}

func (r *Repository) PurgeExpiredTrash() (int, error) {
	settings, err := r.TrashSettings()
	if err != nil || !settings.AutoEmptyEnabled {
		return 0, err
	}
	items, err := r.ListTrash()
	if err != nil {
		return 0, err
	}
	cutoff := time.Now().Add(-time.Duration(settings.RetentionDays) * 24 * time.Hour)
	removed := 0
	for _, item := range items {
		if item.DeletedAt.Before(cutoff) {
			if err := r.PermanentDeleteTrash(item.ID); err != nil {
				return removed, err
			}
			removed++
		}
	}
	return removed, nil
}

// TrashReferencedImageMarkdown returns full Markdown stored in all trash records for
// image-GC reference protection. Any malformed/unreadable entry aborts the
// scan so callers can fail closed instead of deleting referenced images.
func TrashReferencedImageMarkdown(root string) ([]string, error) {
	repo, err := New(root)
	if err != nil {
		return nil, err
	}
	entries, err := repo.ListTrash()
	if err != nil {
		return nil, err
	}
	markdown := make([]string, 0)
	for _, entry := range entries {
		doc, err := repo.ReadTrash(entry.ID)
		if err != nil {
			return nil, err
		}
		if doc.Kind == "note" {
			markdown = append(markdown, doc.Markdown)
		} else {
			for _, file := range doc.Files {
				markdown = append(markdown, file.Markdown)
			}
		}
	}
	return markdown, nil
}

// TrashMarkdownFiles is retained as a concise alias for callers and tests.
func TrashMarkdownFiles(root string) ([]string, error) { return TrashReferencedImageMarkdown(root) }
