"""Prototype-guided semi-supervised + unsupervised face clustering on L2-normalized embeddings."""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.cluster import DBSCAN, HDBSCAN

from src.db import DEFAULT_DB_PATH, get_conn, init_db, sync_anchors_from_clusters


def _select_exemplars(unit_vecs: np.ndarray, max_exemplars: int = 64) -> np.ndarray:
    """Keep up to max_exemplars diverse unit embeddings for multi-angle prototype matching."""
    if len(unit_vecs) <= max_exemplars:
        return unit_vecs
    step = len(unit_vecs) / float(max_exemplars)
    idx = [min(len(unit_vecs) - 1, int(round(i * step))) for i in range(max_exemplars)]
    return unit_vecs[idx]


def cluster_faces(
    db_path: Path,
    method: str = "dbscan",
    min_cluster_size: int = 4,
    min_samples: int = 3,
    eps: float = 0.92,
    min_score: float = 0.70,
    assign_threshold: float = 0.58,
) -> None:
    """
    Cluster stored face embeddings while preserving user labels and using labeled anchors
    as training prototypes for newly discovered faces.
    """
    conn = get_conn(db_path)
    init_db(conn)

    # Seed training anchors from any existing labeled clusters before resetting assignments
    sync_anchors_from_clusters(conn)

    # Preserve per-label metadata (ignored, cover_face_id) prior to rebuild
    label_meta: dict[str, tuple[str, int, int | None]] = {}
    for row in conn.execute(
        """
        SELECT label, COALESCE(ignored, 0) AS ignored, cover_face_id, COALESCE(face_count, 0) AS face_count
        FROM clusters
        WHERE cluster_id != -1 AND label IS NOT NULL AND TRIM(label) != ''
        ORDER BY face_count DESC
        """
    ):
        canon = row["label"].strip()
        key = canon.casefold()
        if key not in label_meta:
            label_meta[key] = (canon, int(row["ignored"]), row["cover_face_id"])

    # Load all labeled anchors (explicit user training set)
    anchor_by_face: dict[int, str] = {}
    anchor_keys: dict[str, str] = {}
    for row in conn.execute("SELECT face_id, TRIM(label) AS label FROM labeled_anchors WHERE TRIM(label) != ''"):
        canon = row["label"]
        key = canon.casefold()
        anchor_by_face[int(row["face_id"])] = key
        anchor_keys.setdefault(key, canon)

    # Reset all faces to unclustered before recomputing clean assignments
    conn.execute("UPDATE faces SET cluster_id = -1")

    rows = conn.execute(
        """
        SELECT id, embedding, det_score
        FROM faces
        WHERE det_score >= ? OR id IN (SELECT face_id FROM labeled_anchors)
        ORDER BY id
        """,
        (min_score,),
    ).fetchall()

    if not rows:
        print(f"[cluster_faces] No faces with det_score >= {min_score} found in database.")
        conn.execute("DELETE FROM clusters")
        conn.commit()
        conn.close()
        return

    face_ids = [int(row["id"]) for row in rows]
    embeddings = np.vstack([np.frombuffer(row["embedding"], dtype=np.float32) for row in rows])
    norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    embeddings = embeddings / norms

    # Build person prototypes from anchored faces
    grouped_indices: dict[str, list[int]] = defaultdict(list)
    for idx, fid in enumerate(face_ids):
        key = anchor_by_face.get(fid)
        if key is not None:
            grouped_indices[key].append(idx)

    sorted_keys = sorted(grouped_indices.keys())
    key_to_cid = {key: i for i, key in enumerate(sorted_keys)}
    cid_to_label = {
        key_to_cid[key]: label_meta.get(key, (anchor_keys[key], 0, None))[0]
        for key in sorted_keys
    }

    prototypes: list[tuple[int, np.ndarray, np.ndarray]] = []
    for key in sorted_keys:
        idxs = grouped_indices[key]
        vecs = embeddings[idxs]
        centroid = vecs.mean(axis=0)
        cnorm = float(np.linalg.norm(centroid))
        if cnorm > 0:
            centroid = centroid / cnorm
        exemplars = _select_exemplars(vecs, max_exemplars=64)
        prototypes.append((key_to_cid[key], centroid, exemplars))

    final_labels = np.full(len(face_ids), -1, dtype=int)
    unassigned_indices: list[int] = []
    anchored_count = 0
    prototype_matched_count = 0

    for idx, fid in enumerate(face_ids):
        if fid in anchor_by_face:
            final_labels[idx] = key_to_cid[anchor_by_face[fid]]
            anchored_count += 1
            continue

        if prototypes:
            vec = embeddings[idx]
            scores: list[tuple[float, int]] = []
            for cid, centroid, exemplars in prototypes:
                sim_centroid = float(np.dot(vec, centroid))
                ex_sims = exemplars @ vec
                k = min(3, len(ex_sims))
                top_mean = float(np.mean(np.sort(ex_sims)[-k:]))
                blended = 0.5 * sim_centroid + 0.5 * top_mean
                scores.append((blended, cid))
            scores.sort(key=lambda x: x[0], reverse=True)
            best_score, best_cid = scores[0]
            second_score = scores[1][0] if len(scores) > 1 else -1.0

            margin_ok = len(scores) == 1 or (best_score - second_score) >= 0.04
            if best_score >= assign_threshold and margin_ok:
                final_labels[idx] = best_cid
                prototype_matched_count += 1
                continue

        unassigned_indices.append(idx)

    # Cluster remaining unassigned faces cleanly above labeled cluster IDs
    next_cid_base = len(sorted_keys)
    new_clusters_count = 0
    if unassigned_indices:
        rem_emb = embeddings[unassigned_indices]
        if method == "hdbscan":
            model = HDBSCAN(
                min_cluster_size=min_cluster_size,
                min_samples=min_samples,
                metric="euclidean",
                cluster_selection_method="leaf",
                cluster_selection_epsilon=eps,
                copy=True,
            )
            rem_labels = model.fit_predict(rem_emb)
        else:
            model = DBSCAN(eps=eps, min_samples=min_samples, metric="euclidean")
            rem_labels = model.fit_predict(rem_emb)

        for local_pos, raw_lbl in enumerate(rem_labels):
            orig_idx = unassigned_indices[local_pos]
            if int(raw_lbl) >= 0:
                final_labels[orig_idx] = next_cid_base + int(raw_lbl)
        new_clusters_count = len({int(x) for x in rem_labels if int(x) >= 0})

    conn.executemany(
        "UPDATE faces SET cluster_id = ? WHERE id = ?",
        [(int(lbl), fid) for lbl, fid in zip(final_labels, face_ids)],
    )

    counts = Counter(int(lbl) for lbl in final_labels)
    now_iso = datetime.now(timezone.utc).isoformat()

    conn.execute("DELETE FROM clusters")
    for cid, cnt in sorted(counts.items()):
        if cid in cid_to_label:
            canon_lbl = cid_to_label[cid]
            _, ign, cover_fid = label_meta.get(canon_lbl.casefold(), (canon_lbl, 0, None))
            if cover_fid is not None:
                valid_cover = conn.execute(
                    "SELECT 1 FROM faces WHERE id = ? AND cluster_id = ?",
                    (cover_fid, cid),
                ).fetchone()
                if not valid_cover:
                    cover_fid = None
        else:
            canon_lbl, ign, cover_fid = None, 0, None

        conn.execute(
            "INSERT INTO clusters (cluster_id, label, face_count, ignored, cover_face_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (cid, canon_lbl, cnt, ign, cover_fid, now_iso),
        )

    conn.commit()
    conn.close()

    noise_count = counts.get(-1, 0)
    print(
        f"[cluster_faces] Done. Qualified={len(face_ids)}, "
        f"LabeledPeople={len(sorted_keys)} (anchored={anchored_count}, trained_matched={prototype_matched_count}), "
        f"NewClusters={new_clusters_count}, Noise={noise_count}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Prototype-guided semi-supervised + unsupervised face clustering.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB_PATH, help="Path to SQLite database.")
    parser.add_argument("--method", choices=["dbscan", "hdbscan"], default="dbscan", help="Clustering algorithm for unlabeled faces.")
    parser.add_argument("--min-cluster-size", type=int, default=4, help="Minimum faces per cluster (HDBSCAN).")
    parser.add_argument("--min-samples", type=int, default=3, help="Minimum samples per cluster.")
    parser.add_argument(
        "--eps",
        type=float,
        default=0.92,
        help="Euclidean distance threshold on unit vectors (0.92 ~= cosine similarity 0.58).",
    )
    parser.add_argument("--min-score", type=float, default=0.70, help="Minimum detection confidence to include.")
    parser.add_argument(
        "--assign-threshold",
        type=float,
        default=0.58,
        help="Minimum blended cosine similarity to match an existing named person prototype.",
    )
    args = parser.parse_args()

    cluster_faces(
        db_path=args.db,
        method=args.method,
        min_cluster_size=args.min_cluster_size,
        min_samples=args.min_samples,
        eps=args.eps,
        min_score=args.min_score,
        assign_threshold=args.assign_threshold,
    )


if __name__ == "__main__":
    main()
