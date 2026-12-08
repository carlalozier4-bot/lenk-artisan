import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Check, ListChecks, Mic, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  addEdlPhoto,
  addEdlRooms,
  analyzeEdlRoom,
  deleteEdlRoom,
  dictateEdlRoom,
  getEdlPhotoUrls,
  listEdlRooms,
  removeEdlPhoto,
  saveEdlRoom,
} from "@/lib/immo-edl.functions";
import {
  EDL_WORKS,
  elementsFor,
  EDL_STATES,
  defaultRooms,
  roomComplete,
  type EdlItem,
  type EdlState,
  type EdlWorks,
  type EdlRoom,
} from "@/lib/immo-edl";
import type { Row } from "@/lib/immo";
import { VOICE_NOTICE } from "@/lib/voice";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Opération impossible");

/** Photo réduite (1600 px, JPEG) avant envoi : rapide sur téléphone et assez nette pour servir de preuve. */
async function compress(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
  if (!blob) throw new Error("Photo illisible.");
  return blobToBase64(blob);
}

/** Relevé pièce par pièce (éléments, résumé, photos en octets) pour le PDF de l'état des lieux. */
export async function loadEdlFilled(companyId: string, inspectionId: string) {
  const rooms = await listEdlRooms({ data: { companyId, inspectionId } });
  if (!rooms.length) return undefined;
  const urls = await getEdlPhotoUrls({ data: { companyId, inspectionId } });
  return Promise.all(
    rooms.map(async (r) => ({
      room: r.room,
      items: r.items,
      summary: r.summary,
      photos: (
        await Promise.all(
          r.photo_paths.map(async (p) => {
            try {
              const res = await fetch(urls[p] ?? "");
              return res.ok ? new Uint8Array(await res.arrayBuffer()).slice() : null;
            } catch {
              return null;
            }
          }),
        )
      ).filter((b) => b !== null) as Uint8Array[],
    })),
  );
}

function RoomCard({
  companyId,
  room,
  urls,
  readOnly,
  onChange,
}: {
  companyId: string;
  room: EdlRoom;
  urls: Record<string, string>;
  readOnly: boolean;
  onChange: () => Promise<unknown>;
}) {
  const save = useServerFn(saveEdlRoom),
    addPhoto = useServerFn(addEdlPhoto),
    delPhoto = useServerFn(removeEdlPhoto),
    delRoom = useServerFn(deleteEdlRoom),
    dictate = useServerFn(dictateEdlRoom),
    analyze = useServerFn(analyzeEdlRoom);
  const [transcript, setTranscript] = useState(room.transcript),
    [items, setItems] = useState<EdlItem[]>(room.items),
    [summary, setSummary] = useState(room.summary),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setTranscript(room.transcript);
    setItems(room.items);
    setSummary(room.summary);
  }, [room.transcript, room.items, room.summary]);
  const rec = useVoiceRecorder((audio) => {
    void (async () => {
      setBusy("dictée");
      setError("");
      try {
        const r = await dictate({
          data: {
            companyId,
            audio: await blobToBase64(audio),
            mime: audio.type as "audio/webm" | "audio/ogg" | "audio/mp4" | "audio/wav",
          },
        });
        setTranscript((t) => (t ? `${t}\n${r.text}` : r.text));
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setBusy("");
      }
    })();
  });
  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setError("");
    try {
      await fn();
      await onChange();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy("");
    }
  }
  const done = roomComplete(room);
  return (
    <section className={`space-y-3 rounded-xl border p-3 ${done ? "border-green-600/50" : ""}`}>
      <header className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{room.room}</h3>
        <span
          className={`rounded-full px-2 py-0.5 text-xs ${done ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}
        >
          {done ? "Complète" : room.photo_paths.length < 1 ? "Photo manquante" : "À valider"}
        </span>
      </header>

      <div className="flex flex-wrap gap-2">
        {room.photo_paths.map((p) => (
          <div key={p} className="relative">
            {urls[p] ? (
              <img
                src={urls[p]}
                alt={`Photo ${room.room}`}
                className="h-20 w-20 rounded-md object-cover"
              />
            ) : (
              <div className="h-20 w-20 rounded-md bg-muted" />
            )}
            {!readOnly && (
              <button
                type="button"
                aria-label="Supprimer la photo"
                className="absolute -right-1 -top-1 rounded-full bg-background p-1 shadow"
                onClick={() =>
                  void run("photo", () => delPhoto({ data: { companyId, id: room.id, path: p } }))
                }
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
        {!readOnly && (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-20 w-20 flex-col gap-1 text-xs"
              disabled={busy !== ""}
              onClick={() => file.current?.click()}
            >
              <Camera />
              Photo
            </Button>
            <input
              ref={file}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (file.current) file.current.value = "";
                void run("photo", async () => {
                  for (const f of files)
                    await addPhoto({
                      data: {
                        companyId,
                        id: room.id,
                        image: await compress(f),
                        mime: "image/jpeg",
                      },
                    });
                });
              }}
            />
          </>
        )}
      </div>

      {!readOnly && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {rec.recording ? (
              <Button type="button" variant="destructive" onClick={rec.stop}>
                <Square />
                Arrêter ({rec.seconds}s)
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={busy !== ""}
                onClick={() => void rec.start()}
              >
                <Mic />
                Dicter la pièce
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy !== "" || transcript.trim().length < 3}
              onClick={() =>
                void run("analyse", () => analyze({ data: { companyId, id: room.id, transcript } }))
              }
            >
              {busy === "analyse" ? "Analyse…" : "Analyser la dictée"}
            </Button>
            {busy && busy !== "analyse" && (
              <span role="status" className="text-xs text-muted-foreground">
                {busy === "dictée" ? "Transcription…" : "Envoi…"}
              </span>
            )}
          </div>
          {rec.error && <p className="text-xs text-destructive">{rec.error}</p>}
          <Label htmlFor={`tr-${room.id}`} className="sr-only">
            Dictée
          </Label>
          <textarea
            id={`tr-${room.id}`}
            className="min-h-16 w-full rounded-md border bg-background p-2 text-sm"
            placeholder="Dictée de la pièce (murs, sol, plafond, fenêtres, prises, équipements…)"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
          />
        </div>
      )}

      <ul className="space-y-2">
        {items.map((it, i) => {
          const el = elementsFor(room.room).find((e) => e.name === it.item);
          const set = (patch: Partial<EdlItem>) =>
            setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <li key={it.item} className="rounded-md border p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-32 font-medium">{it.item}</span>
                {el?.nature && (
                  <Input
                    aria-label={`Nature : ${it.item}`}
                    className="h-8 w-32 text-xs"
                    placeholder="Nature (carrelage…)"
                    readOnly={readOnly}
                    value={it.nature}
                    onChange={(e) => set({ nature: e.target.value })}
                  />
                )}
                <select
                  aria-label={`État d'usure : ${it.item}`}
                  className="native-select w-32"
                  disabled={readOnly}
                  value={it.state}
                  onChange={(e) => set({ state: e.target.value as EdlState })}
                >
                  {EDL_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s || "État ?"}
                    </option>
                  ))}
                </select>
                {el?.works && (
                  <select
                    aria-label={`Fonctionnement : ${it.item}`}
                    className="native-select w-40"
                    disabled={readOnly}
                    value={it.works}
                    onChange={(e) => set({ works: e.target.value as EdlWorks })}
                  >
                    {EDL_WORKS.map((s) => (
                      <option key={s} value={s}>
                        {s || "Fonctionnement ?"}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {(it.note || !readOnly) && (
                <Input
                  aria-label={`Commentaire : ${it.item}`}
                  className="mt-1 h-8 text-xs"
                  placeholder="Commentaire (défaut, emplacement…)"
                  readOnly={readOnly}
                  value={it.note}
                  onChange={(e) => set({ note: e.target.value })}
                />
              )}
            </li>
          );
        })}
      </ul>
      <textarea
        aria-label="Résumé de la pièce"
        className="min-h-12 w-full rounded-md border bg-background p-2 text-sm"
        placeholder="Résumé de la pièce"
        readOnly={readOnly}
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy !== ""}
            onClick={() =>
              void run("suppression", () => delRoom({ data: { companyId, id: room.id } }))
            }
          >
            <Trash2 />
            Retirer la pièce
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== ""}
              onClick={() =>
                void run("enregistrement", () =>
                  save({ data: { companyId, id: room.id, transcript, summary, items } }),
                )
              }
            >
              Enregistrer
            </Button>
            <Button
              type="button"
              disabled={busy !== "" || room.photo_paths.length < 1}
              title={room.photo_paths.length < 1 ? "Ajoutez d'abord une photo" : undefined}
              onClick={() =>
                void run("validation", () =>
                  save({
                    data: { companyId, id: room.id, transcript, summary, items, reviewed: true },
                  }),
                )
              }
            >
              <Check />
              {room.reviewed ? "Validée" : "Valider la pièce"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Relevé d'un état des lieux pièce par pièce : dictée analysée, au moins 1 photo par pièce, relecture avant signature. */
export function EdlRoomsDialog({
  companyId,
  row,
  property,
}: {
  companyId: string;
  row: Row;
  property?: Row;
}) {
  const list = useServerFn(listEdlRooms),
    add = useServerFn(addEdlRooms),
    getUrls = useServerFn(getEdlPhotoUrls),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [custom, setCustom] = useState(""),
    [error, setError] = useState("");
  const readOnly = Boolean(row.signed_on);
  const key = ["edl-rooms", companyId, row.id];
  const rooms = useQuery({
    queryKey: key,
    queryFn: () => list({ data: { companyId, inspectionId: row.id } }),
    enabled: open,
  });
  const photoCount = (rooms.data ?? []).reduce((n, r) => n + r.photo_paths.length, 0);
  const urls = useQuery({
    queryKey: ["edl-urls", companyId, row.id, photoCount],
    queryFn: () => getUrls({ data: { companyId, inspectionId: row.id } }),
    enabled: open && photoCount > 0,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const started = useRef(false);
  useEffect(() => {
    if (!open || readOnly || !rooms.isSuccess || rooms.data.length > 0 || started.current) return;
    started.current = true;
    void add({ data: { companyId, inspectionId: row.id, rooms: defaultRooms(property?.rooms) } })
      .then(refresh)
      .catch((e: unknown) => setError(errMsg(e)));
  });
  const total = rooms.data?.length ?? 0;
  const ok = (rooms.data ?? []).filter(roomComplete).length;
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <ListChecks />
        Pièce par pièce
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              État des lieux {String(row.kind ?? "").toLowerCase()} · pièce par pièce
            </DialogTitle>
            <DialogDescription>
              Dictez chaque pièce, prenez au moins 1 photo, relisez l'analyse puis validez. La
              signature n'est possible que lorsque toutes les pièces sont complètes.
            </DialogDescription>
          </DialogHeader>
          <p
            role="status"
            className={`rounded-lg border p-2 text-sm ${total > 0 && ok === total ? "border-green-600/50" : ""}`}
          >
            {total === 0
              ? "Préparation des pièces…"
              : `${ok}/${total} pièces complètes (photo + validation)`}
          </p>
          {!readOnly && (
            <details className="rounded-lg border p-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer">Avant de dicter</summary>
              <ul className="mt-1 list-disc pl-4">
                {VOICE_NOTICE.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </details>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {rooms.isPending && open && <p role="status">Chargement…</p>}
          {(rooms.data ?? []).map((r) => (
            <RoomCard
              key={r.id}
              companyId={companyId}
              room={r}
              urls={urls.data ?? {}}
              readOnly={readOnly}
              onChange={refresh}
            />
          ))}
          {!readOnly && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const name = custom.trim();
                if (!name) return;
                setCustom("");
                void add({ data: { companyId, inspectionId: row.id, rooms: [name] } })
                  .then(refresh)
                  .catch((err: unknown) => setError(errMsg(err)));
              }}
            >
              <Input
                aria-label="Ajouter une pièce"
                placeholder="Ajouter une pièce (ex. Dressing)"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
              <Button type="submit" variant="outline">
                Ajouter
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
