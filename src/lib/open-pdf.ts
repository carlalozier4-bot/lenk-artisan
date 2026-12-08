/** Ouvre un PDF dans un nouvel onglet (visionneuse du navigateur, sans boîte « Enregistrer sous ») ; à défaut, le télécharge. */
export async function openPdf(make: () => Promise<Uint8Array>, fileName: string) {
  const tab = window.open("", "_blank");
  try {
    const bytes = await make();
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
    if (tab) {
      tab.location.href = url;
    } else {
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}
