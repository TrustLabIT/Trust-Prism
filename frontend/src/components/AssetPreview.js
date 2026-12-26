import { useEffect, useState } from "react";
import { api } from "../api/client";
import { Modal } from "./SocialParts";
import ZipBrowser, { isZipFile } from "./ZipBrowser";

// A big look at an asset's current file, without leaving the page. `asset`: { id, name }
export default function AssetPreview({ asset, onClose }) {
  const [a, setA] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api.get(`/assets/${asset.id}`).then((r) => live && setA(r.asset)).catch((e) => live && setError(e.message || "Could not load the preview"));
    return () => { live = false; };
  }, [asset.id]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const mime = a?.master?.mime || "";
  let view;
  if (error) view = <p className="pathcell">{error}</p>;
  else if (!a) view = <p className="pathcell">Loading…</p>;
  else if (a.media && mime.startsWith("video/")) view = <video src={a.media} poster={a.preview || undefined} controls />;
  else if (a.media) view = <audio src={a.media} controls />;
  else if (a.doc) view = <iframe title={a.name} src={a.doc} />;
  else if (isZipFile(a.master)) view = <div className="pv-zip"><ZipBrowser assetId={a.id} /></div>;
  else if (a.image || a.preview) view = <img src={a.image || a.preview} alt={a.name} />;
  else view = <p className="pathcell">This kind of file can't be shown here. Open it from the Asset Library to download it.</p>;

  return (
    <Modal title={asset.name} onClose={onClose} foot={<button className="btn" onClick={onClose}>Close</button>}>
      <div className="pv-box">{view}</div>
      {a && <p className="pathcell" style={{ margin: "10px 0 0" }}>{[a.type, a.master?.fname, a.by && `by ${a.by}`].filter(Boolean).join(" · ")}</p>}
    </Modal>
  );
}
