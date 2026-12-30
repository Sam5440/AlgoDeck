'use client';

/**
 * 本地上传自定义字体的 IndexedDB 存储（仅客户端浏览器）。
 * 数据库：ac-custom-fonts-v1，对象仓库：files（keyPath: 'id'）。
 */

import { CUSTOM_FONTS_DB_NAME } from './custom-fonts.mjs';

const STORE_NAME = 'files';
const DB_VERSION = 1;

function openFontDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(CUSTOM_FONTS_DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('无法打开字体存储'));
    } catch (error) {
      reject(error);
    }
  });
}

export async function saveUploadedFontFile(id, buffer, { fileName = '', mimeType = '', size = 0 } = {}) {
  const db = await openFontDb();
  if (!db) throw new Error('当前环境不支持 IndexedDB 本地存储');
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        id,
        buffer,
        fileName,
        mimeType,
        size: size || buffer?.byteLength || 0,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('保存字体文件失败'));
    });
  } finally {
    db.close();
  }
}

export async function getUploadedFontFile(id) {
  const db = await openFontDb();
  if (!db) return null;
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('读取字体文件失败'));
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function deleteUploadedFontFile(id) {
  const db = await openFontDb();
  if (!db) return false;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db.close();
  }
}

export async function clearAllUploadedFontFiles() {
  const db = await openFontDb();
  if (!db) return false;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db.close();
  }
}
