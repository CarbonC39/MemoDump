package main

import (
	"encoding/json"
	"errors"
	"net/http"

	"memodump/internal/appstate"
	"memodump/internal/httpx"
	"memodump/internal/syncsvc"
	"memodump/internal/vaultfs"
)

func writeTrashError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, vaultfs.ErrNotFound), errors.Is(err, vaultfs.ErrTrashNotFound):
		httpx.WriteJSON(w, http.StatusNotFound, map[string]any{"error": map[string]string{"code": "not_found", "message": "Trash entry not found"}})
	case errors.Is(err, vaultfs.ErrInvalidPath):
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{"error": map[string]string{"code": "invalid_path", "message": "Path is illegal"}})
	case errors.Is(err, vaultfs.ErrRevisionConflict):
		httpx.WriteJSON(w, http.StatusConflict, map[string]any{"error": map[string]string{"code": "local_revision_conflict", "message": "The note changed since it was read"}})
	case errors.Is(err, vaultfs.ErrNameConflict):
		httpx.WriteJSON(w, http.StatusConflict, map[string]any{"error": map[string]string{"code": "name_conflict", "message": "A destination with that name already exists"}})
	default:
		httpx.WriteJSON(w, http.StatusInternalServerError, map[string]any{"error": map[string]string{"code": "trash_failed", "message": "Trash operation failed"}})
	}
}

func handleTrashList(w http.ResponseWriter, r *http.Request) {
	items, err := appstate.Repo.ListTrash()
	if err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

func handleTrashRead(w http.ResponseWriter, r *http.Request) {
	doc, err := appstate.Repo.ReadTrash(r.PathValue("id"))
	if err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, doc)
}

func handleTrashRestore(w http.ResponseWriter, r *http.Request) {
	restore := appstate.Repo.RestoreTrash
	if appstate.CloudSyncCapable {
		restore = syncsvc.RestoreTrash
	}
	result, err := restore(r.PathValue("id"))
	if err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, result)
}

func handleTrashPermanentDelete(w http.ResponseWriter, r *http.Request) {
	if err := appstate.Repo.PermanentDeleteTrash(r.PathValue("id")); err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func handleTrashEmpty(w http.ResponseWriter, r *http.Request) {
	removed, err := appstate.Repo.EmptyTrash()
	if err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": "ok", "removed": removed})
}

func handleTrashSettingsGet(w http.ResponseWriter, r *http.Request) {
	settings, err := appstate.Repo.TrashSettings()
	if err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, settings)
}

func handleTrashSettingsPut(w http.ResponseWriter, r *http.Request) {
	var settings vaultfs.TrashSettings
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&settings); err != nil {
		httpx.WriteJSON(w, http.StatusBadRequest, map[string]any{"error": map[string]string{"code": "invalid_request", "message": "Settings are invalid"}})
		return
	}
	if err := appstate.Repo.SaveTrashSettings(settings); err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, settings)
}

func handleTrashCleanup(w http.ResponseWriter, r *http.Request) {
	removed, err := appstate.Repo.PurgeExpiredTrash()
	if err != nil {
		writeTrashError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"status": "ok", "removed": removed})
}
