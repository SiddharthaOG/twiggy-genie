"use client";

import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import { DefaultChatTransport } from "ai";
import { useChat } from "@ai-sdk/react";
import { CartPanel } from "@/components/cart/cart-panel";
import { Button } from "@/components/ui/button";
import { ConstraintChip } from "@/components/ui/constraint-chip";
import { ToolTrace } from "./tool-trace";
import { ChatMessage } from "./chat-message";

type Conversation = {id:string;state:"IDLE"|"AWAITING_CONFIRMATION"|"AWAITING_HIGH_VALUE";pendingAcknowledgements:string[]};
type Preview = {confirmation_id:string;restaurant:{name:string};items:Array<{name:string;quantity:number;unit_price:number}>;total:number;eta_minutes:number;acknowledgements_required:string[]};
type ChatPart = {type:string;id?:string;text?:string;state?:string;toolName?:string;output?:unknown;result?:unknown;data?:{kind?:string;message?:string;warning?:string;preview?:Preview}};

export function GenieChat(){
 const [conversation,setConversation]=useState<Conversation|null>(null);
 const [setupError,setSetupError]=useState("");
 const [preview,setPreview]=useState<Preview|null>(null);
 const [previewError,setPreviewError]=useState("");
 const [confirming,setConfirming]=useState(false);
 const [reconfirm,setReconfirm]=useState(false);
 const [notice,setNotice]=useState("");
 const [refreshKey,setRefreshKey]=useState(0);

 useEffect(()=>{
  let active=true;
  void fetch("/api/chat/session",{method:"POST"}).then(async r=>{
   const body=await r.json() as {conversationId?:string;error?:{message?:string}};
   if(!r.ok||!body.conversationId)throw new Error(body.error?.message??"Could not start Genie.");
   if(active)setConversation({id:body.conversationId,state:"IDLE",pendingAcknowledgements:[]});
  }).catch(e=>{if(active)setSetupError(e instanceof Error?e.message:"Could not start Genie.");});
  return()=>{active=false;};
 },[]);

 const onPreview=useCallback(async()=>{
  if(!conversation)return;
  setPreviewError("");setNotice("");setReconfirm(false);
  try{
   const response=await fetch("/api/cart/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({conversationId:conversation.id})});
   const body=await response.json() as Preview & {error?:{error?:{message?:string};message?:string}};
   if(!response.ok)throw new Error(body.error?.error?.message??body.error?.message??"Could not preview your cart.");
   setPreview(body);setRefreshKey(x=>x+1);
   const stateResponse=await fetch("/api/chat/session?id="+conversation.id,{cache:"no-store"});
   if(stateResponse.ok){const state=await stateResponse.json() as Conversation;setConversation(state);}
  }catch(e){setPreviewError(e instanceof Error?e.message:"Preview failed.");}
 },[conversation]);

 const approve=useCallback(async():Promise<boolean>=>{
  if(!conversation)return false;
  setConfirming(true);setPreviewError("");setNotice("");
  try{
   const response=await fetch("/api/chat/confirm",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({conversationId:conversation.id,confirmHighValue:true})});
   const body=await response.json() as {status?:string;message?:string;result?:unknown;orderId?:string;error?:{code?:string;message?:string}};
   if(body.status==="reconfirm_required"){
    setReconfirm(true);setNotice(body.message??"One more confirmation is required.");
    return false;
   }
   if(!response.ok)throw new Error(body.error?.message??"Could not place order.");
   setNotice(body.status==="already_placed"?"This order has already been placed.":"Your order is placed.");
   setPreview(null);setReconfirm(false);setConversation({...conversation,state:"IDLE",pendingAcknowledgements:[]});setRefreshKey(x=>x+1);
   return true;
  }catch(e){setPreviewError(e instanceof Error?e.message:"Confirmation failed.");return false;}
  finally{setConfirming(false);}
 },[conversation]);

 if(setupError)return <div className="card p-6 text-sm text-red-700">{setupError}</div>;
 if(!conversation)return <div className="card flex min-h-[420px] items-center justify-center text-sm text-[var(--tw-muted)]">Waking up your Genie…</div>;
 return <ChatWorkspace key={conversation.id} conversationId={conversation.id} onPreview={onPreview} preview={preview} previewError={previewError} notice={notice} confirming={confirming} reconfirm={reconfirm} onApprove={approve} onDismissPreview={()=>{setPreview(null);setPreviewError("");}} refreshKey={refreshKey}/>
}

function ChatWorkspace({conversationId,onPreview,preview,previewError,notice,confirming,reconfirm,onApprove,onDismissPreview,refreshKey}:{conversationId:string;onPreview:()=>void;preview:Preview|null;previewError:string;notice:string;confirming:boolean;reconfirm:boolean;onApprove:()=>Promise<boolean>;onDismissPreview:()=>void;refreshKey:number}){
 const transport=new DefaultChatTransport({api:"/api/chat",body:{conversationId}});
 const {messages,sendMessage,status}=useChat({transport});
 const [input,setInput]=useState("");
 const processedCartParts=useRef(new Set<string>());
 useEffect(()=>{
  for(const message of messages){
   for(const rawPart of message.parts){
    const part=rawPart as ChatPart;
    const toolName=part.toolName??(part.type.startsWith("tool-")?part.type.slice(5):"");
    const isCartTool=["add_to_cart","view_cart","preview_order","place_order","cancel_order"].includes(toolName);
    const isCartData=part.type.startsWith("data-")&&part.type!=="data-server-guardrail";
    if(!isCartTool&&!isCartData)continue;
    if(part.type.startsWith("tool-")&&part.state!=="output-available")continue;
    const key=part.id??message.id+":"+toolName+":"+part.type;
    if(processedCartParts.current.has(key))continue;
    processedCartParts.current.add(key);
    const payload=part.output??part.result??part.data??null;
    window.dispatchEvent(new CustomEvent("twiggy:cart-updated",{detail:payload}));
   }
  }
 },[messages]);
 const [dismissedPreviewId,setDismissedPreviewId]=useState<string|null>(null);
 const serverPreviewPart=useMemo(()=>[...messages].reverse().flatMap(message=>[...message.parts].reverse())
  .map(part=>part as ChatPart)
  .find(part=>part.type==="data-server-guardrail"&&part.data?.kind==="confirmation"&&part.data.preview),[messages]);
 const serverPreview=serverPreviewPart?.id===dismissedPreviewId?null:serverPreviewPart?.data?.preview??null;
 const shownPreview=preview??serverPreview;
 const handleApprove=useCallback(async()=>{
  if(await onApprove())setDismissedPreviewId(serverPreviewPart?.id??null);
 },[onApprove,serverPreviewPart]);
 const dismissPreview=useCallback(()=>{
  if(serverPreviewPart?.id)setDismissedPreviewId(serverPreviewPart.id);
  onDismissPreview();
 },[onDismissPreview,serverPreviewPart]);
 const busy=status==="submitted"||status==="streaming";
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();const text=input.trim();if(!text||busy)return;
  setInput("");await sendMessage({text});
 }
 return (
  <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
   <section className="card flex min-h-[670px] flex-col overflow-hidden">
    <div className="flex items-center justify-between border-b border-[var(--tw-line)] px-5 py-4">
     <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-[var(--tw-espresso)] text-xl text-[var(--tw-saffron)]">✳</span><div><h1 className="display-font text-2xl">Genie</h1><p className="text-[11px] text-[var(--tw-muted)]">Your personal food concierge</p></div></div>
     <div className="flex gap-2"><ConstraintChip tone="green">Rules active</ConstraintChip><ConstraintChip>Live tools</ConstraintChip></div>
    </div>
    <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
     {messages.length===0&&<div className="max-w-lg py-8"><p className="eyebrow text-[var(--tw-action)]">What sounds good?</p><h2 className="display-font mt-3 text-4xl leading-tight">A craving, a constraint, or just a mood.</h2><p className="mt-3 text-sm leading-7 text-[var(--tw-muted)]">Try “spicy vegetarian food under ₹300, no peanuts” or “Jain lunch that arrives in 30 minutes”.</p><div className="mt-6 flex flex-wrap gap-2">{["Something spicy under ₹300","Jain lunch, not too spicy","A quick dinner for one"].map(x=><button key={x} onClick={()=>void sendMessage({text:x})} className="rounded-full border border-[var(--tw-line)] bg-white px-4 py-2 text-xs font-semibold hover:border-[var(--tw-action)]">{x}</button>)}</div></div>}
     {messages.map(message=><div key={message.id} className="space-y-2">
      {message.parts.map((part,index)=>{
       const item=part as ChatPart;
       if(item.type==="text"&&item.text)return <ChatMessage key={index} role={message.role==="user"?"user":"assistant"} text={item.text}/>;
       if(item.type==="data-server-guardrail"&&item.data?.message)return <ChatMessage key={index} role="assistant" text={item.data.message}/>;
       if(item.type.startsWith("tool-")){
        const done=item.state==="output-available";
        const label=item.toolName??item.type.replace("tool-","");
        return <ToolTrace key={index} label={label.replaceAll("_"," ")} status={done?"complete":"running"}/>;
       }
       return null;
      })}
     </div>)}
     {busy&&<ToolTrace label="Genie is thinking…" status="running"/>}
     {previewError&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{previewError}</p>}
     {notice&&<p role="status" className="rounded-xl bg-[var(--tw-basil)]/10 p-3 text-xs font-semibold text-[var(--tw-basil)]">{notice}</p>}
     {shownPreview&&<div className="rounded-2xl border border-[var(--tw-action)]/30 bg-[var(--tw-cream)] p-4">
      <div className="flex items-center justify-between"><p className="eyebrow text-[var(--tw-action)]">Order preview</p><button onClick={dismissPreview} className="text-xs text-[var(--tw-muted)]">Dismiss</button></div>
      <h3 className="display-font mt-1 text-2xl">{shownPreview.restaurant.name}</h3>
      <div className="mt-3 space-y-2">{shownPreview.items.map((i,index)=><div key={index} className="flex justify-between text-xs"><span>{i.quantity} × {i.name}</span><strong>₹{i.quantity*i.unit_price}</strong></div>)}</div>
      <div className="mt-3 flex items-end justify-between border-t border-[var(--tw-line)] pt-3"><div><p className="text-[11px] text-[var(--tw-muted)]">Estimated arrival</p><p className="text-sm font-bold">{shownPreview.eta_minutes} minutes</p></div><strong className="display-font text-3xl">₹{shownPreview.total}</strong></div>
      {shownPreview.acknowledgements_required.length>0&&<p className="mt-3 rounded-xl bg-[var(--tw-action)]/10 p-3 text-xs font-semibold text-[var(--tw-action-hover)]">This order needs an additional acknowledgement: {shownPreview.acknowledgements_required.join(", ")}.</p>}
      {reconfirm&&<p className="mt-3 rounded-xl bg-[var(--tw-action)]/10 p-3 text-xs font-semibold text-[var(--tw-action-hover)]">The server has recorded the first acknowledgement request. Confirm once more to place the order.</p>}
      <Button className="mt-4 w-full" tone="dark" onClick={handleApprove} disabled={confirming}>{confirming?"Confirming…":reconfirm?"Yes, place this order":"Yes, place order"} <span aria-hidden>→</span></Button>
     </div>}
    </div>
    <form onSubmit={submit} className="border-t border-[var(--tw-line)] bg-white/70 p-4 sm:p-5">
     <div className="flex items-end gap-2 rounded-[20px] border border-[var(--tw-line)] bg-white p-2 focus-within:border-[var(--tw-action)]">
      <textarea value={input} onChange={e=>setInput(e.target.value)} rows={1} placeholder="Tell Genie what you're craving…" className="max-h-32 min-h-12 flex-1 resize-y bg-transparent px-3 py-3 text-sm outline-none" onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void submit(e as unknown as React.FormEvent<HTMLFormElement>);}}}/>
      <Button type="submit" tone="saffron" disabled={busy||!input.trim()} className="mb-1 px-4 py-3">Send ↑</Button>
     </div>
     <p className="mt-2 text-center text-[10px] text-[var(--tw-muted)]">Genie checks every dish against your saved food rules. You approve every order.</p>
    </form>
   </section>
   <div className="xl:sticky xl:top-5 xl:h-[calc(100vh-40px)]"><CartPanel key={refreshKey} onPreview={onPreview}/></div>
  </div>
 );
}
