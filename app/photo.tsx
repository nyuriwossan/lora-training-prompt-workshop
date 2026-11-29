"use client";
import { useEffect, useState } from "react";
async function imageStore(
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("lora-workshop-images", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("images");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("images", mode),
        req = action(tx.objectStore("images"));
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export function Photo({ id, save }: any) {
  const [url, setUrl] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    let active = true,
      src = "";
    setUrl("");
    setMessage("");
    if (id)
      imageStore("readonly", (s) => s.get(id))
        .then((blob) => {
          if (!active) return;
          if (blob) {
            src = URL.createObjectURL(blob);
            setUrl(src);
          } else setMessage("この端末に画像がありません。再添付できます。");
        })
        .catch(() => {
          if (active) setMessage("端末の画像を読み込めませんでした。");
        });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [id]);
  async function attach(file?: File) {
    if (!file) return;
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
        throw Error();
      const key = crypto.randomUUID();
      await imageStore("readwrite", (s) => s.put(file, key));
      save(key);
    } catch {
      setMessage(
        "画像を保存できません。形式と端末の空き容量を確認してください。",
      );
    }
  }
  return (
    <div className="photo-input">
      <label>
        生成画像を添付（端末内・任意）
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => attach(e.target.files?.[0])}
        />
      </label>
      {url && <img src={url} alt="生成結果の確認用サムネイル" />}
      {message && <p>{message}</p>}
      <small>
        JSONには画像との関連付けを保存します。別端末では再添付してください。
      </small>
    </div>
  );
}
