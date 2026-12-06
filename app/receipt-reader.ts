import {parseIdentity,validCuil} from './receipt-identity';
export function parseNet(text:string):string {
 const lines=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split('\n').map(s=>s.trim()).filter(Boolean);
 const label=/(?:\b(?:total\s+net[oa]|net[oa]\s+(?:a\s+)?(?:pagar|cobrar|percibir)|liquido\s+(?:a\s+)?(?:pagar|cobrar|percibir)|importe\s+net[oa]|sueldo\s+neto|neto\s+liquidado|(?:total|monto|importe)\s+(?:neto\s+)?a\s+cobrar|total\s+a\s+percibir)\b|\bnet[oa]\b)/;
 const other=/\b(?:bruto|haberes|descuentos|deducciones|cuil|cuit|legajo|fecha|periodo|aporte|jubilacion)\b/;
 function amounts(s:string){
  return [...s.matchAll(/(?<![\d.,/-])(?:\$\s*)?(\d{1,3}(?:[. ]\d{3})+(?:,\d{2})?|\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\d+(?:[,.]\d{2})?)(?![\d.,/-])/g)].flatMap(m=>{
   const v=m[1].replace(/ /g,'');let n='';
   if(/^\d+(?:\.\d{3})*,\d{2}$/.test(v))n=v.replace(/\./g,'').replace(',','.');
   else if(/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(v))n=v.replace(/,/g,'');
   else if(/^\d{1,3}(?:[.,]\d{3})+$/.test(v))n=v.replace(/[.,]/g,'');
   else if(/^\d+(?:\.\d{2})?$/.test(v))n=v;
   if(!n||Number(n)<=0||Number(n)>999999999999)return [];
   // Integers without grouping or currency can be document IDs, not amounts.
   if(!/[., $]/.test(m[0])&&!m[0].includes('$')&&v.length<5)return [];
   const [a,b='']=n.split('.');return [a.replace(/^0+(?=\d)/,'')+'.'+b.padEnd(2,'0')];
  });
 }
 const found=new Set<string>();
 for(let i=0;i<lines.length;i++){
  const m=lines[i].match(label);if(!m||m.index===undefined)continue;
  const tail=lines[i].slice(m.index+m[0].length);
  if(other.test(tail))continue;
  let v=amounts(tail);
  if(!v.length&&i+1<lines.length&&!other.test(lines[i+1])&&!label.test(lines[i+1])&&/^[\s$:=\d.,]+$/.test(lines[i+1]))v=amounts(lines[i+1]);
  if(v.length===1)found.add(v[0]);else if(v.length>1)return '';
 }
 return found.size===1?[...found][0]:'';
}
export async function readReceipt(file:File):Promise<string[]>{
 if(!file.size||file.size>20_000_000)throw new Error('Archivo vacío o superior a 20 MB.');
 let worker:Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>|undefined;
 function score(text:string){const id=parseIdentity(text);return Number(!!id.employee)+Number(!!id.dni)+Number(!!parseNet(text));}
 async function ocr(image:HTMLCanvasElement){
  const t=await import('tesseract.js');
  if(!worker)worker=await t.createWorker('spa');
  let best='',bestScore=-1,bestConfidence=-1;
  const enhanced=document.createElement('canvas');enhanced.width=image.width;enhanced.height=image.height;
  const ctx=enhanced.getContext('2d',{willReadFrequently:true});
  if(ctx){ctx.filter='grayscale(1) contrast(1.65)';ctx.drawImage(image,0,0);ctx.filter='none';}
  try{
   for(const [source,mode] of [[image,t.PSM.AUTO],[enhanced,t.PSM.SPARSE_TEXT],[enhanced,t.PSM.SINGLE_BLOCK]] as const){
    if(source===enhanced&&!ctx)continue;
    await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1',user_defined_dpi:'300'});
    const {data}=await worker.recognize(source);const s=score(data.text);
    if(s>bestScore||(s===bestScore&&data.confidence>bestConfidence)){best=data.text;bestScore=s;bestConfidence=data.confidence;}
    if(s===3&&data.confidence>=80)break;
   }
   if(!parseIdentity(best).cuil&&!parseIdentity(best).dni){
    // Locate white document on a phone screenshot and focus OCR on its upper-right header.
    const original=image.getContext('2d',{willReadFrequently:true});
    if(original){
     const w=image.width,h=image.height,pixels=original.getImageData(0,0,w,h).data;
     let top=0,bottom=h;
     const white=(y:number)=>{let count=0;for(let x=0;x<w;x+=Math.max(1,Math.floor(w/50))){const k=(y*w+x)*4;if(pixels[k]>225&&pixels[k+1]>225&&pixels[k+2]>225)count++;}return count>35;};
     for(let y=0;y<h;y+=Math.max(1,Math.floor(h/500))){if(white(y)){top=y;break;}}
     for(let y=h-1;y>top;y-=Math.max(1,Math.floor(h/500))){if(white(y)){bottom=y+1;break;}}
     if(bottom-top<h*.25){top=0;bottom=h;}
     const crop=document.createElement('canvas');const cx=crop.getContext('2d');
     if(cx){
      const dh=bottom-top;const candidates=new Set<string>();
      try{
       for(const [left,upper,right,lower] of [[.75,.105,.94,.135],[.72,.105,.98,.14],[.60,.07,1,.21],[.48,0,1,.30]]){
        const sw=Math.round(w*(right-left)),sh=Math.round(dh*(lower-upper));if(sw<1||sh<1)continue;
        crop.width=1800;crop.height=Math.max(1,Math.round(sh*1800/sw));cx.filter='grayscale(1) contrast(1.5)';cx.drawImage(image,w*left,top+dh*upper,sw,sh,0,0,crop.width,crop.height);
        await worker.setParameters({tessedit_pageseg_mode:t.PSM.SPARSE_TEXT,preserve_interword_spaces:'1',user_defined_dpi:'300'});
        const {data}=await worker.recognize(crop);
        const id=parseIdentity(data.text);
        if(id.cuil&&validCuil(id.cuil))candidates.add(id.cuil);
        if(left>=.72&&upper===.105){await worker.setParameters({tessedit_pageseg_mode:t.PSM.SINGLE_LINE,tessedit_char_whitelist:'0123456789',user_defined_dpi:'300'});try{const digits=(await worker.recognize(crop)).data.text.replace(/\D/g,'');if(validCuil(digits))candidates.add(digits);}finally{await worker.setParameters({tessedit_char_whitelist:''});}}
        if(candidates.size===1){const candidate=[...candidates][0];const combined=best+'\nCUIL: '+candidate;if(parseIdentity(combined).dni){best=combined;break;}}
       }
      }finally{crop.width=0;crop.height=0;}
     }
    }
   }
   return best;
  }finally{enhanced.width=0;enhanced.height=0;}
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
     if(score(text)<3){const base=page.getViewport({scale:1});const viewport=page.getViewport({scale:Math.min(3,2400/Math.max(base.width,base.height))});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo renderizar la página');try{await page.render({canvasContext:ctx,viewport}).promise;const recognized=await ocr(canvas);if(score(recognized)>score(text))text=recognized;}finally{canvas.width=0;canvas.height=0}}
     pages.push(text);page.cleanup();
    }return pages;
   }finally{await task.destroy()}
  }
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('Usá JPG, PNG, WebP o PDF.');
  const image=await createImageBitmap(file);const canvas=document.createElement('canvas');try{const scale=Math.min(3,3000/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo abrir la imagen');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);return [await ocr(canvas)];}finally{image.close();canvas.width=0;canvas.height=0}
 }finally{if(worker)await worker.terminate()}
}
