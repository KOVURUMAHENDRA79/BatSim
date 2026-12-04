import { setupFullscreen } from "./fullscreen.js";

export function setupPresentation(root, enter, exit, fullscreen) {
  let active=false;
  const parameters=root.querySelector?.("#parameters-panel");
  let parametersWereOpen=false;
  function setActive(value) {
    if (fullscreen.active || fullscreen.pending || active===value) return;
    active=value;
    root.classList.toggle("presenting",active);
    enter.setAttribute("aria-pressed",String(active));
    if(active) {
      if (parameters) {parametersWereOpen=parameters.open;parameters.open=true;}
      exit.hidden=false;
      exit.focus();
    } else {
      if (parameters) parameters.open=parametersWereOpen;
      exit.hidden=true;
      enter.focus();
    }
  }
  enter.onclick=()=>setActive(true);
  exit.onclick=()=>setActive(false);
  root.ownerDocument.addEventListener("keydown",event=>{
    if (!active || fullscreen.pending) return;
    if (event.key==="Escape" && !fullscreen.active) setActive(false);
    if (event.key!=="Tab") return;
    const focusable=[...root.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled), summary, [tabindex="0"]')]
      .filter(element=>element.getClientRects().length);
    if (!focusable.length) return;
    const focused=root.ownerDocument.activeElement;
    const first=focusable[0],last=focusable.at(-1);
    if (!root.contains(focused) || (event.shiftKey ? focused===first : focused===last)) {
      event.preventDefault();
      (event.shiftKey?last:first).focus();
    }
  });
  return { get active() {return active;} };
}

export function mountPresentation(normalFullscreen) {
  const workspace=document.querySelector(".workspace-grid");
  const enter=document.querySelector("#presentation-enter");
  const exit=document.querySelector("#presentation-exit");
  const fullscreen=setupFullscreen(workspace,document.querySelector("#presentation-fullscreen"),
    document.querySelector("#presentation-expanded"),document.querySelector("#presentation-feedback"));
  return setupPresentation(workspace,enter,exit,{
    get active() {return fullscreen.active || normalFullscreen.active;},
    get pending() {return fullscreen.pending || normalFullscreen.pending;},
  });
}

