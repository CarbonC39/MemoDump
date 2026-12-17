<template>
  <div v-if="toasts.length" class="toast-host" role="status" aria-live="polite">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="toast-item"
      :class="{ 'is-error': toast.variant === 'error' }"
    >
      <span class="toast-message">{{ toast.message }}</span>
      <button
        v-if="toast.actionLabel"
        type="button"
        class="toast-action"
        @click="toast.onAction?.()"
      >
        {{ toast.actionLabel }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { useToast } from '../composables/useToast'

const { toasts } = useToast()
</script>

<style scoped>
.toast-host {
  position: fixed;
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  z-index: 2100;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  max-width: calc(100vw - 32px);
}
.toast-item {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 100%;
  padding: 10px 16px;
  background: var(--bg-card);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-modal);
  font-size: 13px;
  pointer-events: auto;
}
.toast-message {
  min-width: 0;
  overflow-wrap: anywhere;
}
.toast-item.is-error {
  border-color: var(--danger);
  color: var(--danger);
}
.toast-action {
  flex-shrink: 0;
  white-space: nowrap;
  border: none;
  background: transparent;
  color: var(--primary);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 4px;
}
.toast-action:hover {
  color: var(--primary-dark);
}
</style>
