import { NextResponse } from "next/server";
import { and,eq } from "drizzle-orm";
import { z } from "zod";
import { getSessionUser } from "@/src/server/auth/session";
import { getDb } from "@/src/server/db/client";
import { conversations,orders } from "@/src/server/db/schema";
import { createGenieMcpClient } from "@/src/server/chat/mcp-client";
import { buildPlaceOrderToolCall } from "@/src/server/chat/confirmation-tool-call";
export const runtime="nodejs";
const schema=z.object({conversationId:z.uuid(),confirmHighValue:z.boolean().default(false)});
function readPayload(result:{content:Array<{type:string;text?:string}>;structuredContent?:unknown}){
 if(result.structuredContent)return result.structuredContent;
 const part=result.content.find(x=>x.type==="text"&&x.text);
 if(!part?.text)return {};
 try{return JSON.parse(part.text) as unknown;}catch{return {message:part.text};}
}
export async function POST(request:Request){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const parsed=schema.safeParse(await request.json());
 if(!parsed.success)return NextResponse.json({error:{code:"VALIDATION_ERROR"}},{status:400});
 const [conversation]=await getDb().select().from(conversations).where(and(
  eq(conversations.id,parsed.data.conversationId),eq(conversations.userId,user.id)
 )).limit(1);
 if(!conversation?.pendingConfirmationId||conversation.state==="IDLE")return NextResponse.json({error:{code:"CONFIRMATION_REQUIRED",message:"Preview the cart before ordering."}},{status:409});
 let client:Awaited<ReturnType<typeof createGenieMcpClient>>["client"]|undefined;
 try{
  const connection=await createGenieMcpClient(user.id,conversation.id);client=connection.client;
  const result=await client.callTool(buildPlaceOrderToolCall({
   pendingConfirmationId:conversation.pendingConfirmationId,
   pendingRequiresHighValue:conversation.pendingRequiresHighValue
  },parsed.data.confirmHighValue));
  const payload=readPayload(result as {content:Array<{type:string;text?:string}>;structuredContent?:unknown});
  if(result.isError){
   const text=JSON.stringify(payload);
   if(text.includes("BUDGET_RECONFIRM_REQUIRED")){
    await getDb().update(conversations).set({state:"AWAITING_HIGH_VALUE",pendingRequiresHighValue:true,updatedAt:new Date()}).where(eq(conversations.id,conversation.id));
    return NextResponse.json({status:"reconfirm_required",message:"This order needs one more explicit acknowledgement before it can be placed.",acknowledgements:conversation.pendingAcknowledgements});
   }
   await getDb().update(conversations).set({state:"IDLE",constraints:{diet:user.diet??undefined,exclude_allergens:user.allergens??[]},pendingConfirmationId:null,pendingCartHash:null,pendingRequiresHighValue:false,pendingAcknowledgements:[],updatedAt:new Date()}).where(eq(conversations.id,conversation.id));
   if(text.includes("CONFIRMATION_USED")){
    const [existing]=await getDb().select().from(orders).where(and(
     eq(orders.confirmationId,conversation.pendingConfirmationId),eq(orders.userId,user.id)
    )).limit(1);
    if(existing)return NextResponse.json({status:"already_placed",orderId:existing.id});
   }
   return NextResponse.json({error:payload},{status:409});
  }
  await getDb().update(conversations).set({state:"IDLE",constraints:{diet:user.diet??undefined,exclude_allergens:user.allergens??[]},pendingConfirmationId:null,pendingCartHash:null,pendingRequiresHighValue:false,pendingAcknowledgements:[],updatedAt:new Date()}).where(eq(conversations.id,conversation.id));
  return NextResponse.json({status:"placed",result:payload});
 }catch(error){return NextResponse.json({error:{code:"MCP_ERROR",message:error instanceof Error?error.message:"Order confirmation failed."}},{status:502});}
 finally{await client?.close().catch(()=>undefined);}
}
