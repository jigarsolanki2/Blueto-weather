
/* =========================================================
   BLUETO WEATHER - PRIVATE ENCRYPTED VAULT
   AES-GCM 256-bit + PBKDF2 SHA-256 (600,000 iterations)
   Local encrypted storage + In-Vault file preview
   Images / Videos / Audio / PDF
   Created by JIGAR SOLANKI
   ========================================================= */

(() => {
  "use strict";

  document.addEventListener("DOMContentLoaded", initVault);

  const DB_NAME = "BlueToWeatherVault";
  const DB_VERSION = 1;
  const FILE_STORE = "files";
  const SETTINGS_STORE = "settings";

  const AUTO_LOCK_TIME = 5 * 60 * 1000;
  const PBKDF2_ITERATIONS = 600000;

  const encoder = new TextEncoder();

  let db = null;
  let vaultKey = null;
  let autoLockTimer = null;
  let hiddenLockTimer = null;
  let activePreview = null;
  let previewRecordId = null;
  let isSetupMode = false;

  const $ = (id) => document.getElementById(id);

  function initVault() {
    const required = [
      "vaultPanel",
      "vaultLocked",
      "vaultPassword",
      "vaultConfirmWrap",
      "vaultConfirm",
      "vaultSetupButton",
      "vaultUnlockButton",
      "vaultLockButton",
      "vaultMessage",
      "vaultUnlocked",
      "vaultFileInput",
      "vaultFiles"
    ];

    if (!required.every((id) => $(id))) {
      console.error("BlueTo Weather Vault: Required HTML elements are missing.");
      return;
    }

    injectPreviewStyles();
    createPreviewModal();
    bindEvents();
    openDatabase()
      .then(checkVaultStatus)
      .catch((error) => {
        console.error(error);
        showMessage("Vault database ખોલવામાં સમસ્યા આવી.", true);
      });
  }

  /* ---------------- DATABASE ---------------- */

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not supported."));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const database = event.target.result;

        if (!database.objectStoreNames.contains(FILE_STORE)) {
          database.createObjectStore(FILE_STORE, {
            keyPath: "id"
          });
        }

        if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
          database.createObjectStore(SETTINGS_STORE, {
            keyPath: "key"
          });
        }
      };

      request.onsuccess = () => {
        db = request.result;

        db.onversionchange = () => {
          db.close();
          db = null;
        };

        resolve(db);
      };

      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        reject(new Error("Vault database is blocked by another tab."));
      };
    });
  }

  function databaseAction(storeName, mode, action) {
    return new Promise((resolve, reject) => {
      if (!db) {
        reject(new Error("Database is not ready."));
        return;
      }

      let transaction;

      try {
        transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        action(store, resolve, reject);
      } catch (error) {
        reject(error);
        return;
      }

      transaction.onerror = () => reject(
        transaction.error || new Error("Database operation failed.")
      );
    });
  }

  function getMeta(key) {
    return databaseAction(SETTINGS_STORE, "readonly", (store, resolve) => {
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });
  }

  function saveMeta(key, value) {
    return databaseAction(SETTINGS_STORE, "readwrite", (store, resolve, reject) => {
      const request = store.put({ key, value });
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  function getAllFiles() {
    return databaseAction(FILE_STORE, "readonly", (store, resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  function getFile(id) {
    return databaseAction(FILE_STORE, "readonly", (store, resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  function saveFile(record) {
    return databaseAction(FILE_STORE, "readwrite", (store, resolve, reject) => {
      const request = store.put(record);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  function removeFile(id) {
    return databaseAction(FILE_STORE, "readwrite", (store, resolve, reject) => {
      const request = store.delete(id);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  /* ---------------- CRYPTOGRAPHY ---------------- */

  function randomBytes(length) {
    return crypto.getRandomValues(new Uint8Array(length));
  }

  function toBytes(value) {
    if (value instanceof Uint8Array) {
      return value;
    }

    if (value instanceof ArrayBuffer) {
      return new Uint8Array(value);
    }

    if (ArrayBuffer.isView(value)) {
      return new Uint8Array(
        value.buffer,
        value.byteOffset,
        value.byteLength
      );
    }

    return new Uint8Array(value);
  }

  async function deriveKey(password, salt) {
    const passwordKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );

    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: toBytes(salt),
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256"
      },
      passwordKey,
      {
        name: "AES-GCM",
        length: 256
      },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptData(data, key) {
    const iv = randomBytes(12);

    const encrypted = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv
      },
      key,
      data
    );

    return { iv, encrypted };
  }

  async function decryptData(encrypted, iv, key) {
    return crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: toBytes(iv)
      },
      key,
      encrypted
    );
  }

  /* ---------------- USER INTERFACE ---------------- */

  function showMessage(message, isError = false) {
    const element = $("vaultMessage");
    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "#ff7777" : "";
  }

  function setSetupMode(enabled) {
    isSetupMode = enabled;

    $("vaultConfirmWrap").classList.toggle("hidden", !enabled);
    $("vaultSetupButton").classList.toggle("hidden", !enabled);
    $("vaultUnlockButton").classList.toggle("hidden", enabled);
  }

  function setVaultState(unlocked) {
    $("vaultLocked").classList.toggle("hidden", unlocked);
    $("vaultUnlocked").classList.toggle("hidden", !unlocked);

    if (!unlocked) {
      closePreview();
      $("vaultFiles").replaceChildren();
    }
  }

  async function checkVaultStatus() {
    const existing = await getMeta("vault");

    if (existing && existing.value) {
      setSetupMode(false);
      showMessage("તમારો Vault તૈયાર છે. પાસવર્ડ નાખીને Unlock કરો.");
    } else {
      setSetupMode(true);
      showMessage("નવો સુરક્ષિત Vault બનાવવા માટે પાસવર્ડ બનાવો.");
    }

    setVaultState(false);
  }

  function bindEvents() {
    $("vaultSetupButton").addEventListener("click", setupVault);
    $("vaultUnlockButton").addEventListener("click", unlockVault);
    $("vaultLockButton").addEventListener("click", lockVault);

    $("vaultFileInput").addEventListener("change", async (event) => {
      await addFiles(event.target.files);
      event.target.value = "";
    });

    const closeButton = $("closeVault");

    if (closeButton) {
      closeButton.addEventListener("click", () => {
        lockVault();
        const panel = $("vaultPanel");
        if (panel) panel.classList.add("hidden");
      });
    }

    document.addEventListener("visibilitychange", () => {
      clearTimeout(hiddenLockTimer);

      if (document.hidden && vaultKey) {
        hiddenLockTimer = setTimeout(() => {
          lockVault();
        }, AUTO_LOCK_TIME);
      } else if (!document.hidden && vaultKey) {
        startAutoLock();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && activePreview) {
        closePreview();
      }
    });

    window.addEventListener("beforeunload", () => {
      clearTimeout(autoLockTimer);
      clearTimeout(hiddenLockTimer);
      closePreview();
    });
  }

  /* ---------------- SETUP ---------------- */

  async function setupVault() {
    if (!window.crypto || !crypto.subtle) {
      showMessage("આ બ્રાઉઝરમાં સુરક્ષિત Encryption ઉપલબ્ધ નથી.", true);
      return;
    }

    const password = $("vaultPassword").value;
    const confirmPassword = $("vaultConfirm").value;

    if (password.length < 8) {
      showMessage("પાસવર્ડ ઓછામાં ઓછા 8 અક્ષરનો હોવો જોઈએ.", true);
      return;
    }

    if (password !== confirmPassword) {
      showMessage("બંને પાસવર્ડ સરખા નથી.", true);
      return;
    }

    try {
      $("vaultSetupButton").disabled = true;

      const existing = await getMeta("vault");

      if (existing) {
        showMessage("Vault પહેલેથી બનાવેલો છે. Unlock કરો.", true);
        setSetupMode(false);
        return;
      }

      const salt = randomBytes(16);
      const key = await deriveKey(password, salt);

      // Random encrypted verifier. AES-GCM authentication
      // confirms whether the entered password is correct.
      const verifier = randomBytes(32);
      const encryptedVerifier = await encryptData(verifier, key);

      await saveMeta("vault", {
        salt,
        iv: encryptedVerifier.iv,
        encrypted: encryptedVerifier.encrypted
      });

      vaultKey = key;

      $("vaultPassword").value = "";
      $("vaultConfirm").value = "";

      setSetupMode(false);
      setVaultState(true);
      startAutoLock();

      showMessage("તમારો Private Vault સફળતાપૂર્વક બની ગયો છે.");
      await renderFiles();

    } catch (error) {
      console.error(error);
      showMessage("Vault બનાવવામાં સમસ્યા આવી.", true);
    } finally {
      $("vaultSetupButton").disabled = false;
    }
  }

  /* ---------------- UNLOCK ---------------- */

  async function unlockVault() {
    const password = $("vaultPassword").value;

    if (!password) {
      showMessage("તમારો પાસવર્ડ દાખલ કરો.", true);
      return;
    }

    try {
      $("vaultUnlockButton").disabled = true;

      const meta = await getMeta("vault");

      if (!meta || !meta.value) {
        showMessage("પહેલાં નવો Vault બનાવો.", true);
        setSetupMode(true);
        return;
      }

      const settings = meta.value;
      const key = await deriveKey(password, settings.salt);

      // AES-GCM decryption fails if the password is incorrect.
      await decryptData(
        settings.encrypted,
        settings.iv,
        key
      );

      vaultKey = key;
      $("vaultPassword").value = "";

      setVaultState(true);
      startAutoLock();

      showMessage("Vault સફળતાપૂર્વક Unlock થયો.");
      await renderFiles();

    } catch (error) {
      console.error(error);
      vaultKey = null;
      showMessage("ખોટો પાસવર્ડ અથવા Vault ડેટામાં સમસ્યા છે.", true);
    } finally {
      $("vaultUnlockButton").disabled = false;
    }
  }

  /* ---------------- AUTO LOCK ---------------- */

  function startAutoLock() {
    clearTimeout(autoLockTimer);

    autoLockTimer = setTimeout(() => {
      lockVault();
    }, AUTO_LOCK_TIME);
  }

  function resetAutoLock() {
    if (vaultKey) startAutoLock();
  }

  function lockVault() {
    clearTimeout(autoLockTimer);
    clearTimeout(hiddenLockTimer);

    closePreview();
    vaultKey = null;

    setVaultState(false);
    showMessage("Vault Lock થઈ ગયો છે.");

    const password = $("vaultPassword");
    const confirm = $("vaultConfirm");

    if (password) password.value = "";
    if (confirm) confirm.value = "";
  }

  /* ---------------- ADD FILES ---------------- */

  async function addFiles(fileList) {
    if (!vaultKey) {
      showMessage("ફાઇલો ઉમેરવા પહેલાં Vault Unlock કરો.", true);
      return;
    }

    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);

    try {
      showMessage("ફાઇલો સુરક્ષિત રીતે ઉમેરાઈ રહી છે...");

      for (const file of files) {
        const buffer = await file.arrayBuffer();
        const encrypted = await encryptData(buffer, vaultKey);

        const record = {
          id: createFileId(),
          name: file.name,
          type: file.type || getMimeType(file.name),
          size: file.size,
          date: new Date().toISOString(),
          iv: encrypted.iv,
          encrypted: encrypted.encrypted
        };

        await saveFile(record);
      }

      resetAutoLock();
      await renderFiles();

      showMessage(`${files.length} ફાઇલ સફળતાપૂર્વક ઉમેરાઈ.`);

    } catch (error) {
      console.error(error);
      showMessage("ફાઇલ ઉમેરવામાં સમસ્યા આવી.", true);
    }
  }

  function createFileId() {
    if (crypto.randomUUID) {
      return crypto.randomUUID();
    }

    return Array.from(randomBytes(16))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  function getMimeType(filename) {
    const extension = filename.split(".").pop().toLowerCase();

    const types = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
      mp4: "video/mp4",
      webm: "video/webm",
      mov: "video/quicktime",
      mp3: "audio/mpeg",
      wav: "audio/wav",
      ogg: "audio/ogg",
      m4a: "audio/mp4",
      pdf: "application/pdf"
    };

    return types[extension] || "application/octet-stream";
  }

  function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    if (bytes < 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  /* ---------------- FILE LIST ---------------- */

  async function renderFiles() {
    if (!vaultKey) return;

    const container = $("vaultFiles");
    container.replaceChildren();

    try {
      const files = await getAllFiles();

      if (!files.length) {
        const empty = document.createElement("p");
        empty.className = "vault-empty";
        empty.textContent = "હજુ સુધી કોઈ ફાઇલ ઉમેરવામાં આવી નથી.";
        container.appendChild(empty);
        return;
      }

      files.sort((a, b) => {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });

      for (const file of files) {
        const item = document.createElement("div");
        item.className = "vault-file-item";

        const details = document.createElement("div");
        details.className = "vault-file-details";

        const name = document.createElement("strong");
        name.className = "vault-file-name";
        name.textContent = file.name || "Unnamed file";

        const info = document.createElement("small");
        info.textContent =
          `${formatFileSize(file.size)} • ${formatDate(file.date)}`;

        details.append(name, info);

        const actions = document.createElement("div");
        actions.className = "btw-vault-actions";

        const previewButton = createActionButton(
          "Preview",
          "btw-vault-preview-button",
          () => previewFile(file.id)
        );

        const downloadButton = createActionButton(
          "Download",
          "btw-vault-download-button",
          () => downloadFile(file.id)
        );

        const deleteButton = createActionButton(
          "Delete",
          "btw-vault-delete-button",
          () => deleteFile(file.id)
        );

        actions.append(previewButton, downloadButton, deleteButton);
        item.append(details, actions);
        container.appendChild(item);
      }

    } catch (error) {
      console.error(error);
      showMessage("ફાઇલ લિસ્ટ લોડ કરવામાં સમસ્યા આવી.", true);
    }
  }

  function formatDate(dateValue) {
    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleString();
  }

  function createActionButton(label, className, callback) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = className;
    button.addEventListener("click", callback);
    return button;
  }

  /* ---------------- DECRYPT FILE ---------------- */

  async function decryptFileRecord(record) {
    if (!vaultKey) {
      throw new Error("Vault is locked.");
    }

    const buffer = await decryptData(
      record.encrypted,
      record.iv,
      vaultKey
    );

    const mime = record.type || getMimeType(record.name || "");

    return new Blob([buffer], { type: mime });
  }

  /* ---------------- DOWNLOAD ---------------- */

  async function downloadFile(id) {
    if (!vaultKey) return;

    try {
      const record = await getFile(id);

      if (!record) {
        showMessage("ફાઇલ મળી નથી.", true);
        return;
      }

      const blob = await decryptFileRecord(record);
      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = url;
      link.download = record.name || "vault-file";
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 60000);

      resetAutoLock();
      showMessage("ફાઇલ Download શરૂ થયું.");

    } catch (error) {
      console.error(error);
      showMessage("ફાઇલ Download થઈ શકી નથી.", true);
    }
  }

  /* ---------------- DELETE ---------------- */

  async function deleteFile(id) {
    if (!vaultKey) return;

    const confirmed = window.confirm(
      "શું તમે ખરેખર આ ફાઇલ Delete કરવા માંગો છો?"
    );

    if (!confirmed) return;

    try {
      if (previewRecordId === id) {
        closePreview();
      }

      await removeFile(id);
      await renderFiles();

      resetAutoLock();
      showMessage("ફાઇલ Delete થઈ ગઈ.");

    } catch (error) {
      console.error(error);
      showMessage("ફાઇલ Delete કરવામાં સમસ્યા આવી.", true);
    }
  }

  /* ---------------- PREVIEW STYLES ---------------- */

  function injectPreviewStyles() {
    if ($("btwVaultPreviewStyles")) return;

    const style = document.createElement("style");
    style.id = "btwVaultPreviewStyles";

    style.textContent = `
      .btw-vault-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
        margin-top: 8px;
      }

      .btw-vault-actions button {
        border: 1px solid rgba(130,160,220,.3);
        border-radius: 8px;
        padding: 7px 11px;
        cursor: pointer;
        font-size: 12px;
        background: rgba(80,120,190,.14);
        color: inherit;
      }

      .btw-vault-actions .btw-vault-delete-button {
        color: #ff7777;
      }

      .btw-vault-actions button:disabled {
        opacity: .5;
        cursor: not-allowed;
      }

      .btw-vault-preview-overlay {
        position: fixed;
        inset: 0;
        z-index: 999999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(0,0,0,.88);
        backdrop-filter: blur(12px);
      }

      .btw-vault-preview-box {
        width: min(950px, 100%);
        height:
min(760px, 92vh);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid rgba(150,180,230,.25);
        border-radius: 18px;
        background: #101522;
        color: #fff;
        box-shadow: 0 20px 80px rgba(0,0,0,.5);
      }

      .btw-vault-preview-header {
        min-height: 54px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 15px;
        border-bottom: 1px solid rgba(255,255,255,.12);
      }

      .btw-vault-preview-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
      }

      .btw-vault-preview-close {
        flex: 0 0 auto;
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: 10px;
        background: rgba(255,255,255,.12);
        color: white;
        font-size: 22px;
        cursor: pointer;
      }

      .btw-vault-preview-content {
        flex: 1;
        min-height: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: auto;
        padding: 12px;
      }

      .btw-vault-preview-content img {
        display: block;
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
      }

      .btw-vault-preview-content video,
      .btw-vault-preview-content audio {
        max-width: 100%;
        width: 100%;
      }

      .btw-vault-preview-content iframe {
        width: 100%;
        height: 100%;
        border: 0;
        background: white;
      }

      .btw-vault-preview-message {
        text-align: center;
        line-height: 1.7;
        color: #d7deed;
      }

      .btw-vault-preview-download {
        margin-top: 12px;
        padding: 9px 16px;
        border: 0;
        border-radius: 9px;
        background: #3478ed;
        color: white;
        cursor: pointer;
      }

      @media (max-width: 600px) {
        .btw-vault-preview-overlay {
          padding: 7px;
        }

        .btw-vault-preview-box {
          height: 94vh;
          border-radius: 13px;
        }

        .btw-vault-actions button {
          padding: 7px 9px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* ---------------- PREVIEW MODAL ---------------- */

  function createPreviewModal() {
    if ($("btwVaultPreviewModal")) return;

    const overlay = document.createElement("div");
    overlay.id = "btwVaultPreviewModal";
    overlay.className = "btw-vault-preview-overlay hidden";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Vault file preview");

    const box = document.createElement("div");
    box.className = "btw-vault-preview-box";

    const header = document.createElement("div");
    header.className = "btw-vault-preview-header";

    const title = document.createElement("strong");
    title.id = "btwVaultPreviewTitle";
    title.className = "btw-vault-preview-title";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "btw-vault-preview-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close preview");
    close.addEventListener("click", closePreview);

    header.append(title, close);

    const content = document.createElement("div");
    content.id = "btwVaultPreviewContent";
    content.className = "btw-vault-preview-content";

    box.append(header, content);
    overlay.appendChild(box);

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closePreview();
    });

    document.body.appendChild(overlay);
  }

  async function previewFile(id) {
    if (!vaultKey) return;

    try {
      const record = await getFile(id);

      if (!record) {
        showMessage("ફાઇલ મળી નથી.", true);
        return;
      }

      closePreview();

      const blob = await decryptFileRecord(record);
      const url = URL.createObjectURL(blob);

      activePreview = url;
      previewRecordId = id;

      const modal = $("btwVaultPreviewModal");
      const title = $("btwVaultPreviewTitle");
      const content = $("btwVaultPreviewContent");

      title.textContent = record.name || "File Preview";
      content.replaceChildren();

      const mime = (record.type || getMimeType(record.name || ""))
        .toLowerCase();

      if (mime.startsWith("image/") && mime !== "image/svg+xml") {
        const image = document.createElement("img");
        image.src = url;
        image.alt = record.name || "Vault image";
        content.appendChild(image);

      } else if (mime.startsWith("video/")) {
        const video = document.createElement("video");
        video.src = url;
        video.controls = true;
        video.autoplay = false;
        video.playsInline = true;
        content.appendChild(video);

      } else if (mime.startsWith("audio/")) {
        const audio = document.createElement("audio");
        audio.src = url;
        audio.controls = true;
        content.appendChild(audio);

      } else if (
        mime === "application/pdf" ||
        (record.name || "").toLowerCase().endsWith(".pdf")
      ) {
        const frame = document.createElement("iframe");
        frame.src = url;
        frame.title = record.name || "PDF Preview";
        content.appendChild(frame);

      } else {
        const message = document.createElement("div");
        message.className = "btw-vault-preview-message";

        const text = document.createElement("p");
        text.textContent =
          "આ ફાઇલનો પ્રકાર અહીં Preview થઈ શકતો નથી. તેને Download કરી શકો છો.";

        const download = document.createElement("button");
        download.type = "button";
        download.className = "btw-vault-preview-download";
        download.textContent = "Download File";
        download.addEventListener("click", () => downloadFile(id));

        message.append(text, download);
        content.appendChild(message);
      }

      modal.classList.remove("hidden");
      resetAutoLock();

    } catch (error) {
      console.error(error);
      closePreview();
      showMessage("ફાઇલ Preview થઈ શકી નથી.", true);
    }
  }

  function closePreview() {
    const modal = $("btwVaultPreviewModal");
    const content = $("btwVaultPreviewContent");

    if (content) {
      const media = content.querySelectorAll("video, audio");

      media.forEach((element) => {
        try {
          element.pause();
          element.removeAttribute("src");
          element.load();
        } catch (_) {
          // Ignore media cleanup errors.
        }
      });

      content.replaceChildren();
    }

    if (modal) {
      modal.classList.add("hidden");
    }

    if (activePreview) {
      URL.revokeObjectURL(activePreview);
    }

    activePreview = null;
    previewRecordId = null;
  }

  /* ---------------- PUBLIC LOCK FUNCTION ---------------- */

  window.lockPrivateVault = lockVault;

})();
