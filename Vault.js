
/* ==========================================
   BLUETO WEATHER - PRIVATE ENCRYPTED VAULT
   AES-GCM 256-bit + PBKDF2
   Local encrypted file storage
   Created by JIGAR SOLANKI
========================================== */

(() => {
  "use strict";

  document.addEventListener("DOMContentLoaded", () => {
    const $ = (id) => document.getElementById(id);

    const passwordInput = $("vaultPassword");
    const confirmInput = $("vaultConfirm");
    const confirmWrap = $("vaultConfirmWrap");

    const setupButton = $("vaultSetupButton");
    const unlockButton = $("vaultUnlockButton");
    const lockButton = $("vaultLockButton");

    const fileInput = $("vaultFileInput");
    const fileList = $("vaultFiles");
    const message = $("vaultMessage");

    let encryptionKey = null;
    let lockTimer = null;
    let hiddenLockTimer = null;
    let setupMode = false;
    let previewUrl = null;

    const DB_NAME = "BlueToWeatherVault";
    const DB_VERSION = 1;
    const STORE_FILES = "files";
    const STORE_META = "settings";

    const AUTO_LOCK_TIME = 5 * 60 * 1000;

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const VERIFIED_TEXT = "BlueToWeather Vault Verified";

    /* ==========================================
       MESSAGE
    ========================================== */

    function showMessage(text, error = false) {
      if (!message) return;

      message.textContent = text;
      message.style.color = error ? "#ff7777" : "#65e8b5";
    }

    /* ==========================================
       VAULT STATE
    ========================================== */

    function setVaultState(unlocked) {
      const locked = $("vaultLocked");
      const opened = $("vaultUnlocked");

      locked?.classList.toggle("hidden", unlocked);
      opened?.classList.toggle("hidden", !unlocked);

      if (!unlocked && fileList) {
        fileList.replaceChildren();
      }

      if (!unlocked) {
        closePreview();
      }
    }

    /* ==========================================
       DATABASE
       OLD DATABASE STRUCTURE PRESERVED
    ========================================== */

    function openDatabase() {
      return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
          reject(new Error("IndexedDB is not supported."));
          return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
          const db = request.result;

          if (!db.objectStoreNames.contains(STORE_FILES)) {
            db.createObjectStore(STORE_FILES, {
              keyPath: "id"
            });
          }

          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, {
              keyPath: "key"
            });
          }
        };

        request.onsuccess = () => resolve(request.result);

        request.onerror = () => {
          reject(request.error || new Error("Database open failed."));
        };
      });
    }

    async function databaseAction(storeName, mode, action) {
      const db = await openDatabase();

      return new Promise((resolve, reject) => {
        let result;
        let settled = false;

        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);

        try {
          const request = action(store);

          if (request) {
            request.onsuccess = () => {
              result = request.result;
            };

            request.onerror = () => {
              if (!settled) {
                settled = true;
                reject(request.error);
              }
            };
          }
        } catch (error) {
          db.close();
          reject(error);
          return;
        }

        transaction.oncomplete = () => {
          db.close();

          if (!settled) {
            settled = true;
            resolve(result === undefined ? true : result);
          }
        };

        transaction.onerror = () => {
          db.close();

          if (!settled) {
            settled = true;
            reject(transaction.error || new Error("Database error."));
          }
        };

        transaction.onabort = () => {
          db.close();

          if (!settled) {
            settled = true;
            reject(transaction.error || new Error("Database operation aborted."));
          }
        };
      });
    }

    function getMeta(key) {
      return databaseAction(
        STORE_META,
        "readonly",
        store => store.get(key)
      );
    }

    function saveMeta(key, value) {
      return databaseAction(
        STORE_META,
        "readwrite",
        store => store.put({ key, value })
      );
    }

    /* ==========================================
       ENCRYPTION
       ORIGINAL PBKDF2 SETTINGS PRESERVED
    ========================================== */

    async function deriveKey(password, salt) {
      const material = await crypto.subtle.importKey(
        "raw",
        encoder.encode(password),
        "PBKDF2",
        false,
        ["deriveKey"]
      );

      return crypto.subtle.deriveKey(
        {
          name: "PBKDF2",
          salt,
          iterations: 600000,
          hash: "SHA-256"
        },
        material,
        {
          name: "AES-GCM",
          length: 256
        },
        false,
        ["encrypt", "decrypt"]
      );
    }

    async function encryptData(data) {
      const iv = crypto.getRandomValues(new Uint8Array(12));

      const encrypted = await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv
        },
        encryptionKey,
        data
      );

      return { iv, encrypted };
    }

    async function decryptData(iv, encrypted) {
      return crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv
        },
        encryptionKey,
        encrypted
      );
    }

    /* ==========================================
       SETUP MODE
    ========================================== */

    function setSetupMode(enabled) {
      setupMode = enabled;

      confirmWrap?.classList.toggle("hidden", !enabled);

      if (setupButton) {
        setupButton.textContent = enabled
          ? "Create Encrypted Vault"
          : "First time? Create your vault";
      }

      unlockButton?.classList.toggle("hidden", enabled);

      if (confirmInput) {
        confirmInput.value = "";
      }
    }

    /* ==========================================
       CHECK VAULT STATUS
    ========================================== */

    async function checkVaultStatus() {
      try {
        const existing = await getMeta("vault");

        if (existing?.value) {
          setSetupMode(false);

          setupButton?.classList.add("hidden");
          unlockButton?.classList.remove("hidden");

          showMessage(
            "Your vault is ready. Enter your password to unlock."
          );
        } else {
          setSetupMode(false);

          setupButton?.classList.remove("hidden");
          unlockButton?.classList.add("hidden");

          showMessage(
            "Create your private vault to get started."
          );
        }
      } catch (error) {
        showMessage(
          "Could not check vault status: " + error.message,
          true
        );
      }
    }

    /* ==========================================
       CREATE VAULT
    ========================================== */

    async function setupVault(event) {
      event?.preventDefault();

      if (!setupMode) {
        setSetupMode(true);

        setupButton?.classList.remove("hidden");
        unlockButton?.classList.add("hidden");

        showMessage(
          "Enter a password and confirm it to create your vault."
        );

        passwordInput?.focus();
        return;
      }

      const password = passwordInput?.value || "";
      const confirmation = confirmInput?.value || "";

      if (password.length < 8) {
        showMessage(
          "Password must be at least 8 characters.",
          true
        );

        passwordInput?.focus();
        return;
      }

      if (password !== confirmation) {
        showMessage(
          "Passwords do not match. Please confirm again.",
          true
        );

        confirmInput?.focus();
        return;
      }

      try {
        if (!window.crypto?.subtle || !window.indexedDB) {
          throw new Error(
            "Secure storage unavailable. Please open the website using HTTPS."
          );
        }

        const existing = await getMeta("vault");

        if (existing?.value) {
          setSetupMode(false);

          showMessage(
            "Vault already exists. Please unlock it.",
            true
          );

          return;
        }

        showMessage("Creating your encrypted vault...");

        const salt = crypto.getRandomValues(
          new Uint8Array(16)
        );

        const newKey = await deriveKey(password, salt);

        const iv = crypto.getRandomValues(
          new Uint8Array(12)
        );

        const encrypted = await crypto.subtle.encrypt(
          {
            name: "AES-GCM",
            iv
          },
          newKey,
          encoder.encode(VERIFIED_TEXT)
        );

        await saveMeta("vault", {
          salt,
          iv,
          encrypted
        });

        encryptionKey = newKey;

        passwordInput.value = "";
        confirmInput.value = "";

        setSetupMode(false);

        setupButton?.classList.add("hidden");
        unlockButton?.classList.remove("hidden");

        setVaultState(true);

        startAutoLock();

        showMessage(
          "Your encrypted vault was created successfully."
        );

      } catch (error) {
        encryptionKey = null;

        showMessage(
          "Vault setup failed: " + error.message,
          true
        );
      }
    }

    /* ==========================================
       UNLOCK VAULT
       SUPPORTS OLD VERIFIED DATA
    ========================================== */

    async function unlockVault(event) {
      event?.preventDefault();

      const password = passwordInput?.value || "";

      if (!password) {
        showMessage("Enter your password first.", true);
        passwordInput?.focus();
        return;
      }

      try {
        if (!window.crypto?.subtle) {
          throw new Error(
            "Secure encryption is unavailable. Use HTTPS."
          );
        }

        const settings = await getMeta("vault");

        if (!settings?.value) {
          showMessage(
            "Please create your vault first.",
            true
          );

          return;
        }

        const vaultData = settings.value;

        if (
          !vaultData.salt ||
          !vaultData.iv ||
          !vaultData.encrypted
        ) {
          throw new Error("Vault data is incomplete.");
        }

        const key = await deriveKey(
          password,
          vaultData.salt
        );

        /*
          AES-GCM authentication confirms whether
          the password-derived key is correct.

          This also supports encrypted verifier data
          created by the previous replacement code.
        */

        const result = await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: vaultData.iv
          },
          key,
          vaultData.encrypted
        );

        const verifiedText = decoder.decode(result);

        if (
          verifiedText !== VERIFIED_TEXT &&
          result.byteLength === 0
        ) {
          throw new Error("Vault verification failed.");
        }

        encryptionKey = key;

        passwordInput.value = "";

        setVaultState(true);

        await renderFiles();

        startAutoLock();

        showMessage("Vault unlocked successfully.");

      } catch (error) {
        encryptionKey = null;

        setVaultState(false);

        showMessage(
          "Incorrect password or vault data problem.",
          true
        );
      }
    }

    /* ==========================================
       ADD FILES
    ========================================== */

    async function addFiles(files) {
      if (!encryptionKey) {
        showMessage("Unlock your vault first.", true);
        return;
      }

      try {
        for (const file of files) {
          const data = await file.arrayBuffer();

          const encryptedData = await encryptData(data);

          const record = {
            id: crypto.randomUUID
              ? crypto.randomUUID()
              : String(Date.now()) +
                Math.random().toString(16).slice(2),

            name: file.name,
            type: file.type || "application/octet-stream",
            size: file.size,
            date: Date.now(),

            iv: encryptedData.iv,
            encrypted: encryptedData.encrypted
          };

          await databaseAction(
            STORE_FILES,
            "readwrite",
            store => store.put(record)
          );
        }

        await renderFiles();

        startAutoLock();

        showMessage(
          "Files encrypted and saved in your browser."
        );

      } catch (error) {
        showMessage(
          "Could not save files: " + error.message,
          true
        );
      }
    }

    /* ==========================================
       FILE SIZE
    ========================================== */

    function formatSize(bytes) {
      if (bytes < 1024) {
        return bytes + " B";
      }

      if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(1) + " KB";
      }

      return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    /* ==========================================
       PREVIEW MODAL
       IMAGE / VIDEO / AUDIO / PDF
    ========================================== */

    function closePreview() {
      const modal = $("vaultPreviewModal");

      if (modal) {
        modal.classList.add("hidden");

        const content = $("vaultPreviewContent");

        if (content) {
          content.replaceChildren();
        }
      }

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
    }

    function createPreviewModal() {
      let modal = $("vaultPreviewModal");

      if (modal) return modal;

      modal = document.createElement("div");
      modal.id = "vaultPreviewModal";

      Object.assign(modal.style, {
        position: "fixed",
        inset: "0",
        zIndex: "999999",
        background: "rgba(0,0,0,0.92)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px"
      });

      modal.className = "hidden";

      const panel = document.createElement("div");

      Object.assign(panel.style, {
        position: "relative",
        width: "100%",
        maxWidth: "900px",
        maxHeight: "90vh",
        overflow: "auto",
        background: "#111827",
        border: "1px solid rgba(255,255,255,0.15)",
        borderRadius: "16px",
        padding: "16px",
        textAlign: "center"
      });

      const close = document.createElement("button");

      close.type = "button";
      close.textContent = "✕ Close";

      Object.assign(close.style, {
        display: "block",
        marginLeft: "auto",
        marginBottom: "14px",
        padding: "10px 16px",
        border: "0",
        borderRadius: "8px",
        background: "#263449",
        color: "#ffffff",
        cursor: "pointer"
      });

      close.addEventListener("click", closePreview);

      const content = document.createElement("div");
      content.id = "vaultPreviewContent";

      panel.append(close, content);
      modal.appendChild(panel);

      modal.addEventListener("click", (event) => {
        if (event.target === modal) {
          closePreview();
        }
      });

      document.body.appendChild(modal);

      return modal;
    }

    async function previewFile(record) {
      if (!encryptionKey) {
        showMessage("Unlock your vault first.", true);
        return;
      }

      try {
        closePreview();

        showMessage("Opening file preview...");

        const data = await decryptData(
          record.iv,
          record.encrypted
        );

        const blob = new Blob([data], {
          type: record.type
        });

        previewUrl = URL.createObjectURL(blob);

        const modal = createPreviewModal();
        const content = $("vaultPreviewContent");

        content.replaceChildren();

        const heading = document.createElement("p");
        heading.textContent = record.name;

        Object.assign(heading.style, {
          color: "#ffffff",
          fontWeight: "bold",
          overflowWrap: "anywhere"
        });

        let media;

        if (record.type.startsWith("image/")) {
          media = document.createElement("img");

          media.src = previewUrl;
          media.alt = record.name;

          Object.assign(media.style, {
            maxWidth: "100%",
            maxHeight: "70vh",
            objectFit: "contain",
            borderRadius: "10px"
          });

        } else if (record.type.startsWith("video/")) {
          media = document.createElement("video");

          media.src = previewUrl;
          media.controls = true;
          media.playsInline = true;

          Object.assign(media.style, {
            maxWidth: "100%",
            maxHeight: "70vh"
          });

        } else if (record.type.startsWith("audio/")) {
          media = document.createElement("audio");

          media.src = previewUrl;
          media.controls = true;

          media.style.width = "100%";

        } else if (
          record.type === "application/pdf" ||
          record.name.toLowerCase().endsWith(".pdf")
        ) {
          media = document.createElement("iframe");

          media.src = previewUrl;
          media.title = record.name;

          Object.assign(media.style, {
            width: "100%",
            height: "70vh",
            border: "0",
            background: "#ffffff"
          });

        } else {
          const note = document.createElement("p");

          note.textContent =
            "Preview is not available for this file type. Please download it.";

          note.style.color = "#ffffff";

          content.append(heading, note);

          modal.classList.remove("hidden");

          startAutoLock();
          showMessage("File decrypted successfully.");

          return;
        }

        content.append(heading, media);

        modal.classList.remove("hidden");

        startAutoLock();

        showMessage("File preview opened.");

      } catch (error) {
        closePreview();

        showMessage(
          "Could not open preview. File may be damaged.",
          true
        );
      }
    }

    /* ==========================================
       DOWNLOAD FILE
    ========================================== */

    async function downloadFile(record) {
      if (!encryptionKey) return;

      try {
        const data = await decryptData(
          record.iv,
          record.encrypted
        );

        const blob = new Blob([data], {
          type: record.type
        });

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = record.name;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 2000);

        startAutoLock();

        showMessage("File downloaded successfully.");

      } catch (error) {
        showMessage(
          "Could not decrypt this file.",
          true
        );
      }
    }

    /* ==========================================
       DELETE FILE
    ========================================== */

    
async function deleteFile(record) {
  if (!encryptionKey) return;

  if (
    !confirm(
      "Delete this file permanently from this browser?"
    )
  ) {
    return;
  }

  try {
    await databaseAction(
      STORE_FILES,
      "readwrite",
      store => store.delete(record.id)
    );

    await renderFiles();
    startAutoLock();
    showMessage("File deleted.");

  } catch (error) {
    showMessage("Could not delete file.", true);
  }
}

/* ==========================================
   RENDER FILES
========================================== */

async function renderFiles() {
  if (!encryptionKey || !fileList) return;

  fileList.replaceChildren();

  const records = await databaseAction(
    STORE_FILES,
    "readonly",
    store => store.getAll()
  );

  records.sort((a, b) => b.date - a.date);

  if (!records.length) {
    fileList.textContent = "Your vault is empty.";
    return;
  }

  records.forEach(record => {
    const item = document.createElement("div");
    item.className = "vault-file-item";

    const details = document.createElement("div");
    details.className = "vault-file-details";

    const name = document.createElement("strong");
    name.textContent = record.name;

    const size = document.createElement("small");
    size.textContent = formatSize(record.size);

    details.append(name, size);

    const actions = document.createElement("div");
    actions.className = "vault-file-actions";

    const previewButton = document.createElement("button");
    previewButton.type = "button";
    previewButton.textContent = "Preview";
    previewButton.addEventListener("click", () => {
      previewFile(record);
    });

    const downloadButton = document.createElement("button");
    downloadButton.type = "button";
    downloadButton.textContent = "Download";
    downloadButton.addEventListener("click", () => {
      downloadFile(record);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => {
      deleteFile(record);
    });

    actions.append(
      previewButton,
      downloadButton,
      deleteButton
    );

    item.append(details, actions);
    fileList.appendChild(item);
  });
}

/* ==========================================
   LOCK VAULT
========================================== */

function lockVault() {
  encryptionKey = null;

  if (hiddenLockTimer) {
    clearTimeout(hiddenLockTimer);
    hiddenLockTimer = null;
  }

  if (lockTimer) {
    clearTimeout(lockTimer);
    lockTimer = null;
  }

  closePreview();
  setVaultState(false);

  if (passwordInput) passwordInput.value = "";
  if (confirmInput) confirmInput.value = "";

  showMessage("Vault locked.");
}

/* ==========================================
   AUTO LOCK
========================================== */

function startAutoLock() {
  if (lockTimer) {
    clearTimeout(lockTimer);
  }

  lockTimer = setTimeout(() => {
    lockVault();
  }, AUTO_LOCK_TIME);
}

/* ==========================================
   BUTTON EVENTS
========================================== */

[setupButton, unlockButton, lockButton].forEach(button => {
  if (button) {
    button.type = "button";
  }
});

setupButton?.addEventListener("click", event => {
  setupVault(event);
});

unlockButton?.addEventListener("click", event => {
  unlockVault(event);
});

lockButton?.addEventListener("click", event => {
  event.preventDefault();
  lockVault();
});

/* ==========================================
   PASSWORD ENTER KEY
========================================== */

passwordInput?.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();

    if (setupMode) {
      confirmInput?.focus();
    } else {
      unlockVault(event);
    }
  }
});

confirmInput?.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    setupVault(event);
  }
});

/* ==========================================
   FILE INPUT
========================================== */

fileInput?.addEventListener("change", async () => {
  if (fileInput.files?.length) {
    await addFiles(Array.from(fileInput.files));
    fileInput.value = "";
  }
});

/* ==========================================
   AUTO LOCK WHEN PAGE IS HIDDEN
========================================== */

document.addEventListener("visibilitychange", () => {
  if (document.hidden && encryptionKey) {
    if (lockTimer) {
      clearTimeout(lockTimer);
      lockTimer = null;
    }

    if (hiddenLockTimer) {
      clearTimeout(hiddenLockTimer);
    }

    hiddenLockTimer = setTimeout(() => {
      if (document.hidden && encryptionKey) {
        lockVault();
      }
    }, AUTO_LOCK_TIME);

  } else {
    if (hiddenLockTimer) {
      clearTimeout(hiddenLockTimer);
      hiddenLockTimer = null;
    }

    if (encryptionKey) {
      startAutoLock();
    }
  }
});

/* ==========================================
   APP CONNECTION
========================================== */

window.lockPrivateVault = lockVault;

/* ==========================================
   INITIALIZE
========================================== */

setVaultState(false);
checkVaultStatus();

  });
})();
