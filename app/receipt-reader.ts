export function parseNet(text:string):string {
 const found=new Set<string>();
 for(const line of text.split('\n')){
  const normalized=line.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const m=normalized.match(/\b(?:neto\s+a\s+(?:pagar|cobrar)|total\s+neto|liquido\s+a\s+cobrar|importe\s+neto)\b(.*)/);
  if(!m)continue;
  const values=m[1].match(/\d[\d.,]*[,.]\d{2}\b/g)||[];
  if(values.length!==1)continue;
  const v=values[0];const n=/^\d+(?:\.\d{3})*,\d{2}$/.test(v)?v.replace(/\./g,'').replace(',','.'): /^\d+\.\d{2}$/.test(v)?v:'';
  if(n)found.add(n);
 }
 return found.size===1?[...found][0]:'';
}
export async function readReceipt(file:File):Promise<string[]>{
 if(!file.size||file.size>20_000_000)throw new Error('Archivo vacío o superior a 20 MB.');
 let worker:Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>|undefined;
 async function ocr(image:File|HTMLCanvasElement){
  if(!worker){const t=await import('tesseract.js');worker=await t.createWorker('spa');await worker.setParameters({tessedit_pageseg_mode:t.PSM.SPARSE_TEXT,preserve_interword_spaces:'1'});}
  return (await worker.recognize(image)).data.text;
 }
 try{
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
   const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
   pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs',import.meta.url).toString();
   const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true,disableFontFace:true,enableXfa:false});
   try{const pdf=await task.promise;if(pdf.numPages>15)throw new Error('Dividí el PDF en archivos de hasta 15 páginas.');
    const pages:string[]=[];
    for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const {items}=await page.getTextContent();const lines:{y:number;parts:{x:number;s:string}[]}[]=[];
     for(const item of items){if(!('str'in item))continue;const x=item.transform[4],y=item.transform[5];let row=lines.find(r=>Math.abs(r.y-y)<3);if(!row){row={y,parts:[]};lines.push(row)}row.parts.push({x,s:item.str});}
     let text=lines.sort((a,b)=>b.y-a.y).map(r=>r.parts.sort((a,b)=>a.x-b.x).map(p=>p.s).join(' ')).join('\n');
     if(!parseNet(text)){const base=page.getViewport({scale:1});const viewport=page.getViewport({scale:Math.min(3,2400/Math.max(base.width,base.height))});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo renderizar la página');try{await page.render({canvasContext:ctx,viewport}).promise;const recognized=await ocr(canvas);if(recognized.trim())text=recognized;}finally{canvas.width=0;canvas.height=0}}
     pages.push(text);page.cleanup();
    }return pages;
   }finally{await task.destroy()}
  }
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('Usá JPG, PNG, WebP o PDF.');
  const image=await createImageBitmap(file);const canvas=document.createElement('canvas');try{const scale=Math.min(1,2400/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo abrir la imagen');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);return [await ocr(canvas)];}finally{image.close();canvas.width=0;canvas.height=0}
 }finally{if(worker)await worker.terminate()}
}
