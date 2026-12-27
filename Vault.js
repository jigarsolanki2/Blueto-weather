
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

    const DB_NAME = "BlueToWeatherVault";
    const DB_VERSION = 1;
    const STORE_FILES = "files";
    const STORE_META = "settings";

    const AUTO_LOCK_TIME = 5 * 60 * 1000;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    function showMessage(text, error = false) {
      if (!message) return;

      message.textContent = text;
      message.style.color = error ? "#ff7777" : "#65e8b5";
    }

    function setVaultState(unlocked) {
      const locked = $("vaultLocked");
      const opened = $("vaultUnlocked");

      locked?.classList.toggle("hidden", unlocked);
      opened?.classList.toggle("hidden", !unlocked);

      if (!unlocked && fileList) {
        fileList.replaceChildren();
      }
    }

    function openDatabase() {
      return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
          reject(new Error("IndexedDB is not supported in this browser."));
          return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
          const db = request.result;

          if (!db.objectStoreNames.contains(STORE_FILES)) {
            db.createObjectStore(STORE_FILES, { keyPath: "id" });
          }

          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META, { keyPath: "key" });
          }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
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
        { name: "AES-GCM", iv },
        encryptionKey,
        data
      );

      return { iv, encrypted };
    }

    async function decryptData(iv, encrypted) {
      return crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        encryptionKey,
        encrypted
      );
    }

    function setSetupMode(enabled) {
      setupMode = enabled;

      if (confirmWrap) {
        confirmWrap.classList.toggle("hidden", !enabled);
      }

      if (setupButton) {
        setupButton.textContent = enabled
          ? "Create Encrypted Vault"
          : "First time? Create your vault";
      }

      if (unlockButton) {
        unlockButton.classList.toggle("hidden", enabled);
      }

      if (confirmInput) {
        confirmInput.value = "";
      }
    }

    async function checkVaultStatus() {
      try {
        const existing = await getMeta("vault");

        if (existing) {
          setSetupMode(false);
          if (setupButton) setupButton.classList.remove("hidden");
          showMessage("Your vault is ready. Enter your password to unlock.");
        } else {
          setSetupMode(false);
          showMessage("Create your private vault to get started.");
        }
      } catch (error) {
        showMessage(
          error.message || "Could not check vault status.",
          true
        );
      }
    }

    async function setupVault() {
      if (!setupMode) {
        setSetupMode(true);
        showMessage("Enter a password and confirm it to create your vault.");
        confirmInput?.focus();
        return;
      }

      const password = passwordInput?.value || "";
      const confirmation = confirmInput?.value || "";

      if (password.length < 8) {
        showMessage("Password must be at least 8 characters.", true);
        passwordInput?.focus();
        return;
      }

      if (password !== confirmation) {
        showMessage("Passwords do not match. Please confirm again.", true);
        confirmInput?.focus();
        return;
      }

      try {
        if (!window.crypto?.subtle || !window.indexedDB) {
          throw new Error(
            "Secure storage is unavailable. Open the website using HTTPS."
          );
        }

        const existing = await getMeta("vault");

        if (existing) {
          setSetupMode(false);
          showMessage("Vault already exists. Please unlock it.", true);
          return;
        }

        showMessage("Creating your encrypted vault...");

        const salt = crypto.getRandomValues(new Uint8Array(16));
        const newKey = await deriveKey(password, salt);

        const iv = crypto.getRandomValues(new Uint8Array(12));

        const encrypted = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          newKey,
          encoder.encode("BlueToWeather Vault Verified")
        );

        await saveMeta("vault", {
          salt,
          iv,
          encrypted
        });

        encryptionKey = newKey;

        if (passwordInput) passwordInput.value = "";
        if (confirmInput) confirmInput.value = "";

        setSetupMode(false);
        setVaultState(true);
        startAutoLock();

        showMessage("Your encrypted vault was created successfully.");

      } catch (error) {
        encryptionKey = null;
        showMessage(error.message || "Vault setup failed.", true);
      }
    }

    async function unlockVault() {
      const password = passwordInput?.value || "";

      if (!password) {
        showMessage("Enter your password first.", true);
        passwordInput?.focus();
        return;
      }

      try {
        if (!window.crypto?.subtle) {
          throw new Error("Secure encryption is unavailable. Use HTTPS.");
        }

        const settings = await getMeta("vault");

        if (!settings) {
          showMessage("Please create your vault first.", true);
          return;
        }

        const key = await deriveKey(password, settings.value.salt);

        const result = await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: settings.value.iv
          },
          key,
          settings.value.encrypted
        );

        if (
          decoder.decode(result) !==
          "BlueToWeather Vault Verified"
        ) {
          throw new Error("Incorrect password.");
        }

        encryptionKey = key;

        if (passwordInput) passwordInput.value = "";

        setVaultState(true);
        await renderFiles();
        startAutoLock();

        showMessage("Vault unlocked successfully.");

      } catch (error) {
        encryptionKey = null;
        setVaultState(false);

        showMessage(
          "Incorrect password or vault error.",
          true
        );
      }
    }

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
              : String(Date.now()) + Math.random().toString(16).slice(2),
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

        showMessage("Files encrypted and saved in your browser.");

      } catch (error) {
        showMessage(
          "Could not save files: " + error.message,
          true
        );
      }
    }

    function formatSize(bytes) {
      if (bytes < 1024) return bytes + " B";
      if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(1) + " KB";
      }
      return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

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

        const downloadButton = document.createElement("button");
        downloadButton.type = "button";
        downloadButton.textContent = "Download";

        downloadButton.addEventListener("click", async () => {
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

            setTimeout(() => URL.revokeObjectURL(url), 1500);
            startAutoLock();

          } catch (error) {
            showMessage("Could not decrypt this file.", true);
          }
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", async () => {
          if (!encryptionKey) return;

          if (!confirm("Delete this file permanently from this browser?")) {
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
        });

        actions.append(downloadButton, deleteButton);
        item.append(details, actions);
        fileList.appendChild(item);
      });
    }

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

      setVaultState(false);

      if (passwordInput) passwordInput.value = "";
      if (confirmInput) confirmInput.value = "";

      showMessage("Vault locked.");
    }

    function startAutoLock() {
      if (lockTimer) clearTimeout(lockTimer);

      lockTimer = setTimeout(() => {
        lockVault();
      }, AUTO_LOCK_TIME);
    }

    setupButton?.addEventListener("click", setupVault);
    unlockButton?.addEventListener("click", unlockVault);
    lockButton?.addEventListener("click", lockVault);

    passwordInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        if (setupMode) confirmInput?.focus();
        else unlockVault();
      }
    });

    confirmInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") setupVault();
    });

    fileInput?.addEventListener("change", async () => {
      if (fileInput.files?.length) {
        await addFiles(Array.from(fileInput.files));
        fileInput.value = "";
      }
    });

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

    // Available to App.js when the Vault is closed or switched away.
    window.lockPrivateVault = lockVault;

    setVaultState(false);
    checkVaultStatus();
  });
})();
