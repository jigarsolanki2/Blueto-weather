/* =====================================
   BlueTo Weather - Privacy Vault
   Encrypted local file storage
===================================== */

document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);

  const passwordInput = $("vaultPassword");
  const setupButton = $("vaultSetupButton");
  const unlockButton = $("vaultUnlockButton");
  const lockButton = $("vaultLockButton");
  const fileInput = $("vaultFileInput");
  const fileList = $("vaultFiles");
  const message = $("vaultMessage");

  let encryptionKey = null;
  let lockTimer = null;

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

    if (locked) locked.style.display = unlocked ? "none" : "block";
    if (opened) opened.style.display = unlocked ? "block" : "none";

    if (!unlocked && fileList) fileList.replaceChildren();
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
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
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);

      let request;

      try {
        request = action(store);
      } catch (error) {
        db.close();
        reject(error);
        return;
      }

      if (request) {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      } else {
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error);
      }

      transaction.oncomplete = () => db.close();
      transaction.onerror = () => db.close();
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

  async function setupVault() {
    const password = passwordInput?.value || "";

    if (password.length < 8) {
      showMessage("Password must be at least 8 characters.", true);
      return;
    }

    try {
      if (!window.crypto?.subtle || !window.indexedDB) {
        throw new Error("Secure browser storage is unavailable.");
      }

      const existing = await getMeta("vault");

      if (existing) {
        showMessage("Vault is already set up. Please unlock it.", true);
        return;
      }

      const salt = crypto.getRandomValues(new Uint8Array(16));
      encryptionKey = await deriveKey(password, salt);

      const test = await encryptData(
        encoder.encode("BlueToWeather Vault Verified")
      );

      await saveMeta("vault", {
        salt,
        iv: test.iv,
        encrypted: test.encrypted
      });

      passwordInput.value = "";
      setVaultState(true);
      startAutoLock();
      showMessage("Your vault has been created successfully.");

    } catch (error) {
      encryptionKey = null;
      showMessage(error.message || "Vault setup failed.", true);
    }
  }

  async function unlockVault() {
    const password = passwordInput?.value || "";

    if (!password) {
      showMessage("Enter your password first.", true);
      return;
    }

    try {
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

      if (decoder.decode(result) !== "BlueToWeather Vault Verified") {
        throw new Error("Incorrect password.");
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
      showMessage("Incorrect password or vault error.", true);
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
        const encrypted = await encryptData(data);

        const record = {
          id: crypto.randomUUID(),
          name: file.name,
          type: file.type || "application/octet-stream",
          size: file.size,
          date: Date.now(),
          iv: encrypted.iv,
          encrypted: encrypted.encrypted
        };

        await databaseAction(
          STORE_FILES,
          "readwrite",
          store => store.put(record)
        );
      }

      await renderFiles();
      showMessage("Files encrypted and saved in your browser.");

    } catch (error) {
      showMessage("Could not save files: " + error.message, true);
    }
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

    if (records.length === 0) {
      fileList.textContent = "Your vault is empty.";
      return;
    }

    records.forEach(record => {
      const item = document.createElement("div");
      item.className = "vault-file-item";

      const name = document.createElement("span");
      name.textContent = record.name;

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

          const blob = new Blob([data], { type: record.type });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");

          link.href = url;
          link.download = record.name;
          link.click();

          setTimeout(() => URL.revokeObjectURL(url), 1000);
          startAutoLock();

        } catch {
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

        await databaseAction(
          STORE_FILES,
          "readwrite",
          store => store.delete(record.id)
        );

        await renderFiles();
        showMessage("File deleted.");
      });

      item.append(name, downloadButton, deleteButton);
      fileList.appendChild(item);
    });
  }

  function lockVault() {
    encryptionKey = null;

    if (lockTimer) {
      clearTimeout(lockTimer);
      lockTimer = null;
    }

    setVaultState(false);
    showMessage("Vault locked.");

    if (passwordInput) passwordInput.value = "";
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

  fileInput?.addEventListener("change", async () => {
    if (fileInput.files?.length) {
      await addFiles(Array.from(fileInput.files));
      fileInput.value = "";
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && encryptionKey) {
      lockVault();
    }
  });

  setVaultState(false);
});
