package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"memodump/internal/appstate"
	"memodump/internal/vaultfs"
)

func setupTrashAPI(t *testing.T) {
	t.Helper()
	old := appstate.DataDir
	appstate.DataDir = t.TempDir()
	appstate.InitRepo()
	t.Cleanup(func() { appstate.DataDir = old; appstate.InitRepo() })
}

func TestTrashAPIListReadRestoreAndPermanentDelete(t *testing.T) {
	setupTrashAPI(t)
	markdown := "---\ntags: [\"blue\"]\n---\nbody"
	if err := os.WriteFile(filepath.Join(appstate.DataDir, "a.md"), []byte(markdown), 0644); err != nil {
		t.Fatal(err)
	}
	entry, err := appstate.Repo.TrashNote("a.md", vaultfs.RevisionOfBytes([]byte(markdown)))
	if err != nil {
		t.Fatal(err)
	}

	list := httptest.NewRecorder()
	handleTrashList(list, httptest.NewRequest(http.MethodGet, "/api/trash", nil))
	if list.Code != http.StatusOK {
		t.Fatalf("list status=%d body=%s", list.Code, list.Body.String())
	}
	var page struct {
		Items []vaultfs.TrashEntry `json:"items"`
	}
	if err := json.Unmarshal(list.Body.Bytes(), &page); err != nil || len(page.Items) != 1 || page.Items[0].ID != entry.ID {
		t.Fatalf("list=%s err=%v", list.Body.String(), err)
	}

	readReq := httptest.NewRequest(http.MethodGet, "/api/trash/"+entry.ID, nil)
	readReq.SetPathValue("id", entry.ID)
	read := httptest.NewRecorder()
	handleTrashRead(read, readReq)
	var doc vaultfs.TrashDocument
	if err := json.Unmarshal(read.Body.Bytes(), &doc); err != nil {
		t.Fatal(err)
	}
	if read.Code != http.StatusOK || doc.Markdown != markdown || doc.Content != "body" {
		t.Fatalf("read status=%d doc=%+v", read.Code, doc)
	}

	restoreReq := httptest.NewRequest(http.MethodPost, "/api/trash/"+entry.ID+"/restore", nil)
	restoreReq.SetPathValue("id", entry.ID)
	restore := httptest.NewRecorder()
	handleTrashRestore(restore, restoreReq)
	if restore.Code != http.StatusOK {
		t.Fatalf("restore status=%d body=%s", restore.Code, restore.Body.String())
	}
	if got, err := os.ReadFile(filepath.Join(appstate.DataDir, "a.md")); err != nil || string(got) != markdown {
		t.Fatalf("restored=%q err=%v", got, err)
	}

	entry, err = appstate.Repo.TrashNote("a.md", "")
	if err != nil {
		t.Fatal(err)
	}
	delReq := httptest.NewRequest(http.MethodDelete, "/api/trash/"+entry.ID, nil)
	delReq.SetPathValue("id", entry.ID)
	del := httptest.NewRecorder()
	handleTrashPermanentDelete(del, delReq)
	if del.Code != http.StatusOK {
		t.Fatalf("permanent delete status=%d body=%s", del.Code, del.Body.String())
	}
	if _, err := appstate.Repo.ReadTrash(entry.ID); err != vaultfs.ErrTrashNotFound {
		t.Fatalf("trash entry remains: %v", err)
	}
}

func TestTrashAPISettingsAndExpiredCleanup(t *testing.T) {
	setupTrashAPI(t)
	get := httptest.NewRecorder()
	handleTrashSettingsGet(get, httptest.NewRequest(http.MethodGet, "/api/trash-settings", nil))
	var settings vaultfs.TrashSettings
	if err := json.Unmarshal(get.Body.Bytes(), &settings); err != nil {
		t.Fatal(err)
	}
	if get.Code != http.StatusOK || settings.AutoEmptyEnabled || settings.RetentionDays != 30 {
		t.Fatalf("defaults=%+v status=%d", settings, get.Code)
	}

	bad := httptest.NewRequest(http.MethodPut, "/api/trash-settings", strings.NewReader(`{"autoEmptyEnabled":true,"retentionDays":0}`))
	badRec := httptest.NewRecorder()
	handleTrashSettingsPut(badRec, bad)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("invalid settings status=%d", badRec.Code)
	}

	good := httptest.NewRequest(http.MethodPut, "/api/trash-settings", strings.NewReader(`{"autoEmptyEnabled":false,"retentionDays":7}`))
	goodRec := httptest.NewRecorder()
	handleTrashSettingsPut(goodRec, good)
	if goodRec.Code != http.StatusOK {
		t.Fatalf("settings save status=%d body=%s", goodRec.Code, goodRec.Body.String())
	}
	cleanup := httptest.NewRecorder()
	handleTrashCleanup(cleanup, httptest.NewRequest(http.MethodPost, "/api/trash/cleanup", nil))
	if cleanup.Code != http.StatusOK || !strings.Contains(cleanup.Body.String(), `"removed":0`) {
		t.Fatalf("cleanup=%d %s", cleanup.Code, cleanup.Body.String())
	}
}

func TestNormalDeleteReturnsTrashID(t *testing.T) {
	setupTrashAPI(t)
	if err := os.WriteFile(filepath.Join(appstate.DataDir, "a.md"), []byte("body"), 0644); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodDelete, "/api/notes/a.md", nil)
	req.SetPathValue("path", "a.md")
	rec := httptest.NewRecorder()
	handleDeleteNote(rec, req)
	var result map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if rec.Code != http.StatusOK || result["trashId"] == "" {
		t.Fatalf("delete=%d body=%s", rec.Code, rec.Body.String())
	}
}
