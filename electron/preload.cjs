const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED_INVOKE_CHANNELS = new Set([
  "cmd_bootstrap",
  "cmd_log_hit",
  "cmd_delete_hit",
  "cmd_create_batch",
  "cmd_update_batch",
  "cmd_delete_batch",
  "cmd_pin_batch",
  "cmd_mark_batch_empty",
  "cmd_apply_calibration",
  "cmd_set_pool_total",
  "cmd_upsert_review",
  "cmd_delete_review",
  "cmd_add_checkin",
  "cmd_update_checkin",
  "cmd_delete_checkin",
  "cmd_save_terpene",
  "cmd_delete_terpene",
  "cmd_save_terpene_layout",
  "cmd_save_smell_word",
  "cmd_delete_smell_word",
  "cmd_reset_smell_words",
  "cmd_update_strain",
  "cmd_merge_strains",
  "cmd_save_strain_review",
  "cmd_delete_strain",
  "cmd_add_note",
  "cmd_update_note",
  "cmd_delete_note",
  "cmd_save_photo",
  "cmd_get_photo_data_url",
  "cmd_list_missing_thumbs",
  "cmd_save_photo_thumb",
  "cmd_delete_photo",
  "cmd_save_settings",
  "cmd_export_json",
  "cmd_export_csv",
  "cmd_import_json",
  "cmd_load_sample_data",
  "cmd_clear_all_data",
  "cmd_get_data_dir",
  "cmd_tailscale_status",
  "cmd_set_tailscale_enabled",
  "cmd_create_pairing_ticket",
  "cmd_list_paired_devices",
  "cmd_revoke_device",
  "cmd_revoke_all_devices",
]);

contextBridge.exposeInMainWorld("terpjarDesktop", {
  invoke: (channel, ...args) => {
    if (typeof channel !== "string" || !ALLOWED_INVOKE_CHANNELS.has(channel)) {
      return Promise.reject(new Error("Unauthorized IPC channel."));
    }
    return ipcRenderer.invoke(channel, ...args);
  },
  onSync: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("terpjar:sync", handler);
    return () => ipcRenderer.removeListener("terpjar:sync", handler);
  },
  onQuickHit: (cb) => {
    const handler = (_event, hit) => cb(hit);
    ipcRenderer.on("terpjar:quick-hit", handler);
    return () => ipcRenderer.removeListener("terpjar:quick-hit", handler);
  },
});
