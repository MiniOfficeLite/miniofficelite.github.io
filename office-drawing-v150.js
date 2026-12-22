"use strict";

// Shared drawing geometry and toolbar for PDF pages, pictures and Image Room.
const officeDrawing = (() => {
  const tools = [["pen","Pen"],["brush","Brush"],["highlighter","Highlighter"],["eraser","Eraser"],
    ["line","Line"],["arrow","Arrow"],["rectangle","Rectangle"],["rounded","Rounded rectangle"],
    ["ellipse","Ellipse"],["triangle","Triangle"],["diamond","Diamond"],["pentagon","Pentagon"],
    ["hexagon","Hexagon"],["star","Star"],["lasso","Free selection (Lasso)"]];
  const open = new Set(["pen","brush","highlighter","eraser","line","arrow","lasso"]);
  const free = new Set(["pen","brush","highlighter","eraser"]);
  const ns = "http://www.w3.org/2000/svg";
  function geometry(tool, points, style) {
    const a = points[0], b = points.at(-1);
    const x = Math.min(a.x,b.x), y = Math.min(a.y,b.y);
    const w = Math.abs(b.x-a.x), h = Math.abs(b.y-a.y);
    const at = (u,v) => ({x:x+w*u,y:y+h*v});
    const polygon = (count, star=false) => Array.from({length:count},(_,i)=>{
      const angle = i*Math.PI*2/count-Math.PI/2, radius=star&&i%2?.22:.5;
      return at(.5+Math.cos(angle)*radius,.5+Math.sin(angle)*radius);
    });
    let path = points;
    if (tool === "line") path=[a,b];
    if (tool === "arrow") {
      const angle=Math.atan2(b.y-a.y,b.x-a.x), length=Math.min(22,Math.hypot(b.x-a.x,b.y-a.y)*.35);
      const head = sign => ({x:b.x-length*Math.cos(angle+sign*.5),y:b.y-length*Math.sin(angle+sign*.5)});
      path=[a,b,head(1),b,head(-1)];
    }
    if (tool === "rectangle") path=[at(0,0),at(1,0),at(1,1),at(0,1)];
    if (tool === "rounded") {
      const r=Math.min(w,h)*.18;
      path=[];
      for (const [cx,cy,start] of [[x+w-r,y+r,-90],[x+w-r,y+h-r,0],[x+r,y+h-r,90],[x+r,y+r,180]]) {
        for (let i=0;i<=8;i++) {
          const t=(start+i*90/8)*Math.PI/180;
          path.push({x:cx+r*Math.cos(t),y:cy+r*Math.sin(t)});
        }
      }
    }
    if (tool === "ellipse") path=polygon(48);
    if (tool === "triangle") path=[at(.5,0),at(1,1),at(0,1)];
    if (tool === "diamond") path=[at(.5,0),at(1,.5),at(.5,1),at(0,.5)];
    if (tool === "pentagon") path=polygon(5);
    if (tool === "hexagon") path=polygon(6);
    if (tool === "star") path=polygon(10,true);
    if(path.length===1) path=[path[0],{x:path[0].x+.01,y:path[0].y}];
    return {points:path,closed:!open.has(tool),stroke:style.stroke,
      fill:!open.has(tool)&&style.filled?style.fill:null,
      width:style.width*(tool==="brush"?2:tool==="highlighter"?3:1),opacity:tool==="highlighter"?.35:1};
  }
  function pathData(drawing, convert = p => [p.x,p.y]) {
    return drawing.points.map((p,i)=>(i?"L":"M")+convert(p).join(" ")).join(" ")+(drawing.closed?" Z":"");
  }
  function pathElement(drawing) {
    const node=document.createElementNS(ns,"path");
    const attrs={d:pathData(drawing),fill:drawing.fill||"none",stroke:drawing.stroke,"stroke-width":drawing.width,
      "stroke-linecap":"round","stroke-linejoin":"round",opacity:drawing.opacity};
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  }
  function paint(ctx,drawing) {
    ctx.save();
    ctx.globalAlpha=drawing.opacity;
    ctx.beginPath();
    drawing.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
    if(drawing.closed)ctx.closePath();
    if(drawing.fill){ctx.fillStyle=drawing.fill;ctx.fill();}
    ctx.strokeStyle=drawing.stroke;ctx.lineWidth=drawing.width;ctx.lineCap=ctx.lineJoin="round";ctx.stroke();ctx.restore();
  }
  function bounds(drawing) {
    const x=drawing.points.map(p=>p.x),y=drawing.points.map(p=>p.y),r=drawing.width/2+1;
    const left=Math.min(...x)-r,top=Math.min(...y)-r;
    return {x:left,y:top,width:Math.max(...x)+r-left,height:Math.max(...y)+r-top};
  }
  function hit(drawing,p,radius) {
    const pts=drawing.points;
    let inside=false;
    for(let i=0;i<pts.length;i++){
      const a=pts[i],b=pts[(i+1)%pts.length];
      if(i===pts.length-1&&!drawing.closed)break;
      const dx=b.x-a.x,dy=b.y-a.y;
      const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
      if(Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)<=radius+drawing.width/2)return true;
      if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }
    return Boolean(drawing.fill&&inside);
  }
  function image(drawing) {
    const box=bounds(drawing),canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.ceil(box.width*2));canvas.height=Math.max(1,Math.ceil(box.height*2));
    const ctx=canvas.getContext("2d");
    ctx.scale(canvas.width/box.width,canvas.height/box.height);ctx.translate(-box.x,-box.y);paint(ctx,drawing);
    return {box,image:{src:canvas.toDataURL("image/png"),width:box.width,height:box.height,alt:"Drawing"}};
  }
  function toolbar(button, host, onToggle) {
    const bar=document.createElement("div");bar.className="image-tools office-drawing-toolbar";bar.hidden=true;
    bar.setAttribute("role","toolbar");bar.setAttribute("aria-label","Drawing tools");
    const select=document.createElement("select");select.setAttribute("aria-label","Drawing tool");
    for(const [value,label] of tools)select.add(new Option(label,value));
    function field(label,type,value){
      const wrap=document.createElement("label"),input=document.createElement("input");
      input.type=type;if(type==="checkbox")input.checked=false;else input.value=value;
      wrap.append(label+" ",input);bar.append(wrap);return input;
    }
    bar.append(select);
    const stroke=field("Outline","color","#dd2323"),filled=field("Fill shape","checkbox"),
      fill=field("Fill color","color","#ffdf55"),width=field("Size","number","3");
    width.min=1;width.max=80;width.step=1;
    let selection;
    const finish=document.createElement("button"),copy=document.createElement("button"),clearSelection=document.createElement("button");
    for(const [control,label] of [[finish,"Finish Lasso"],[copy,"Copy Selection"],[clearSelection,"Clear Lasso"]]){
      control.type="button";control.textContent=label;control.hidden=true;bar.append(control);
    }
    finish.onclick=()=>selection?.finish();copy.onclick=()=>selection?.copy();clearSelection.onclick=()=>selection?.clear();
    const done=document.createElement("button");done.type="button";done.textContent="Done";bar.append(done);
    host.after(bar);
    let active=false;
    function update(){
      filled.disabled=open.has(select.value);fill.disabled=filled.disabled||!filled.checked;
      stroke.disabled=select.value==="eraser"||select.value==="lasso";
      const lasso=select.value==="lasso";
      if(!lasso)selection?.clear();
      finish.hidden=copy.hidden=clearSelection.hidden=!lasso;
      finish.disabled=!(selection?.canFinish());copy.disabled=!(selection?.complete());clearSelection.disabled=!selection;
    }
    function set(value,notify=true){
      if(active===value)return;
      if(!value)selection?.clear();
      active=value;bar.hidden=!active;button.setAttribute("aria-pressed",String(active));
      if(notify)onToggle(active);
    }
    button.onclick=()=>set(!active);
    done.onclick=()=>set(false);
    select.onchange=filled.onchange=update;update();
    return {set,get active(){return active;},selectLasso(actions){const old=selection;if(old&&old!==actions){selection=null;old.clear();}selection=actions;update();},releaseLasso(actions){if(selection===actions){selection=null;update();}},refreshLasso:update,enable(value){button.disabled=!value;if(!value)set(false,false);},
      style(){return {tool:select.value,stroke:stroke.value,fill:fill.value,filled:filled.checked,width:Math.min(80,Math.max(1,Number(width.value)||3))};}};
  }
  function bind(surface,container,controls,options) {
    let gesture,lasso;
    function clear(){if(gesture){gesture.preview?.remove();gesture=null;}clearLasso();}
    function clearLasso(){if(!lasso)return;lasso.preview.remove();lasso=null;controls.releaseLasso(actions);}
    function previewLayer(){
      const preview=document.createElementNS(ns,"svg"),size=options.size();
      preview.classList.add("office-drawing-preview");preview.setAttribute("viewBox","0 0 "+size.width+" "+size.height);
      container.append(preview);return preview;
    }
    function renderLasso(){
      if(!lasso)return;
      const path=document.createElementNS(ns,"path");
      const d=pathData({points:lasso.points,closed:lasso.closed});
      for(const [k,v] of Object.entries({d,fill:lasso.closed?"#80808033":"none",stroke:"#14699a","stroke-width":1.5,"stroke-dasharray":"3 4","stroke-linecap":"round"}))path.setAttribute(k,v);
      lasso.preview.replaceChildren(path);
      for(const p of lasso.points.filter((_,i)=>i===0||i===lasso.points.length-1)){
        const dot=document.createElementNS(ns,"circle");
        for(const [k,v] of Object.entries({cx:p.x,cy:p.y,r:3,fill:"#14699a",stroke:"white","stroke-width":1}))dot.setAttribute(k,v);
        lasso.preview.append(dot);
      }
      controls.refreshLasso();
    }
    function finishLasso(){if(lasso?.points.length>=3){lasso.closed=true;renderLasso();options.status?.("Lasso selected. Choose Copy Selection.");}}
    const actions={
      canFinish:()=>Boolean(lasso&&lasso.points.length>=3&&!lasso.closed),complete:()=>Boolean(lasso?.closed),
      clear:clearLasso,finish:finishLasso,copy:async()=>{
        if(!lasso?.closed)return;
        try{await copyImage(options.copyLasso(lasso.points));documentCopyIsCurrent=sheetCopyIsCurrent=false;options.status?.("Lasso selection copied.");}
        catch(error){options.status?.(error.message||"Could not copy the lasso selection.");}
      }
    };
    function point(event){
      const rect=surface.getBoundingClientRect(),size=options.size();
      return {x:Math.max(0,Math.min(size.width,(event.clientX-rect.left)*size.width/rect.width)),
        y:Math.max(0,Math.min(size.height,(event.clientY-rect.top)*size.height/rect.height))};
    }
    function update(event){
      if(!gesture||event.pointerId!==gesture.id)return;
      const p=point(event),last=gesture.points.at(-1),style=gesture.style;
      if(free.has(style.tool)){
        if(gesture.points.length<3000&&Math.hypot(p.x-last.x,p.y-last.y)>.35)gesture.points.push(p);
      }else gesture.points=[gesture.points[0],p];
      if(style.tool==="eraser"){
        const length=Math.hypot(p.x-last.x,p.y-last.y),steps=Math.max(1,Math.ceil(length/Math.max(2,style.width/2)));
        for(let i=0;i<=steps;i++){
          const q={x:last.x+(p.x-last.x)*i/steps,y:last.y+(p.y-last.y)*i/steps};
          for(const item of options.items())if(hit(options.drawing(item),q,style.width*1.5))gesture.erased.add(item);
        }
        const circle=document.createElementNS(ns,"circle");
        for(const [k,v] of Object.entries({cx:p.x,cy:p.y,r:style.width*1.5,fill:"none",stroke:"#555","stroke-width":1}))circle.setAttribute(k,v);
        gesture.preview.replaceChildren(circle);
      }else{
        gesture.drawing=geometry(style.tool,gesture.points,style);
        gesture.preview.replaceChildren(pathElement(gesture.drawing));
      }
    }
    surface.addEventListener("pointerdown",event=>{
      if(!controls.active||!options.enabled()||event.button!==0||!event.isPrimary)return;
      event.preventDefault();event.stopImmediatePropagation();
      const style=controls.style(),p=point(event);
      if(style.tool==="lasso"){
        if(lasso?.closed)clearLasso();
        if(!lasso){lasso={points:[p],preview:previewLayer(),closed:false};controls.selectLasso(actions);}
        else lasso.points.push(p);
        gesture={id:event.pointerId,style,lasso:true,start:p,moved:false};
        surface.setPointerCapture(event.pointerId);renderLasso();return;
      }
      const preview=previewLayer();
      gesture={id:event.pointerId,style,points:[p],preview,erased:new Set()};
      surface.setPointerCapture(event.pointerId);update(event);
    },true);
    surface.addEventListener("pointermove",event=>{
      if(!gesture||event.pointerId!==gesture.id)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(gesture.lasso){
        const p=point(event),last=lasso.points.at(-1);
        if(Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)>3)gesture.moved=true;
        if(gesture.moved&&lasso.points.length<3000&&Math.hypot(p.x-last.x,p.y-last.y)>2)lasso.points.push(p);
        renderLasso();return;
      }
      update(event);
    },true);
    surface.addEventListener("pointerup",event=>{
      if(!gesture||event.pointerId!==gesture.id)return;
      event.preventDefault();event.stopImmediatePropagation();
      if(gesture.lasso){
        const moved=gesture.moved;gesture=null;
        if(moved)finishLasso();
        else if(lasso.points.length>3&&Math.hypot(lasso.points[0].x-lasso.points.at(-1).x,lasso.points[0].y-lasso.points.at(-1).y)<9)finishLasso();
        else renderLasso();
        return;
      }
      update(event);
      const {drawing,erased,style}=gesture;clear();
      if(style.tool==="eraser"){if(erased.size)options.erase(erased);}else if(drawing)options.add(drawing);
    },true);
    surface.addEventListener("pointercancel",()=>{if(gesture)clear();},true);
    surface.addEventListener("lostpointercapture",()=>{if(gesture)clear();},true);
    for(const name of ["click","dblclick"])surface.addEventListener(name,event=>{
      if(controls.active){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    return {clear};
  }
  function selectionBounds(points){
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,width:Math.max(1,Math.max(...xs)-x),height:Math.max(1,Math.max(...ys)-y)};
  }
  function clippedImage(source,points,sourceBox={x:0,y:0,width:source.width,height:source.height}){
    const box=selectionBounds(points),sx=source.width/sourceBox.width,sy=source.height/sourceBox.height;
    const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.ceil(box.width*sx));canvas.height=Math.max(1,Math.ceil(box.height*sy));
    const ctx=canvas.getContext("2d");ctx.scale(sx,sy);ctx.translate(-box.x,-box.y);
    ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.clip("evenodd");
    ctx.drawImage(source,sourceBox.x,sourceBox.y,sourceBox.width,sourceBox.height);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not copy selection.")),"image/png"));
  }
  async function pasteImages(callback) {
    const files=[];
    for(const item of await navigator.clipboard.read()){
      const type=item.types.find(type=>type.startsWith("image/"));
      if(type)files.push(new File([await item.getType(type)],"Clipboard image."+type.split("/")[1],{type}));
    }
    if(!files.length)throw new Error("The clipboard has no image.");
    await callback(files);
  }
  function copyImage(png){return navigator.clipboard.write([new ClipboardItem({"image/png":Promise.resolve(png)})]);}
  return {toolbar,bind,pathElement,pathData,paint,bounds,image,pasteImages,copyImage,clippedImage,selectionBounds};
})();
