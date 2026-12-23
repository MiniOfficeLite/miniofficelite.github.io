"use strict";

// Shared drawing geometry and toolbar for PDF pages, pictures and Image Room.
const officeDrawing = (() => {
  const tools = [["select","Select / Resize / Rotate"],["text","Text Editor"],["pen","Pen"],["brush","Brush"],["highlighter","Highlighter"],["eraser","Eraser"],
    ["line","Line"],["arrow","Arrow"],["rectangle","Rectangle"],["table","Table grid"],["rounded","Rounded rectangle"],
    ["ellipse","Ellipse"],["triangle","Triangle"],["diamond","Diamond"],["pentagon","Pentagon"],
    ["hexagon","Hexagon"],["star","Star"],["lasso","Free selection (Lasso)"]];
  const open = new Set(["pen","brush","highlighter","eraser","line","arrow","lasso","select","text"]);
  const free = new Set(["pen","brush","highlighter","eraser"]);
  const ns = "http://www.w3.org/2000/svg";
  function textFont(text) {return (text.italic?"italic ":"")+(text.bold?"bold ":"")+text.size+"px Arial, sans-serif";}
  function textDrawing(style,origin) {
    const value=style.text.replace(/\r\n?/g,"\n").slice(0,3000);
    const size=style.fontSize,padding=size*.18,lineHeight=size*1.25;
    const text={value,size,bold:style.bold,italic:style.italic,padding,lineHeight};
    const lines=value.split("\n"),measure=document.createElement("canvas").getContext("2d");
    measure.font=textFont(text);
    text.width=Math.max(size*.6,...lines.map(line=>measure.measureText(line).width))+2*padding;
    text.height=lines.length*lineHeight+2*padding;
    const frame={cx:origin.x+text.width/2,cy:origin.y+text.height/2,width:text.width,height:text.height,angle:0};
    const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>fromFrame(frame,x*frame.width/2,y*frame.height/2));
    return {points,frame,text,stroke:style.stroke,fill:null,width:1,opacity:1,closed:true};
  }
  function textElement(drawing){
    const t=drawing.text,frame=drawingFrame(drawing);
    const group=svgElement("g",{transform:"translate("+frame.cx+" "+frame.cy+") rotate("+frame.angle*180/Math.PI+") scale("+frame.width/t.width+" "+frame.height/t.height+") translate("+(-t.width/2)+" "+(-t.height/2)+")"});
    t.value.split("\n").forEach((line,index)=>{
      const node=svgElement("text",{x:t.padding,y:t.padding+t.size+index*t.lineHeight,fill:drawing.stroke,
        "font-family":"Arial, sans-serif","font-size":t.size,"font-weight":t.bold?"bold":"normal","font-style":t.italic?"italic":"normal","xml:space":"preserve"});
      node.textContent=line;group.append(node);
    });
    return group;
  }
  function paintText(ctx,drawing){
    const t=drawing.text,frame=drawingFrame(drawing);
    ctx.save();ctx.translate(frame.cx,frame.cy);ctx.rotate(frame.angle);
    ctx.scale(frame.width/t.width,frame.height/t.height);ctx.translate(-t.width/2,-t.height/2);
    ctx.font=textFont(t);ctx.fillStyle=drawing.stroke;ctx.textBaseline="alphabetic";
    t.value.split("\n").forEach((line,index)=>ctx.fillText(line,t.padding,t.padding+t.size+index*t.lineHeight));
    ctx.restore();
  }
  function geometry(tool, points, style) {
    const a = points[0], b = points.at(-1);
    const x = Math.min(a.x,b.x), y = Math.min(a.y,b.y);
    const w = Math.abs(b.x-a.x), h = Math.abs(b.y-a.y);
    const at = (u,v) => ({x:x+w*u,y:y+h*v});
    if(tool==="text"){
      const drawing=textDrawing(style,{x,y});
      if(w>8&&h>8)return transformDrawing(drawing,drawing.frame,{cx:x+w/2,cy:y+h/2,width:w,height:h,angle:0});
      return drawing;
    }
    const polygon = (count, star=false) => Array.from({length:count},(_,i)=>{
      const angle = i*Math.PI*2/count-Math.PI/2, radius=star&&i%2?.22:.5;
      return at(.5+Math.cos(angle)*radius,.5+Math.sin(angle)*radius);
    });
    let path = points,lines;
    if (tool === "line") path=[a,b];
    if (tool === "arrow") {
      const angle=Math.atan2(b.y-a.y,b.x-a.x), length=Math.min(22,Math.hypot(b.x-a.x,b.y-a.y)*.35);
      const head = sign => ({x:b.x-length*Math.cos(angle+sign*.5),y:b.y-length*Math.sin(angle+sign*.5)});
      path=[a,b,head(1),b,head(-1)];
    }
    if (tool === "rectangle"||tool==="table") path=[at(0,0),at(1,0),at(1,1),at(0,1)];
    if(tool==="table"){
      lines=[];
      for(let i=1;i<style.rows;i++)lines.push([at(0,i/style.rows),at(1,i/style.rows)]);
      for(let i=1;i<style.columns;i++)lines.push([at(i/style.columns,0),at(i/style.columns,1)]);
    }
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
    return {points:path,...(lines?{lines}:{}),closed:!open.has(tool),stroke:style.stroke,
      fill:!open.has(tool)&&style.filled?style.fill:null,
      width:style.width*(tool==="brush"?2:tool==="highlighter"?3:1),opacity:tool==="highlighter"?.35:1};
  }
  function pathData(drawing, convert = p => [p.x,p.y]) {
    const path=points=>points.map((p,i)=>(i?"L":"M")+convert(p).join(" ")).join(" ");
    return path(drawing.points)+(drawing.closed?" Z":"")+(drawing.lines?.map(line=>" "+path(line)).join("")||"");
  }
  function pathElement(drawing) {
    if(drawing.text)return textElement(drawing);
    const node=document.createElementNS(ns,"path");
    const attrs={d:pathData(drawing),fill:drawing.fill||"none",stroke:drawing.stroke,"stroke-width":drawing.width,
      "stroke-linecap":"round","stroke-linejoin":"round",opacity:drawing.opacity};
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  }
  function paint(ctx,drawing) {
    if(drawing.text){paintText(ctx,drawing);return;}
    ctx.save();
    ctx.globalAlpha=drawing.opacity;
    ctx.beginPath();
    drawing.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
    if(drawing.closed)ctx.closePath();
    if(drawing.fill){ctx.fillStyle=drawing.fill;ctx.fill();}
    for(const line of drawing.lines||[]){ctx.moveTo(line[0].x,line[0].y);for(const p of line.slice(1))ctx.lineTo(p.x,p.y);}
    ctx.strokeStyle=drawing.stroke;ctx.lineWidth=drawing.width;ctx.lineCap=ctx.lineJoin="round";ctx.stroke();ctx.restore();
  }
  function bounds(drawing) {
    const x=drawing.points.map(p=>p.x),y=drawing.points.map(p=>p.y),r=drawing.width/2+1;
    const left=Math.min(...x)-r,top=Math.min(...y)-r;
    return {x:left,y:top,width:Math.max(...x)+r-left,height:Math.max(...y)+r-top};
  }
  function hit(drawing,p,radius) {
    if(drawing.text)return inFrame(drawingFrame(drawing),p,radius);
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
    if(drawing.lines?.some(points=>hit({...drawing,points,lines:null,closed:false,fill:null},p,radius)))return true;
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
    select.value="pen";
    function field(label,type,value){
      const wrap=document.createElement("label"),input=document.createElement("input");
      input.type=type;if(type==="checkbox")input.checked=false;else input.value=value;
      wrap.append(label+" ",input);bar.append(wrap);return input;
    }
    bar.append(select);
    const stroke=field("Outline","color","#dd2323"),filled=field("Fill shape","checkbox"),
      fill=field("Fill color","color","#ffdf55"),width=field("Size","number","3");
    width.min=1;width.max=80;width.step=1;
    const rows=field("Rows","number","3"),columns=field("Columns","number","3");
    for(const input of [rows,columns]){input.min=1;input.max=20;input.step=1;}
    let selection,frameSelection,textAction,previousTool="pen",strokeSize=3,textSize=32;
    const textLabel=document.createElement("label"),textInput=document.createElement("textarea");
    textInput.rows=2;textInput.maxLength=3000;textInput.placeholder="Type text, then click the page";textInput.setAttribute("aria-label","Drawing text");
    textLabel.append("Text ",textInput);bar.append(textLabel);
    const bold=document.createElement("button"),italic=document.createElement("button"),editText=document.createElement("button"),applyText=document.createElement("button");
    for(const [control,label] of [[bold,"Bold"],[italic,"Italic"],[editText,"Edit Text"],[applyText,"Apply Text"]]){control.type="button";control.textContent=label;bar.append(control);}
    bold.setAttribute("aria-pressed","false");italic.setAttribute("aria-pressed","false");
    for(const button of [bold,italic])button.onclick=()=>button.setAttribute("aria-pressed",String(button.getAttribute("aria-pressed")!=="true"));
    const finish=document.createElement("button"),copy=document.createElement("button"),clearSelection=document.createElement("button");
    for(const [control,label] of [[finish,"Finish Lasso"],[copy,"Copy Selection"],[clearSelection,"Clear Lasso"]]){
      control.type="button";control.textContent=label;control.hidden=true;bar.append(control);
    }
    finish.onclick=()=>selection?.finish();copy.onclick=()=>frameSelection?frameSelection.copy():selection?.copy();clearSelection.onclick=()=>frameSelection?frameSelection.clear():selection?.clear();
    const done=document.createElement("button");done.type="button";done.textContent="Done";bar.append(done);
    host.after(bar);
    let active=false;
    function switchTool(value){
      if(previousTool===value)return;
      if(previousTool==="text")textSize=Number(width.value)||32;else strokeSize=Number(width.value)||3;
      previousTool=value;width.value=value==="text"?textSize:strokeSize;
    }
    function style(){return {tool:select.value,stroke:stroke.value,fill:fill.value,filled:filled.checked,width:Math.min(80,Math.max(1,Number(width.value)||3)),rows:Math.min(20,Math.max(1,Math.round(Number(rows.value)||3))),columns:Math.min(20,Math.max(1,Math.round(Number(columns.value)||3))),text:textInput.value,fontSize:Math.min(200,Math.max(6,Number(width.value)||32)),bold:bold.getAttribute("aria-pressed")==="true",italic:italic.getAttribute("aria-pressed")==="true"};}
    editText.onclick=()=>frameSelection?.editText?.();
    applyText.onclick=()=>{if(!textAction||!textInput.value.trim())return;const action=textAction;textAction=null;update();action(style());};
    textInput.oninput=()=>{applyText.disabled=!textAction||!textInput.value.trim();};
    textInput.addEventListener("keydown",event=>{if((event.ctrlKey||event.metaKey)&&event.key==="Enter"&&textAction){event.preventDefault();applyText.click();}});
    function update(){
      const texting=select.value==="text";
      textLabel.hidden=bold.hidden=italic.hidden=!texting;
      editText.hidden=!frameSelection?.textDrawing?.();
      applyText.hidden=!texting||!textAction;applyText.disabled=!textAction||!textInput.value.trim();
      width.min=texting?6:1;width.max=texting?200:80;
      width.closest("label").firstChild.textContent=texting?"Font size ":"Size ";
      stroke.closest("label").firstChild.textContent=texting?"Text color ":"Outline ";
      filled.closest("label").hidden=fill.closest("label").hidden=texting;
      filled.disabled=open.has(select.value);fill.disabled=filled.disabled||!filled.checked;
      stroke.disabled=["eraser","lasso","select"].includes(select.value);
      width.disabled=select.value==="select";
      rows.closest("label").hidden=columns.closest("label").hidden=select.value!=="table";
      const lasso=select.value==="lasso";
      if(!lasso)selection?.clear();
      finish.hidden=!lasso;copy.hidden=clearSelection.hidden=false;
      clearSelection.textContent=lasso?"Clear Lasso":"Deselect";
      finish.disabled=!(selection?.canFinish());copy.disabled=!frameSelection&&!(selection?.complete());clearSelection.disabled=!selection&&!frameSelection;
    }
    function set(value,notify=true){
      if(active===value)return;
      if(!value){textAction=null;selection?.clear();frameSelection?.clear();}
      active=value;bar.hidden=!active;button.setAttribute("aria-pressed",String(active));
      if(notify)onToggle(active);
    }
    button.onclick=()=>set(!active);
    done.onclick=()=>set(false);
    select.onchange=()=>{textAction=null;frameSelection?.clear();switchTool(select.value);update();if(select.value==="text")textInput.focus();};filled.onchange=update;update();
    return {set,get active(){return active;},selectLasso(actions){const old=selection;if(old&&old!==actions){selection=null;old.clear();}selection=actions;update();},releaseLasso(actions){if(selection===actions){selection=null;update();}},refreshLasso:update,claimFrame(actions){if(frameSelection!==actions){const old=frameSelection;frameSelection=actions;old?.clear();update();}},releaseFrame(actions){if(frameSelection===actions){frameSelection=null;textAction=null;update();}},enable(value){button.disabled=!value;if(!value)set(false,false);},
      style,beginText(action,drawing=null){
        select.value="text";switchTool("text");textAction=action;
        if(drawing?.text){textInput.value=drawing.text.value;width.value=drawing.text.size;stroke.value=drawing.stroke;bold.setAttribute("aria-pressed",String(drawing.text.bold));italic.setAttribute("aria-pressed",String(drawing.text.italic));}
        update();textInput.focus({preventScroll:true});if(drawing)textInput.select();
      },cancelTextAction(){if(textAction){textAction=null;update();}}};
  }
  // The oriented frame is carried with each drawing. Rotating and resizing
  // always operate in that frame's coordinates, including after another edit.
  function drawingFrame(drawing) {
    if(drawing.frame)return drawing.frame;
    const box=bounds(drawing);
    return {cx:box.x+box.width/2,cy:box.y+box.height/2,width:box.width,height:box.height,angle:0};
  }
  function rotate(x,y,angle) {const c=Math.cos(angle),s=Math.sin(angle);return {x:x*c-y*s,y:x*s+y*c};}
  function fromFrame(frame,x,y) {
    const v=rotate(x,y,frame.angle);
    return {x:frame.cx+v.x,y:frame.cy+v.y};
  }
  function toFrame(frame,p) {return rotate(p.x-frame.cx,p.y-frame.cy,-frame.angle);}
  function transformDrawing(drawing,original,next) {
    const transform=p=>{
      const local=toFrame(original,p);
      return fromFrame(next,local.x*next.width/original.width,local.y*next.height/original.height);
    };
    return {...drawing,points:drawing.points.map(transform),...(drawing.lines?{lines:drawing.lines.map(line=>line.map(transform))}:{}),frame:next};
  }
  function fitFrame(frame,size) {
    const c=Math.abs(Math.cos(frame.angle)),s=Math.abs(Math.sin(frame.angle));
    const halfW=(frame.width*c+frame.height*s)/2,halfH=(frame.width*s+frame.height*c)/2;
    return {...frame,cx:halfW*2<=size.width?Math.max(halfW,Math.min(size.width-halfW,frame.cx)):Math.max(0,Math.min(size.width,frame.cx)),
      cy:halfH*2<=size.height?Math.max(halfH,Math.min(size.height-halfH,frame.cy)):Math.max(0,Math.min(size.height,frame.cy))};
  }
  function adjustedFrame(frame,handle,start,p,size,shift,minimum) {
    let next={...frame};
    if(handle==="move"){next.cx+=p.x-start.x;next.cy+=p.y-start.y;}
    else if(handle==="rotate"){
      next.angle=frame.angle+Math.atan2(p.y-frame.cy,p.x-frame.cx)-Math.atan2(start.y-frame.cy,start.x-frame.cx);
      if(shift)next.angle=Math.round(next.angle/(Math.PI/12))*(Math.PI/12);
    }else{
      const a=toFrame(frame,start),b=toFrame(frame,p),dx=b.x-a.x,dy=b.y-a.y;
      let left=-frame.width/2,right=frame.width/2,top=-frame.height/2,bottom=frame.height/2;
      if(handle.includes("w"))left=Math.min(right-minimum,left+dx);
      if(handle.includes("e"))right=Math.max(left+minimum,right+dx);
      if(handle.includes("n"))top=Math.min(bottom-minimum,top+dy);
      if(handle.includes("s"))bottom=Math.max(top+minimum,bottom+dy);
      if(shift&&handle.length===2){
        const factor=Math.max((right-left)/frame.width,(bottom-top)/frame.height);
        if(handle.includes("w"))left=right-frame.width*factor;else right=left+frame.width*factor;
        if(handle.includes("n"))top=bottom-frame.height*factor;else bottom=top+frame.height*factor;
      }
      const center=fromFrame(frame,(left+right)/2,(top+bottom)/2);
      next={cx:center.x,cy:center.y,width:right-left,height:bottom-top,angle:frame.angle};
    }
    return fitFrame(next,size);
  }
  const resizeHandles=[["nw",-1,-1],["n",0,-1],["ne",1,-1],["e",1,0],["se",1,1],["s",0,1],["sw",-1,1],["w",-1,0]];
  function frameHandles(frame,unit,size) {
    const handles=resizeHandles.map(([name,x,y])=>({name,...fromFrame(frame,x*frame.width/2,y*frame.height/2)}));
    const top=fromFrame(frame,0,-frame.height/2-26*unit);
    const bottom=fromFrame(frame,0,frame.height/2+26*unit);
    const room=p=>p.x>=7*unit&&p.y>=7*unit&&p.x<=size.width-7*unit&&p.y<=size.height-7*unit;
    const useBottom=!room(top)&&room(bottom);
    const edge=fromFrame(frame,0,(useBottom?1:-1)*frame.height/2);
    const point=useBottom?bottom:top;
    handles.push({name:"rotate",x:Math.max(5*unit,Math.min(size.width-5*unit,point.x)),
      y:Math.max(5*unit,Math.min(size.height-5*unit,point.y)),edge});
    return handles;
  }
  function svgElement(name,attributes){
    const element=document.createElementNS(ns,name);
    for(const [key,value] of Object.entries(attributes))element.setAttribute(key,value);
    return element;
  }
  function paintFrame(layer,frame,unit,size,preview) {
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>fromFrame(frame,x*frame.width/2,y*frame.height/2));
    const border=svgElement("polygon",{points:corners.map(p=>p.x+","+p.y).join(" "),fill:"none",stroke:"#14699a",
      "stroke-width":1.5*unit,"stroke-dasharray":(3*unit)+" "+(3*unit)});
    border.classList.add("office-drawing-selection-border");
    layer.replaceChildren(...(preview?[pathElement(preview)]:[]),border);
    for(const handle of frameHandles(frame,unit,size)){
      const {name,x,y,edge}=handle;
      let marker;
      if(name==="rotate"){
        layer.append(svgElement("line",{x1:edge.x,y1:edge.y,x2:x,y2:y,stroke:"#14699a","stroke-width":1.2*unit}));
        marker=svgElement("circle",{cx:x,cy:y,r:6*unit,fill:"white",stroke:"#14699a","stroke-width":1.5*unit});
      }else marker=svgElement("rect",{x:x-4.5*unit,y:y-4.5*unit,width:9*unit,height:9*unit,rx:1.2*unit,fill:"white",stroke:"#14699a","stroke-width":1.4*unit});
      marker.setAttribute("data-drawing-handle",name);
      layer.append(marker);
    }
  }
  function inFrame(frame,p,padding=0) {
    const local=toFrame(frame,p);
    return Math.abs(local.x)<=frame.width/2+padding&&Math.abs(local.y)<=frame.height/2+padding;
  }
  function bind(surface,container,controls,options) {
    let gesture,lasso,selected,selectionLayer,selectionEpoch=0;
    const frameActions={clear:clearFrame,textDrawing:()=>selected&&options.drawing(selected).text,editText:()=>editSelectedText(),copy:async()=>{
      if(!selected)return;
      try{await copyImage(fetch(image(options.drawing(selected)).image.src).then(response=>response.blob()));documentCopyIsCurrent=sheetCopyIsCurrent=false;options.status?.("Selected drawing copied.");}
      catch(error){options.status?.(error.message||"Could not copy the selected drawing.");}
    }};
    function clearGesture(){if(gesture){gesture.preview?.remove();if(gesture.transform)options.preview?.(null);gesture=null;}}
    function clearFrame(){
      selectionEpoch++;
      if(gesture?.transform)clearGesture();
      selected=null;selectionLayer?.remove();selectionLayer=null;controls.releaseFrame(frameActions);
      surface.style.removeProperty("cursor");
    }
    function clear(){clearGesture();clearLasso();clearFrame();controls.cancelTextAction();}
    function refresh(){
      if(selected&&!options.items().includes(selected))clearFrame();
      else if(selected&&!gesture)drawSelected();
    }
    function unit(){const rect=surface.getBoundingClientRect();return options.size().width/Math.max(1,rect.width);}
    function drawSelected(frame=drawingFrame(options.drawing(selected)),preview=null){
      if(!selectionLayer)return;
      selectionLayer.setAttribute("viewBox","0 0 "+options.size().width+" "+options.size().height);
      paintFrame(selectionLayer,frame,unit(),options.size(),preview);
    }
    function selectItem(item){
      if(!item||!controls.active)return;
      clearFrame();clearLasso();selected=item;
      controls.claimFrame(frameActions);
      selectionLayer=previewLayer();selectionLayer.classList.add("office-drawing-frame");
      drawSelected();
      options.status?.(options.drawing(item).text?"Text selected. Choose Edit Text to change the words or use the handles to resize and rotate.":"Drawing selected. Drag to move, resize at a corner or side, or rotate at the round handle. Click outside to finish.");
    }
    function itemAt(p){
      return options.items().slice().reverse().find(item=>inFrame(drawingFrame(options.drawing(item)),p,unit()*3));
    }
    function selectedHandle(p){
      if(!selected)return null;
      const frame=drawingFrame(options.drawing(selected)),scale=unit();
      const handle=frameHandles(frame,scale,options.size()).find(h=>Math.hypot(p.x-h.x,p.y-h.y)<=9*scale);
      return handle?.name||(inFrame(frame,p,scale*2)?"move":null);
    }
    function beginTransform(event,p,handle){
      const original=options.drawing(selected);
      gesture={id:event.pointerId,transform:true,item:selected,original,frame:drawingFrame(original),handle,start:p,moved:false};
      surface.setPointerCapture(event.pointerId);
    }
    function moveTransform(event){
      const p=point(event);
      if(!gesture.moved&&Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)<unit()*2)return;
      gesture.moved=true;
      const next=adjustedFrame(gesture.frame,gesture.handle,gesture.start,p,options.size(),event.shiftKey,Math.max(2,unit()*5));
      gesture.replacement=transformDrawing(gesture.original,gesture.frame,next);
      const rendered=options.preview?.(gesture.item,gesture.replacement);
      drawSelected(next,rendered?null:gesture.replacement);
    }
    async function place(drawing){
      if(drawing.text){
        const frame=drawing.frame,size=options.size(),scale=Math.min(1,size.width/frame.width,size.height/frame.height);
        drawing=transformDrawing(drawing,frame,fitFrame({...frame,width:frame.width*scale,height:frame.height*scale},size));
      }
      const epoch=selectionEpoch;
      await options.add(drawing);
      if(epoch!==selectionEpoch||!controls.active)return;
      const item=options.items().find(item=>options.drawing(item)===drawing);
      if(item)selectItem(item);
    }
    async function applyTransform(event){
      moveTransform(event);
      const {item,replacement,moved}=gesture;
      clearGesture();
      if(!moved||!replacement){drawSelected();return;}
      await replaceSelected(item,replacement);
    }
    async function replaceSelected(item,replacement){
      clearFrame();
      const epoch=selectionEpoch;
      await options.replace(item,replacement);
      if(epoch!==selectionEpoch||!controls.active)return;
      const next=options.items().find(candidate=>options.drawing(candidate)===replacement);
      if(next)selectItem(next);
      else if(options.items().includes(item))selectItem(item);
    }
    function editSelectedText(){
      if(!selected||!options.drawing(selected).text)return;
      const item=selected,original=options.drawing(item);
      controls.beginText(style=>{
        if(!options.items().includes(item)||!style.text.trim())return;
        const drawing=textDrawing(style,{x:0,y:0}),frame=drawingFrame(original);
        const size=options.size(),width=drawing.text.width*frame.width/original.text.width,height=drawing.text.height*frame.height/original.text.height;
        const scale=Math.min(1,size.width/width,size.height/height);
        const next=fitFrame({...frame,width:width*scale,height:height*scale},size);
        void replaceSelected(item,transformDrawing(drawing,drawing.frame,next));
      },original);
      options.status?.("Edit the text, colour, size or style, then choose Apply Text.");
    }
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
      refresh();
      const canTransform=style.tool!=="eraser"&&style.tool!=="lasso";
      const handle=canTransform?selectedHandle(p):null;
      if(handle){beginTransform(event,p,handle);return;}
      const hadSelection=Boolean(selected);
      clearFrame();
      if(style.tool==="text"&&!style.text.trim()){
        controls.beginText(next=>void place(textDrawing(next,p)));
        options.status?.("Type your text and choose Apply Text to place it at the clicked position.");
        return;
      }
      if(style.tool==="text")controls.cancelTextAction();
      if(style.tool==="select"){
        const item=itemAt(p);
        if(item){selectItem(item);beginTransform(event,p,"move");}
        else if(hadSelection)options.status?.("Drawing position fixed. Click a drawing to select it again.");
        return;
      }
      // A simple click outside a placed shape dismisses its handles. A drag
      // outside starts a new drawing, so consecutive shapes remain easy.
      if(style.tool==="lasso"){
        if(lasso?.closed)clearLasso();
        if(!lasso){lasso={points:[p],preview:previewLayer(),closed:false};controls.selectLasso(actions);}
        else lasso.points.push(p);
        gesture={id:event.pointerId,style,lasso:true,start:p,moved:false};
        surface.setPointerCapture(event.pointerId);renderLasso();return;
      }
      const preview=previewLayer();
      gesture={id:event.pointerId,style,points:[p],preview,erased:new Set(),outsideSelection:hadSelection&&canTransform,start:p};
      surface.setPointerCapture(event.pointerId);update(event);
    },true);
    surface.addEventListener("pointermove",event=>{
      if(!gesture||event.pointerId!==gesture.id){
        if(controls.active&&selected){const h=selectedHandle(point(event));const cursors={move:"move",rotate:"grab",n:"ns-resize",s:"ns-resize",e:"ew-resize",w:"ew-resize",nw:"nwse-resize",se:"nwse-resize",ne:"nesw-resize",sw:"nesw-resize"};surface.style.setProperty("cursor",cursors[h]||"crosshair","important");}
        return;
      }
      event.preventDefault();event.stopImmediatePropagation();
      if(gesture.transform){moveTransform(event);return;}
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
      if(gesture.transform){void applyTransform(event);return;}
      if(gesture.lasso){
        const moved=gesture.moved;gesture=null;
        if(moved)finishLasso();
        else if(lasso.points.length>3&&Math.hypot(lasso.points[0].x-lasso.points.at(-1).x,lasso.points[0].y-lasso.points.at(-1).y)<9)finishLasso();
        else renderLasso();
        return;
      }
      update(event);
      const {drawing,erased,style,outsideSelection,start}=gesture;
      const moved=Math.hypot(point(event).x-start.x,point(event).y-start.y)>unit()*2||gesture.points.length>2;
      clearGesture();
      if(style.tool==="eraser"){if(erased.size)options.erase(erased);}
      else if(outsideSelection&&!moved)options.status?.("Drawing position fixed. Click it to select again.");
      else if(style.tool==="text"){const item=!moved&&itemAt(start);if(item&&options.drawing(item).text){selectItem(item);editSelectedText();}else if(drawing)void place(drawing);}
      else if(!moved&&!free.has(style.tool)){const item=itemAt(start);if(item)selectItem(item);}
      else if(drawing){if(free.has(style.tool))void options.add(drawing);else void place(drawing);}
    },true);
    surface.addEventListener("pointercancel",()=>{if(gesture)clear();},true);
    surface.addEventListener("lostpointercapture",()=>{if(gesture)clear();},true);
    for(const name of ["click","dblclick"])surface.addEventListener(name,event=>{
      if(controls.active){event.preventDefault();event.stopImmediatePropagation();if(name==="dblclick"&&selected&&options.drawing(selected).text)editSelectedText();}
    },true);
    return {clear,refresh};
  }
  // Pictures inserted from the drawing workspace can still be resized and
  // rotated in their destination cell or document. The handles remain in
  // screen coordinates while a print/export keeps only the actual picture.
  function placedPictures(options) {
    let selected,layer,gesture;
    const size=()=>({width:window.innerWidth,height:window.innerHeight});
    function currentFrame(node){
      const box=node.getBoundingClientRect();
      return {cx:box.left+box.width/2,cy:box.top+box.height/2,width:box.width,height:box.height,angle:0};
    }
    function clear(){
      if(selected)selected.style.removeProperty("visibility");
      selected=null;gesture=null;layer?.remove();layer=null;
    }
    function update(frame,showPicture=false){
      if(!selected?.isConnected||!options.enabled(selected)){clear();return;}
      const pageSize=size();
      layer.setAttribute("viewBox","0 0 "+pageSize.width+" "+pageSize.height);
      paintFrame(layer,frame,1,pageSize,null);
      if(showPicture){
        const picture=svgElement("image",{href:selected.src,x:frame.cx-frame.width/2,y:frame.cy-frame.height/2,
          width:frame.width,height:frame.height,preserveAspectRatio:"none",transform:"rotate("+(frame.angle*180/Math.PI)+" "+frame.cx+" "+frame.cy+")"});
        layer.prepend(picture);
      }
    }
    function refresh(){
      if(selected&&!gesture){
        if(!options.enabled(selected)||!selected.isConnected||!selected.getClientRects().length){clear();return;}
        const viewport=selected.closest("#excel-wrap,#word-wrap");
        if(viewport){const a=selected.getBoundingClientRect(),b=viewport.getBoundingClientRect();if(a.bottom<=b.top||a.top>=b.bottom||a.right<=b.left||a.left>=b.right){clear();return;}}
        update(currentFrame(selected));
      }
    }
    function select(node){
      clear();if(!node?.isConnected||!options.enabled(node))return;
      selected=node;layer=svgElement("svg",{"aria-label":"Drawing resize and rotation handles"});
      layer.classList.add("office-placed-drawing-frame");document.body.append(layer);
      layer.addEventListener("pointerdown",event=>{
        const handle=event.target.getAttribute("data-drawing-handle");
        if(!handle||event.button!==0||!options.enabled(selected))return;
        event.preventDefault();event.stopPropagation();
        const frame=currentFrame(selected);
        gesture={id:event.pointerId,handle,start:{x:event.clientX,y:event.clientY},original:frame,frame,node:selected,moved:false};
        layer.setPointerCapture(event.pointerId);
      });
      layer.addEventListener("pointermove",event=>{
        if(!gesture||gesture.id!==event.pointerId)return;
        const p={x:event.clientX,y:event.clientY};
        if(!gesture.moved&&Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)<2)return;
        gesture.moved=true;gesture.frame=adjustedFrame(gesture.original,gesture.handle,gesture.start,p,size(),event.shiftKey,6);
        selected.style.visibility="hidden";update(gesture.frame,true);
      });
      layer.addEventListener("pointerup",async event=>{
        if(!gesture||gesture.id!==event.pointerId)return;
        const finished=gesture;gesture=null;
        if(!finished.moved){refresh();return;}
        const node=finished.node;
        clear();
        try{
          const updated=await options.commit(node,finished.original,finished.frame);
          if(updated)select(updated);
        }catch(error){options.status(error.message||"Could not transform the drawing.");}
      });
      layer.addEventListener("pointercancel",()=>{gesture=null;selected?.style.removeProperty("visibility");refresh();});
      layer.addEventListener("lostpointercapture",()=>{if(gesture){gesture=null;selected?.style.removeProperty("visibility");refresh();}});
      update(currentFrame(node));options.status("Drawing selected. Drag a side or corner to resize, or the round handle to rotate. Click outside to finish.");
    }
    document.addEventListener("pointerdown",event=>{
      if(layer?.contains(event.target))return;
      const node=options.target(event.target);
      if(!node){clear();return;}
      if(node===selected)return;
      // The regular cell or document selection is allowed to complete.
      queueMicrotask(()=>{if(node.isConnected&&options.enabled(node))select(node);});
    },true);
    document.addEventListener("scroll",refresh,true);
    window.addEventListener("resize",refresh);
    document.addEventListener("keydown",event=>{if(selected&&(event.key==="Escape"||((event.ctrlKey||event.metaKey)&&["z","y"].includes(event.key.toLowerCase()))))clear();},true);
    return {select,clear,refresh};
  }
  async function rasterTransformedPicture(node,original,frame) {
    const width=Math.max(1,node.width*frame.width/original.width),height=Math.max(1,node.height*frame.height/original.height);
    const c=Math.abs(Math.cos(frame.angle)),s=Math.abs(Math.sin(frame.angle));
    const extentWidth=width*c+height*s,extentHeight=width*s+height*c;
    const scale=Math.min(1,1200/Math.max(extentWidth,extentHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.ceil(extentWidth*scale));canvas.height=Math.max(1,Math.ceil(extentHeight*scale));
    const ctx=canvas.getContext("2d");
    ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(frame.angle);
    ctx.drawImage(node,-width*scale/2,-height*scale/2,width*scale,height*scale);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("Could not transform the drawing.")),"image/png"));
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
  // Keep the most recent raster copy within OfficeLite as well as on the OS clipboard.
  // This lets the office suites exchange images when clipboard permission is unavailable.
  let imageCopy=null;
  function forgetImageCopy(){imageCopy=null;}
  function hasImageCopy(preferred=false){
    return Boolean(imageCopy&&(!preferred||imageCopy.pending||!imageCopy.systemWritten));
  }
  async function readImageCopy(){
    const entry=imageCopy;
    if(!entry)return null;
    const image=await entry.png;
    return imageCopy===entry?{text:"",html:"",image}:null;
  }
  async function copyImage(png,html=""){
    const data=Promise.resolve(png).then(blob=>{
      if(!(blob instanceof Blob)||!blob.size)throw new Error("Could not encode the selected image.");
      return blob;
    });
    const entry={png:data,pending:true,systemWritten:false};
    imageCopy=entry;
    documentClipboard=null;documentCopyIsCurrent=false;invalidateSheetCopy();hideSheetCopyOutline();pdfTextClipboard=null;
    let writing=Promise.resolve(false);
    try{
      const formats={"image/png":data};
      if(html)formats["text/html"]=new Blob([html],{type:"text/html"});
      if(navigator.clipboard?.write&&typeof ClipboardItem==="function"){
        writing=navigator.clipboard.write([new ClipboardItem(formats)]).then(()=>true,()=>false);
      }
    }catch{}
    try{
      await data;
      entry.systemWritten=await writing;
      return entry.systemWritten;
    }catch(error){
      if(imageCopy===entry)forgetImageCopy();
      throw error;
    }finally{entry.pending=false;}
  }
  for(const event of ["copy","cut"])document.addEventListener(event,forgetImageCopy,true);
  window.addEventListener("blur",()=>{if(!imageCopy?.pending)forgetImageCopy();});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&!imageCopy?.pending)forgetImageCopy();});
  async function pasteImages(callback) {
    let files=[],otherContent=false;
    const useLocal=async()=>{
      const clip=await readImageCopy();
      if(clip?.image)files=[new File([clip.image],"Clipboard image.png",{type:clip.image.type||"image/png"})];
    };
    if(hasImageCopy(true))await useLocal();
    else{
      try{
        for(const item of await navigator.clipboard.read()){
          const type=item.types.find(type=>type.startsWith("image/"));
          if(type)files.push(new File([await item.getType(type)],"Clipboard image."+type.split("/")[1],{type}));
          else if(item.types.some(type=>type==="text/plain"||type==="text/html"))otherContent=true;
        }
      }catch{if(!files.length&&hasImageCopy())await useLocal();}
      if(!files.length&&!otherContent&&hasImageCopy())await useLocal();
    }
    if(!files.length)throw new Error("The clipboard has no image.");
    await callback(files);
  }
  return {toolbar,bind,pathElement,pathData,paint,bounds,image,pasteImages,copyImage,hasImageCopy,readImageCopy,forgetImageCopy,clippedImage,selectionBounds,placedPictures,rasterTransformedPicture,transformDrawing};
})();
