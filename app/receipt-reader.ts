import {parseIdentity,validCuil} from './receipt-identity';
import {parsePeriod as parsePeriodLoose} from './receipt-auto';
export function parseNet(text:string):string {
 const verified=text.match(/^NETO VERIFICADO: (\d+\.\d{2})$/m);if(verified)return verified[1];
 if(/^NETO CANDIDATOS: /m.test(text))return '';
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
function score(text:string){const id=parseIdentity(text);return Number(!!id.employee)+Number(!!id.dni)+Number(!!parseNet(text))+Number(!!parsePeriodLoose(text));}
export async function readReceipt(file:File):Promise<string[]>{
 if(!file.size||file.size>20_000_000)throw new Error('Archivo vacío o superior a 20 MB.');
 let worker:Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>|undefined;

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
     if(score(text)<3){const base=page.getViewport({scale:1});const viewport=page.getViewport({scale:Math.min(3,2400/Math.max(base.width,base.height))});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se pudo renderizar la página');try{await page.render({canvasContext:ctx,viewport}).promise;const recognized=await ocr(canvas);if(score(recognized)>score(text))text='[OCR]\n'+recognized;}finally{canvas.width=0;canvas.height=0}}
     pages.push(text);page.cleanup();
    }return pages;
   }finally{await task.destroy()}
  }
  if(!/^image\//.test(file.type)&&!/\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name))throw new Error('Usá una foto, captura o PDF.');
  let image:ImageBitmap;
  try{image=await createImageBitmap(file);}catch{throw new Error(/heic|heif/i.test(file.type+file.name)?'Este navegador no abre fotos HEIC del iPhone. Mandala como captura de pantalla o en JPG.':'No se pudo abrir la imagen.');}
  try{return [await readScreenshot(image)];}finally{image.close();}
 }finally{if(worker)await worker.terminate()}

 // Capturas de celular: el recibo ocupa una parte chica de la imagen y las letras miden pocos píxeles.
 // Se recorta el papel blanco, se agranda ~3 veces y se lee varias veces; el neto y el mes se toman por mayoría.
 async function readScreenshot(image:ImageBitmap):Promise<string>{
  const t=await import('tesseract.js');
  if(!worker)worker=await t.createWorker('spa');
  const base=document.createElement('canvas');base.width=image.width;base.height=image.height;
  const bctx=base.getContext('2d',{willReadFrequently:true});if(!bctx)throw new Error('No se pudo abrir la imagen');
  bctx.fillStyle='#fff';bctx.fillRect(0,0,base.width,base.height);bctx.drawImage(image,0,0);
  const paper=findPaper(bctx,base.width,base.height);
  const texts:string[]=[];
  try{
   type PassMode=typeof t.PSM[keyof typeof t.PSM];const runs2:[number,PassMode,boolean][]=[];
   if(paper){const target=Math.min(6,Math.max(1,1700/paper.w)),big=Math.min(6,Math.max(1,2200/paper.w));runs2.push([target,t.PSM.SINGLE_BLOCK,false],[big,t.PSM.SINGLE_BLOCK,true],[target,t.PSM.AUTO,true]);}
   for(const [factor,mode,invert] of runs2){
    const c=document.createElement('canvas');c.width=Math.round(paper!.w*factor);c.height=Math.round(paper!.h*factor);
    const cx=c.getContext('2d');if(!cx)continue;cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.filter='grayscale(1)';
    cx.drawImage(base,paper!.x,paper!.y,paper!.w,paper!.h,0,0,c.width,c.height);
    if(invert)invertDarkRows(cx,c.width,c.height);
    try{await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1',user_defined_dpi:'300'});texts.push((await worker.recognize(c)).data.text);}finally{c.width=0;c.height=0;}
    if(texts.length>=2&&agree(texts))break;
   }
   // Imagen sin papel claro, o lectura pobre: el método anterior sobre la imagen completa.
   if(!texts.length||!texts.some(x=>score(x)>=2)){
    const scale=Math.min(3,3000/Math.max(image.width,image.height));const full=document.createElement('canvas');full.width=Math.max(1,Math.round(image.width*scale));full.height=Math.max(1,Math.round(image.height*scale));
    const fx=full.getContext('2d');if(fx){fx.fillStyle='#fff';fx.fillRect(0,0,full.width,full.height);fx.drawImage(image,0,0,full.width,full.height);try{texts.push(await ocr(full));}finally{full.width=0;full.height=0;}}
   }
  }finally{base.width=0;base.height=0;}
  return '[OCR]\n'+combine(texts);
 }
}

// Rectángulo del papel (zona clara más grande) en una captura; null si la imagen ya es casi toda papel o no hay papel.
function findPaper(ctx:CanvasRenderingContext2D,w:number,h:number){
 const data=ctx.getImageData(0,0,w,h).data;
 const light=(x:number,y:number)=>{const k=(y*w+x)*4;return data[k]>215&&data[k+1]>215&&data[k+2]>215;};
 const stepX=Math.max(1,Math.floor(w/200)),stepY=Math.max(1,Math.floor(h/400));
 const rowOk:boolean[]=[];for(let y=0;y<h;y++){let n=0,m=0;for(let x=0;x<w;x+=stepX){m++;if(light(x,y))n++;}rowOk[y]=n/m>0.55;}
 // tramo vertical más largo de filas claras (tolera renglones oscuros como las barras de "NETO")
 let best=[0,0],start=-1,gap=0;
 for(let y=0;y<=h;y++){if(y<h&&rowOk[y]){if(start<0)start=y;gap=0;}else if(start>=0){gap++;if(gap>Math.max(25,h*0.03)||y===h){const end=y-gap;if(end-start>best[1]-best[0])best=[start,end];start=-1;gap=0;}}}
 const [top,bottom]=best;if(bottom-top<h*0.15)return null;
 let left=w,right=0;for(let x=0;x<w;x+=1){let n=0,m=0;for(let y=top;y<bottom;y+=stepY){m++;if(light(x,y))n++;}if(n/m>0.5){if(x<left)left=x;right=x;}}
 if(right-left<w*0.3)return null;
 const box={x:left,y:top,w:right-left+1,h:bottom-top+1};
 return box.w*box.h>w*h*0.9&&box.w>1600?null:box;
}

// Texto blanco sobre barras oscuras ("SUELDO NETO", "TOTAL A COBRAR"): se invierten esas franjas para leerlas mejor.
function invertDarkRows(ctx:CanvasRenderingContext2D,w:number,h:number){
 const img=ctx.getImageData(0,0,w,h),d=img.data;
 for(let y=0;y<h;y++){let sum=0;for(let x=0;x<w;x+=4)sum+=d[(y*w+x)*4];if(sum/Math.ceil(w/4)<110)for(let x=0;x<w;x++){const k=(y*w+x)*4;d[k]=255-d[k];d[k+1]=255-d[k+1];d[k+2]=255-d[k+2];}}
 ctx.putImageData(img,0,0);
}
const netOf=(t:string)=>parseNet(t.replace(/^NETO (VERIFICADO|CANDIDATOS): .*$/m,''));
const periodOf=(t:string)=>parsePeriodLoose(t);
// Dos lecturas coinciden en el neto y en el mes: no hace falta seguir.
function agree(texts:string[]){
 const nets=texts.map(netOf).filter(Boolean),periods=texts.map(periodOf).filter(Boolean);
 return nets.length>=2&&new Set(nets).size===1&&(periods.length===0||new Set(periods).size===1)&&periods.length>=1;
}
// Une varias lecturas: el texto más completo y, arriba, el neto y el mes en los que coinciden la mayoría.
function combine(texts:string[]){
 if(!texts.length)return '';
 const best=[...texts].sort((a,b)=>score(b)-score(a))[0];
 const vote=(values:string[])=>{const c=new Map<string,number>();values.filter(Boolean).forEach(v=>c.set(v,(c.get(v)||0)+1));const top=[...c].sort((a,b)=>b[1]-a[1]);if(!top.length)return '';if(top.length>1&&top[0][1]===top[1][1])return '';return top[0][1]>=Math.min(2,values.filter(Boolean).length)?top[0][0]:'';};
 const net=vote(texts.map(netOf)),period=vote(texts.map(periodOf));
 const nets=[...new Set(texts.map(netOf).filter(Boolean))];
 // Con una sola lectura o con lecturas distintas el neto queda como duda: se muestran las opciones para elegir con un toque.
 const sure=net&&nets.length===1&&texts.map(netOf).filter(Boolean).length>=2;
 const header=[sure?'NETO VERIFICADO: '+net:nets.length?'NETO CANDIDATOS: '+nets.join('|'):'',period?'PERIODO VERIFICADO: '+period:''].filter(Boolean).join('\n');
 return header?header+'\n'+best:best;
}

