import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/src/server/auth/session";
import { createGenieMcpClient } from "@/src/server/chat/mcp-client";
export const runtime="nodejs";
type ToolResult={isError?:boolean;content:Array<{type:string;text?:string}>;structuredContent?:unknown};
export async function POST(request:Request){
 const user=await getSessionUser();if(!user)return NextResponse.json({error:{code:"UNAUTHORIZED"}},{status:401});
 const parsed=z.object({conversationId:z.uuid()}).safeParse(await request.json());
 if(!parsed.success)return NextResponse.json({error:{code:"VALIDATION_ERROR",message:"Conversation id required."}},{status:400});
 let client:Awaited<ReturnType<typeof createGenieMcpClient>>["client"]|undefined;
 try{
  const connection=await createGenieMcpClient(user.id,parsed.data.conversationId);client=connection.client;
  const result=await client.callTool({name:"preview_order",arguments:{}}) as unknown as ToolResult;
  const part=result.content.find(item=>item.type==="text");
  const payload=result.structuredContent??(part?.text?JSON.parse(part.text) as unknown:{});
  return result.isError?NextResponse.json({error:payload},{status:409}):NextResponse.json(payload);
 }catch(error){return NextResponse.json({error:{code:"MCP_ERROR",message:error instanceof Error?error.message:"Preview failed."}},{status:502});}
 finally{await client?.close().catch(()=>undefined);}
}
