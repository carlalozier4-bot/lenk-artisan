export async function receiptImages(file:File):Promise<string[]>{
  if(!file.size||file.size>10000000)throw new Error("Justificatif vide ou supérieur à 10 Mo");
  if(file.type==="application/pdf"){
    const pdfjs=await import("pdfjs-dist");pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url).href;
    const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())});const doc=await task.promise;
    try{if(doc.numPages>10)throw new Error("Maximum 10 pages par justificatif");const images:string[]=[];
      for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);const viewport=page.getViewport({scale:1.5});const canvas=document.createElement("canvas");canvas.width=viewport.width;canvas.height=viewport.height;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Lecture du PDF indisponible");await page.render({canvas,canvasContext:ctx,viewport}).promise;images.push(canvas.toDataURL("image/jpeg",0.85));}return images;
    }finally{await task.destroy();}
  }
  if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Choisissez un PDF, JPG, PNG ou WebP");
  return [await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):reject(new Error("Photo illisible"));reader.onerror=()=>reject(new Error("Photo illisible"));reader.readAsDataURL(file);})];
}