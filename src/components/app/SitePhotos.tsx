import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { listMyPhotos, listSitePhotos, setPhotoShared, startCapture, uploadPhoto } from "@/lib/photos.functions";
import type { Company } from "@/types/btp";
import { PageHeader } from "./ui";

const frDateTime = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const MAX_SIDE = 1600;

/** Espace salarié : photo prise en direct avec la caméra (aucun import de fichier ni de galerie), jamais supprimable. */
export function CapturePhoto({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const startFn = useServerFn(startCapture), sendFn = useServerFn(uploadPhoto), listFn = useServerFn(listMyPhotos), qc = useQueryClient();
  const mine = useQuery({ queryKey: ["my-photos"], queryFn: () => listFn(), retry: false });
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null);
  const [project, setProject] = useState(""), [token, setToken] = useState(""), [live, setLive] = useState(false), [shot, setShot] = useState(""), [note, setNote] = useState("");
  const [geo, setGeo] = useState<{ lat: number; lng: number; accuracy: number } | null>(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);

  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setLive(false); };
  useEffect(() => stop, []);

  async function open() {
    setMessage(""); setShot(""); setBusy(true);
    try {
      if (!project) throw new Error("Choisissez d’abord le chantier.");
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Appareil photo indisponible sur ce navigateur.");
      const [{ token: t }, media] = await Promise.all([startFn(), navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })]);
      stream.current = media; setToken(t); setLive(true);
      requestAnimationFrame(() => { if (video.current) { video.current.srcObject = media; void video.current.play(); } });
    } catch (err) {
      const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      setMessage(denied ? "Accès à l’appareil photo refusé : autorisez-le dans les réglages du navigateur." : err instanceof Error ? err.message : "Appareil photo indisponible");
    } finally { setBusy(false); }
  }
  function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    setShot(c.toDataURL("image/jpeg", 0.8)); stop();
    navigator.geolocation?.getCurrentPosition((p) => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => setGeo(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
  }
  async function send() {
    setBusy(true); setMessage("");
    try {
      await sendFn({ data: { token, projectId: project, image: shot, note, lat: geo?.lat ?? null, lng: geo?.lng ?? null, accuracy: geo?.accuracy ?? null } });
      setShot(""); setToken(""); setNote(""); setGeo(null); setMessage("Photo envoyée."); await qc.invalidateQueries({ queryKey: ["my-photos"] });
    } catch (err) { setMessage(err instanceof Error ? err.message : "Envoi impossible"); }
    finally { setBusy(false); }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">Photos de chantier</h2>
      {!live && !shot && (
        <>
          <div><Label htmlFor="ph-project">Chantier</Label>
            <select id="ph-project" className="native-select w-full" value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Choisir un chantier</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <Button className="w-full" size="lg" disabled={busy} onClick={open}><Camera />Ouvrir l’appareil photo</Button>
        </>
      )}
      {live && (
        <div className="space-y-2">
          <video ref={video} playsInline muted className="w-full rounded-md bg-black" />
          <div className="flex gap-2"><Button className="flex-1" size="lg" onClick={snap}>Prendre la photo</Button><Button variant="outline" onClick={stop}>Annuler</Button></div>
        </div>
      )}
      {shot && (
        <div className="space-y-2">
          <img src={shot} alt="Photo à envoyer" className="w-full rounded-md" />
          <div><Label htmlFor="ph-note">Remarque (facultatif)</Label><Input id="ph-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></div>
          <p className="text-xs text-muted-foreground">{geo ? `Position enregistrée (±${Math.round(geo.accuracy)} m).` : "Position non disponible."} L’heure est ajoutée par le serveur.</p>
          <div className="flex gap-2"><Button className="flex-1" disabled={busy} onClick={send}>Envoyer</Button><Button variant="outline" disabled={busy} onClick={() => { setShot(""); void open(); }}>Reprendre</Button></div>
        </div>
      )}
      {message && <p role="status" className="text-sm">{message}</p>}
      <p className="text-xs text-muted-foreground">Seules les photos prises en direct avec l’appareil photo sont acceptées. Une fois envoyée, une photo ne peut plus être modifiée ni supprimée.</p>
      {(mine.data ?? []).length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {mine.data?.map((p) => <li key={p.id} className="space-y-0.5 text-[11px] text-muted-foreground"><img src={p.url} alt={`Photo ${p.project}`} loading="lazy" className="aspect-square w-full rounded object-cover" /><span className="block truncate">{p.project}</span><span>{frDateTime(p.takenAt)}</span></li>)}
        </ul>
      )}
    </section>
  );
}

type SitePhoto = { id: string; url: string; project: string; by: string; takenAt: string; lat: number | null; lng: number | null; accuracy: number | null; note: string; shared: boolean };

export function PhotoGrid({ company, photos, queryKey }: { company: Company; photos: SitePhoto[]; queryKey: unknown[] }) {
  const shareFn = useServerFn(setPhotoShared), qc = useQueryClient(), [error, setError] = useState("");
  async function toggle(id: string, shared: boolean) {
    setError("");
    try { await shareFn({ data: { companyId: company.id, photoId: id, shared } }); await qc.invalidateQueries({ queryKey }); }
    catch (err) { setError(err instanceof Error ? err.message : "Partage impossible"); }
  }
  return (
    <>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p) => (
          <li key={p.id} className="space-y-1 text-xs">
            <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Photo ${p.project}`} loading="lazy" className="aspect-square w-full rounded-md object-cover" /></a>
            <p className="font-medium">{p.project}</p>
            <p className="text-muted-foreground">{p.by || "Salarié"} · {frDateTime(p.takenAt)}</p>
            {p.lat !== null && p.lng !== null && <a className="text-primary underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}`}>Voir la position{p.accuracy ? ` (±${Math.round(p.accuracy)} m)` : ""}</a>}
            {p.note && <p>{p.note}</p>}
            <label className="flex items-center gap-2"><Switch checked={p.shared} onCheckedChange={(v) => void toggle(p.id, v)} aria-label="Visible par le client" />Visible par le client</label>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Photos de chantier côté dirigeant, par chantier, avec auteur, heure, position et partage client. */
export function SitePhotos({ company }: { company: Company }) {
  const listFn = useServerFn(listSitePhotos), [project, setProject] = useState("");
  const key = ["site-photos", company.id, project];
  const q = useQuery({ queryKey: key, queryFn: () => listFn({ data: { companyId: company.id, projectId: project || null } }), retry: false });
  const photos = q.data?.photos ?? [];
  return (
    <div className="space-y-5">
      <PageHeader pole="Chantiers" title="Photos de chantier" description="Photos prises en direct par vos salariés avec l’appareil photo : horodatées par le serveur, non modifiables et non supprimables. Vous choisissez celles que le client voit dans son portail." />
      <div><Label htmlFor="sp-project">Chantier</Label>
        <select id="sp-project" className="native-select" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">Tous les chantiers</option>{(q.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></div>
      {q.isError && <p role="alert">Photos indisponibles.</p>}
      {q.isSuccess && photos.length === 0 && <p className="text-sm text-muted-foreground">Aucune photo pour l’instant.</p>}
      <PhotoGrid company={company} photos={photos} queryKey={key} />
    </div>
  );
}

/** Onglet « Photos » du dossier d'un chantier : toutes les photos prises pour ce chantier, et leur partage avec le client. */
export function ProjectPhotos({ company, projectId }: { company: Company; projectId: string }) {
  const listFn = useServerFn(listSitePhotos), key = ["site-photos", company.id, projectId];
  const q = useQuery({ queryKey: key, queryFn: () => listFn({ data: { companyId: company.id, projectId } }), retry: false });
  const photos = q.data?.photos ?? [];
  return (
    <div className="space-y-3">
      {q.isError && <p role="alert">Photos indisponibles.</p>}
      {q.isSuccess && photos.length === 0 && <p className="text-sm text-muted-foreground">Aucune photo pour ce chantier. Les photos prises par vos salariés apparaissent ici automatiquement.</p>}
      <PhotoGrid company={company} photos={photos} queryKey={key} />
      <p className="text-xs text-muted-foreground">Le client ne voit que les photos marquées « Visible par le client », et seulement s’il dispose d’un lien de portail (bouton « Portail client » dans Actions).</p>
    </div>
  );
}
